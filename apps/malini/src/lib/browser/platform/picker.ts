import type { AgentElementRect, AgentElementReference } from '$contract/agent';
import type { BrowserPick } from '$contract/browser';
import { BrowserError } from '../browser.platform';
import { MALINI_WORLD_ID, type PageContents, type PageImage, type Rectangle } from './page';
import { MAX_COMMENT_CHARS, pickerScript, sourceScript, type PickerCommand } from './picker-page';

export const ELEMENT_PADDING = 8;

const MAX_HTML_CHARS = 2_048;
const MAX_TEXT_CHARS = 300;
const MAX_URL_CHARS = 8_192;
const MAX_DOM_PATH_CHARS = 8_192;
const MAX_SOURCE_CHARS = 1_024;
const LINE_BREAK = /[\n\r\0]/;

export type CoverPersonalData = (image: PageImage, area: Rectangle) => Promise<PageImage>;

export interface PickerPage {
	run(command: PickerCommand): Promise<unknown>;
	readSource(domPath: string): Promise<unknown>;
	zoomFactor(): number;
	capture(area: Rectangle, zoom: number): Promise<PageImage>;
}

interface Viewport {
	readonly width: number;
	readonly height: number;
}

interface PickedElement {
	readonly domPath: string;
	readonly html: string;
	readonly text: string;
}

interface Selection {
	readonly element: PickedElement | null;
	readonly rect: AgentElementRect;
	readonly scroll: { readonly x: number; readonly y: number };
	readonly url: string;
	readonly viewport: Viewport;
}

type Answer = { readonly kind: 'add'; readonly comment: string } | { readonly kind: 'reselect' };

export function pickerPage(contents: PageContents, cover: CoverPersonalData): PickerPage {
	return {
		run: (command) =>
			contents.executeJavaScriptInIsolatedWorld(
				MALINI_WORLD_ID,
				[{ code: pickerScript(command) }],
				true,
			),
		readSource: (domPath) => contents.executeJavaScript(sourceScript(domPath)),
		zoomFactor: () => contents.getZoomFactor(),
		capture: async (area, zoom) =>
			cover(await contents.capturePage(area, { stayHidden: true }), {
				x: area.x / zoom,
				y: area.y / zoom,
				width: area.width / zoom,
				height: area.height / zoom,
			}),
	};
}

export async function pickElement(
	page: PickerPage,
	signal: AbortSignal,
): Promise<BrowserPick | null> {
	try {
		for (;;) {
			const selection = readSelection(await untilAborted(page.run({ kind: 'select' }), signal));
			if (selection === null || signal.aborted) return null;
			const source = selection.element
				? readSourceLocation(
						await untilAborted(readSourceQuietly(page, selection.element.domPath), signal),
					)
				: null;
			const base64 = await capturePick(page, selection);
			if (signal.aborted) return null;
			const answer = readAnswer(await untilAborted(page.run({ kind: 'comment' }), signal));
			if (answer === null || signal.aborted) return null;
			if (answer.kind === 'reselect') continue;
			return {
				reference: reference(selection, source, answer.comment),
				screenshot: { mediaType: 'image/png', base64 },
			};
		}
	} finally {
		void page.run({ kind: 'end' }).catch(() => undefined);
	}
}

export function cropArea(
	rect: AgentElementRect,
	viewport: Viewport,
	zoom: number,
	padding: number,
): Rectangle | undefined {
	const left = clamp(rect.left - padding, 0, viewport.width);
	const top = clamp(rect.top - padding, 0, viewport.height);
	const right = clamp(rect.left + rect.width + padding, 0, viewport.width);
	const bottom = clamp(rect.top + rect.height + padding, 0, viewport.height);
	if (right <= left || bottom <= top) return undefined;
	const x = Math.floor(left * zoom);
	const y = Math.floor(top * zoom);
	return { x, y, width: Math.ceil(right * zoom) - x, height: Math.ceil(bottom * zoom) - y };
}

function reference(
	selection: Selection,
	source: string | null,
	comment: string,
): AgentElementReference {
	const { rect, scroll, url, element } = selection;
	return {
		url,
		rect: { ...rect, top: rect.top + scroll.y, left: rect.left + scroll.x },
		...(element === null
			? {}
			: {
					domPath: element.domPath,
					html: element.html,
					...(element.text.length === 0 ? {} : { text: element.text }),
				}),
		...(source === null ? {} : { source }),
		...(comment.length === 0 ? {} : { comment }),
	};
}

