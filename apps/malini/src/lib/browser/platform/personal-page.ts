import { BrowserError } from '../browser.platform';
import { childFrame, runInFrame, topFrame, type PageFrame } from './automation';
import type { PageContents, Rectangle } from './page';
import {
	findPersonalData,
	type Hiding,
	type PersonalKind,
	type PersonalValue,
} from './personal-data';

export const FIELDS_ANSWER_MS = 2_000;
export const BOX_PADDING = 2;

const OWNERS = '__maliniPersonalFrames';
const MAX_FRAME_DEPTH = 6;
const SNAPSHOT_VALUE_CHARS = 79;
const GRAY = Buffer.from([0x80, 0x80, 0x80, 0xff]);

const PERSONAL_PROGRAM = String.raw`(withText) => {
	const roots = [];
	const collect = (root) => {
		roots.push(root);
		for (const element of root.querySelectorAll('*')) if (element.shadowRoot) collect(element.shadowRoot);
	};
	collect(document);
	const words = (text) => (text ?? '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
	const rect = (box) => ({ x: box.left, y: box.top, width: box.width, height: box.height });
	const TOKENS = [
		[/^(name|honorific-prefix|given-name|additional-name|family-name|honorific-suffix|nickname)$/, 'name'],
		[/^(email|impp)$/, 'email'],
		[/^tel/, 'phone'],
		[/^(street-address|address-line\d|address-level\d|country|country-name|postal-code)$/, 'address'],
		[/^cc-/, 'card'],
		[/^bday/, 'birthday'],
		[/^(current-password|new-password|one-time-code)$/, 'password'],
		[/^username$/, 'username'],
	];
	const HINTS = [
		[/\b(card ?(number|no|num)|cc ?(num|number)|credit ?card|debit ?card|cvv|cvc|csc|security code|expiry|expiration|card ?holder|name on card|iban|bic|swift|account ?(number|no)|routing ?number|sort ?code)\b/, 'card'],
		[/\b(ssn|social security|national ?id|passport|tax ?id|tin|vat ?(id|number)|nin|pesel|driver s licen[cs]e|drivers? licen[cs]e|id ?number|personal ?(id|number))\b/, 'id'],
		[/\b(birth\w*|bday|dob)\b/, 'birthday'],
		[/\b(password|passcode|passwd|pwd|pin|otp|one time code|verification code)\b/, 'password'],
		[/\be ?mail\b/, 'email'],
		[/\b(phone|mobile|tel|telephone|cell)\b/, 'phone'],
		[/\b(street|address|addr|city|town|zip|postal|postcode|post code|apartment|apt|suite)\b/, 'address'],
		[/\b(user ?name|login|user ?id)\b/, 'username'],
		[/^((your|full|first|last|given|family|middle) )?name$|\b(first|last|given|family|middle|full|legal|maiden|nick|customer|cust|contact|recipient|billing|shipping|delivery|guest|passenger|patient|member|applicant|buyer|sender) ?name\b|\bsurname\b|^[fl] ?name$/, 'name'],
	];
	const kindOf = (element) => {
		const tokens = (element.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter((token) => token && token !== 'webauthn');
		const token = tokens[tokens.length - 1];
		if (token) for (const [pattern, kind] of TOKENS) if (pattern.test(token)) return kind;
		if (element.type === 'email') return 'email';
		if (element.type === 'tel') return 'phone';
		if (element.type === 'password') return 'password';
		const root = element.getRootNode();
		const named = (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id && root.getElementById ? root.getElementById(id)?.textContent : ''));
		const labels = [...(element.labels ?? [])].map((label) => label.textContent);
		const hints = [element.name, element.id, element.getAttribute('aria-label'), element.getAttribute('placeholder'), ...labels, ...named].map(words).filter(Boolean);
		for (const [pattern, kind] of HINTS) if (hints.some((hint) => pattern.test(hint))) return kind;
		return null;
	};
	const SKIPPED = new Set(['checkbox', 'radio', 'submit', 'button', 'reset', 'image', 'file', 'range', 'color']);
	const fields = [];
	const owners = [];
	const frames = [];
	for (const root of roots) {
		for (const element of root.querySelectorAll('input, textarea, select')) {
			if (element instanceof HTMLInputElement && SKIPPED.has(element.type)) continue;
			const values = element instanceof HTMLSelectElement
				? [...element.selectedOptions].filter((option) => option.value !== '').flatMap((option) => [option.label, option.value])
				: [element.value];
			const kept = values.map((value) => value.trim()).filter(Boolean);
			if (kept.length === 0) continue;
			const shown = element.type !== 'hidden' && element.getClientRects().length > 0;
			fields.push({ kind: kindOf(element), values: kept, box: shown ? rect(element.getBoundingClientRect()) : null });
		}
		for (const owner of root.querySelectorAll('iframe, frame')) {
			const box = owner.getBoundingClientRect();
			const style = getComputedStyle(owner);
			const left = parseFloat(style.paddingLeft);
			const top = parseFloat(style.paddingTop);
			frames.push({
				index: owners.length,
				box: {
					x: box.left + owner.clientLeft + left,
					y: box.top + owner.clientTop + top,
					width: owner.clientWidth - left - parseFloat(style.paddingRight),
					height: owner.clientHeight - top - parseFloat(style.paddingBottom),
				},
			});
			owners.push(owner);
		}
	}
	globalThis.__maliniPersonalFrames = owners;
	const view = { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight };
	if (!withText) return { view, fields, frames, text: null };
	const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'SELECT', 'OPTION', 'TITLE']);
	const blocks = new Map();
	const blockOf = (element) => {
		const known = blocks.get(element);
		if (known !== undefined) return known;
		const display = getComputedStyle(element).display;
		const up = element.parentElement ?? element.getRootNode().host ?? null;
		const block = (display.startsWith('inline') || display === 'contents') && up ? blockOf(up) : element;
		blocks.set(element, block);
		return block;
	};
	const nodes = [];
	const starts = [];
	let text = '';
	for (const root of roots) {
		let last = null;
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const parent = node.parentElement;
			if (!parent || SKIP.has(parent.tagName.toUpperCase()) || node.data.length === 0) continue;
			const block = blockOf(parent);
			if (block !== last) text += '\n';
			last = block;
			starts.push(text.length);
			nodes.push(node);
			text += node.data;
		}
	}
	globalThis.__maliniPersonalText = { nodes, starts };
	return { view, fields, frames, text };
}`;

const RECTS_PROGRAM = String.raw`(spans) => {
	const store = globalThis.__maliniPersonalText;
	if (!store) return [];
	const { nodes, starts } = store;
	const rects = [];
	const range = document.createRange();
	for (const [start, end] of spans) {
		let low = 0;
		let high = starts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (starts[middle] <= start) low = middle;
			else high = middle - 1;
		}
		for (let index = low; index < nodes.length && starts[index] < end; index += 1) {
			const node = nodes[index];
			const from = Math.max(0, start - starts[index]);
			const to = Math.min(node.data.length, end - starts[index]);
			if (!node.isConnected || from >= to) continue;
			range.setStart(node, from);
			range.setEnd(node, to);
			for (const box of range.getClientRects()) {
				if (box.width > 0 && box.height > 0) rects.push({ x: box.left, y: box.top, width: box.width, height: box.height });
			}
		}
	}
	return rects;
}`;

export interface PageView {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

export interface PersonalBoxes {
	readonly view: PageView;
	readonly boxes: readonly Rectangle[];
}

interface Field {
	readonly kind: PersonalKind | null;
	readonly values: readonly string[];
	readonly box: Rectangle | null;
}

interface Reading {
	readonly view: PageView;
	readonly fields: readonly Field[];
	readonly frames: ReadonlyArray<{ readonly index: number; readonly box: Rectangle }>;
	readonly text: string | null;
}

export async function personalFields(contents: PageContents): Promise<PersonalValue[]> {
	const values: PersonalValue[] = [];
	const visit = async (frame: PageFrame, depth: number): Promise<void> => {
		const read = reading(
			await runInFrame(contents, frame, PERSONAL_PROGRAM, [false], FIELDS_ANSWER_MS),
		);
		for (const { kind, values: shown } of read.fields) {
			if (kind === null) continue;
			for (const value of shown) {
				values.push({ value, kind });
				if (value.length > SNAPSHOT_VALUE_CHARS) {
					values.push({ value: value.slice(0, SNAPSHOT_VALUE_CHARS), kind });
				}
			}
		}
		if (depth >= MAX_FRAME_DEPTH) return;
		for (const { index } of read.frames) {
			const child = await childFrame(contents, frame, index, OWNERS, FIELDS_ANSWER_MS).catch(
				() => null,
			);
			if (child) await visit(child, depth + 1).catch(() => undefined);
		}
	};
	await visit(await topFrame(contents), 0);
	return values;
}

export async function personalBoxes(
	contents: PageContents,
	hiding: Hiding,
): Promise<PersonalBoxes> {
	const find = findPersonalData(hiding);
	const boxes: Rectangle[] = [];
	const visit = async (
		frame: PageFrame,
		offset: { readonly x: number; readonly y: number },
		clip: Rectangle | null,
		depth: number,
	): Promise<PageView> => {
		const read = reading(await runInFrame(contents, frame, PERSONAL_PROGRAM, [true]));
		const place = (box: Rectangle): void => {
			const moved = { ...box, x: box.x + offset.x, y: box.y + offset.y };
			const kept = clip ? overlap(moved, clip) : moved;
			if (kept) boxes.push(kept);
		};
		for (const { kind, values, box } of read.fields) {
			if (box === null) continue;
			if ((hiding.patterns && kind !== null) || values.some((value) => find(value).length > 0)) {
				place(box);
			}
		}
		const spans = read.text === null ? [] : find(read.text);
		if (spans.length > 0) {
			const ranges = spans.map(({ start, end }) => [start, end]);
			for (const rect of list(await runInFrame(contents, frame, RECTS_PROGRAM, [ranges]))) {
				const box = rectangle(rect);
				if (box) place(box);
			}
		}
		for (const owner of read.frames) {
			const inner = { ...owner.box, x: owner.box.x + offset.x, y: owner.box.y + offset.y };
			const shown = clip ? overlap(inner, clip) : inner;
			if (!shown) continue;
			const child =
				depth < MAX_FRAME_DEPTH
					? await childFrame(contents, frame, owner.index, OWNERS).catch(() => null)
					: null;
			if (child === null || !(await reaches(() => visit(child, inner, shown, depth + 1)))) {
				boxes.push(shown);
			}
		}
		return read.view;
	};
	const view = await visit(await topFrame(contents), { x: 0, y: 0 }, null, 0);
	return { view, boxes };
}

async function reaches(visit: () => Promise<unknown>): Promise<boolean> {
	try {
		await visit();
		return true;
	} catch {
		return false;
	}
}

export function paintBoxes(
	bitmap: Buffer,
	size: { readonly width: number; readonly height: number },
	boxes: readonly Rectangle[],
	area: Rectangle,
): number {
	const scale = size.width / area.width;
	let painted = 0;
	const to = (value: number, limit: number): number =>
		Math.min(limit, Math.max(0, Math.round(value * scale)));
	for (const box of boxes) {
		const left = to(box.x - area.x - BOX_PADDING, size.width);
		const right = to(box.x - area.x + box.width + BOX_PADDING, size.width);
		const top = to(box.y - area.y - BOX_PADDING, size.height);
		const bottom = to(box.y - area.y + box.height + BOX_PADDING, size.height);
		if (left >= right || top >= bottom) continue;
		for (let row = top; row < bottom; row += 1) {
			bitmap.fill(GRAY, (row * size.width + left) * 4, (row * size.width + right) * 4);
		}
		painted += 1;
	}
	return painted;
}

function overlap(a: Rectangle, b: Rectangle): Rectangle | null {
	const x = Math.max(a.x, b.x);
	const y = Math.max(a.y, b.y);
	const right = Math.min(a.x + a.width, b.x + b.width);
	const bottom = Math.min(a.y + a.height, b.y + b.height);
	return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

function reading(answer: unknown): Reading {
	const view = rectangle(field(answer, 'view'));
	const text = field(answer, 'text');
	if (view === null)
		throw new BrowserError('bad-answer', 'The page answered without its viewport.');
	return {
		view,
		fields: list(field(answer, 'fields')).map((each) => {
			const kind = field(each, 'kind');
			return {
				kind: typeof kind === 'string' ? personalKind(kind) : null,
				values: list(field(each, 'values')).filter((value) => typeof value === 'string'),
				box: rectangle(field(each, 'box')),
			};
		}),
		frames: list(field(answer, 'frames')).flatMap((each) => {
			const index = field(each, 'index');
			const box = rectangle(field(each, 'box'));
			return typeof index === 'number' && box ? [{ index, box }] : [];
		}),
		text: typeof text === 'string' ? text : null,
	};
}

function personalKind(kind: string): PersonalKind | null {
	switch (kind) {
		case 'email':
		case 'phone':
		case 'card':
		case 'iban':
		case 'name':
		case 'address':
		case 'birthday':
		case 'id':
		case 'password':
		case 'username':
			return kind;
		default:
			return null;
	}
}

function rectangle(value: unknown): Rectangle | null {
	const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) => field(value, key));
	return typeof x === 'number' &&
		typeof y === 'number' &&
		typeof width === 'number' &&
		typeof height === 'number' &&
		[x, y, width, height].every(Number.isFinite)
		? { x, y, width, height }
		: null;
}

function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

function field(value: unknown, key: string): unknown {
	return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}