async function capturePick(page: PickerPage, selection: Selection): Promise<string> {
	const zoom = page.zoomFactor();
	const padding = selection.element === null ? 0 : ELEMENT_PADDING;
	const area = cropArea(selection.rect, selection.viewport, zoom, padding);
	const image = area === undefined ? null : await page.capture(area, zoom);
	if (image === null || image.isEmpty()) {
		throw new BrowserError('empty-capture', 'The browser returned an empty frame for the pick.');
	}
	return image.toPNG().toString('base64');
}

async function readSourceQuietly(page: PickerPage, domPath: string): Promise<unknown> {
	try {
		return await page.readSource(domPath);
	} catch {
		return null;
	}
}

export async function untilAborted(work: Promise<unknown>, signal: AbortSignal): Promise<unknown> {
	void work.catch(() => undefined);
	if (signal.aborted) return null;
	const aborted = new Promise<null>((resolve) => {
		signal.addEventListener('abort', () => resolve(null), { once: true });
	});
	return Promise.race([work, aborted]);
}

function readSelection(value: unknown): Selection | null {
	if (value === null || value === undefined) return null;
	const kind = field(value, 'kind');
	const url = field(value, 'url');
	const rect = readRect(field(value, 'rect'));
	const scroll = readScroll(field(value, 'scroll'));
	const viewport = readViewport(field(value, 'viewport'));
	const element = kind === 'element' ? readElement(value) : null;
	if (
		(kind !== 'area' && element === null) ||
		typeof url !== 'string' ||
		url.length === 0 ||
		LINE_BREAK.test(url) ||
		rect === null ||
		scroll === null ||
		viewport === null
	) {
		throw new BrowserError('bad-answer', 'The picker returned a selection Malini cannot read.');
	}
	return { element, rect, scroll, url: url.slice(0, MAX_URL_CHARS), viewport };
}

function readElement(value: unknown): PickedElement | null {
	const domPath = boundedText(field(value, 'domPath'), MAX_DOM_PATH_CHARS);
	const html = field(value, 'html');
	const text = field(value, 'text');
	if (domPath === null || typeof html !== 'string' || html.length === 0) return null;
	return {
		domPath,
		html: html.slice(0, MAX_HTML_CHARS),
		text: typeof text === 'string' ? text.slice(0, MAX_TEXT_CHARS) : '',
	};
}

function readAnswer(value: unknown): Answer | null {
	if (value === null || value === undefined) return null;
	const kind = field(value, 'kind');
	if (kind === 'reselect') return { kind };
	const comment = field(value, 'comment');
	if (kind === 'add' && typeof comment === 'string') {
		return { kind, comment: comment.trim().slice(0, MAX_COMMENT_CHARS) };
	}
	throw new BrowserError('bad-answer', 'The picker returned a comment Malini cannot read.');
}

function readSourceLocation(value: unknown): string | null {
	return typeof value === 'string' ? boundedText(value.trim(), MAX_SOURCE_CHARS) : null;
}

function readRect(value: unknown): AgentElementRect | null {
	const top = field(value, 'top');
	const left = field(value, 'left');
	const width = field(value, 'width');
	const height = field(value, 'height');
	if (!isFiniteNumber(top) || !isFiniteNumber(left)) return null;
	if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
	return { top, left, width, height };
}

function readScroll(value: unknown): { x: number; y: number } | null {
	const x = field(value, 'x');
	const y = field(value, 'y');
	return isFiniteNumber(x) && isFiniteNumber(y) ? { x, y } : null;
}

function readViewport(value: unknown): Viewport | null {
	const width = field(value, 'width');
	const height = field(value, 'height');
	if (!isFiniteNumber(width) || !isFiniteNumber(height) || width <= 0 || height <= 0) return null;
	return { width, height };
}

function boundedText(value: unknown, max: number): string | null {
	if (typeof value !== 'string' || value.length === 0 || value.length > max) return null;
	return LINE_BREAK.test(value) ? null : value;
}

function field(value: unknown, key: string): unknown {
	return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}
