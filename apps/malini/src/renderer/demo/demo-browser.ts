import type { BrowserBounds, BrowserPick, BrowserState, BrowserTabArgs } from '$contract/browser';
import type { DemoEmit, DemoHandlers } from './demo-bridge';
import { sessionId } from './demo-data';
import { demoMediaUrl } from './demo-media';

/* eslint-disable @malini/desktop/no-literal-product-colors */
const PAGE_CSS = `
:host { all: initial; position: fixed; z-index: 2147483000; }
[hidden] { display: none !important; }
.frame {
	position: fixed; overflow: hidden; border-radius: 8px; background: #161616;
	font: 13px/20px -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
	color: #ece9e6; -webkit-font-smoothing: antialiased;
}
.site { display: flex; flex-direction: column; height: 100%; }
header { display: flex; align-items: center; justify-content: space-between; padding: 16px 22px; }
.logo { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 14px; }
.logo i { width: 14px; height: 14px; border-radius: 50%; background: linear-gradient(135deg, #6d5cf6, #ff6a2b); }
header nav { display: flex; gap: 16px; color: #8d8985; font-size: 12px; }
main {
	flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
	gap: 10px; padding: 12px 22px 28px; text-align: center;
}
h1 { margin: 0; font-size: 26px; line-height: 32px; font-weight: 650; letter-spacing: -0.02em; }
main p { margin: 0 0 10px; color: #8d8985; }
main img { width: 100%; max-width: 440px; border-radius: 12px; }
footer {
	display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
	padding: 14px 22px 18px; border-top: 1px solid #262524; color: #6f6b68; font-size: 12px;
}
footer nav { display: flex; align-items: baseline; gap: 14px; }
footer a { color: #8d8985; text-decoration: none; }
footer a.changelog {
	color: #ffffff; font-size: 14px; font-weight: 650; text-decoration: underline;
	text-underline-offset: 3px; transition: color 400ms ease;
}
footer a.changelog.fixed { color: #8d8985; font-size: 12px; font-weight: 400; text-decoration: none; }
footer a.changelog.fixed:hover { text-decoration: underline; }
.picking .site { cursor: crosshair; user-select: none; }
.box {
	position: absolute; top: 0; left: 0; box-sizing: border-box; pointer-events: none;
	border: 1.5px solid #3e9df3; border-radius: 3px; background: #3e9df31f;
	transition: transform 80ms ease-out, width 80ms ease-out, height 80ms ease-out;
}
.box.area { border-style: dashed; border-radius: 2px; transition: none; }
.box.locked { border-width: 2px; border-style: solid; background: transparent; box-shadow: 0 0 0 3px #3e9df359; }
.tag {
	position: absolute; top: 0; left: 0; display: flex; align-items: baseline; gap: 6px; padding: 2px 7px;
	pointer-events: none; border: 1px solid #42403f; border-radius: 6px; background: #312f2d; color: #f7f5f3;
	box-shadow: 0 2px 8px #00000033; font: 500 11px/16px ui-monospace, 'SF Mono', Menlo, monospace;
	white-space: nowrap;
}
.tag span, .chip-size { color: #86817e; font-weight: 400; }
.hint {
	position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px;
	padding: 6px 12px; border: 1px solid #42403f; border-radius: 999px; background: #312f2d;
	color: #f7f5f3; box-shadow: 0 8px 24px #00000066; font-size: 12px; line-height: 16px;
	white-space: nowrap; pointer-events: none;
}
.hint span { color: #86817e; }
.panel {
	position: absolute; top: 0; left: 0; display: flex; flex-direction: column; box-sizing: border-box;
	width: 320px; max-width: calc(100% - 16px); overflow: hidden;
	border: 1px solid #42403f; border-radius: 12px; background: #2a2927; color: #f7f5f3;
	box-shadow: 0 16px 40px #00000066, 0 2px 8px #00000033;
	animation: picker-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.head { display: flex; padding: 10px 12px 0; }
.chip {
	display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 7px 0 6px;
	border: 1px solid #42403f; border-radius: 6px; background: #312f2d; color: #b8b5b2;
	font: 12px/16px ui-monospace, 'SF Mono', Menlo, monospace; white-space: nowrap;
}
.chip svg, .add svg { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.chip svg { width: 12px; height: 12px; color: #86817e; }
.field {
	all: unset; display: block; box-sizing: border-box; width: 100%; min-height: 48px; padding: 8px 14px 4px;
	font-size: 14px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text;
}
.field::placeholder { color: #74706d; }
.foot { display: flex; justify-content: flex-end; padding: 4px 8px 8px; }
.add {
	all: unset; display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box;
	height: 28px; padding: 0 8px 0 12px; border-radius: 999px; background: #fcfbfb; color: #161413;
	font-size: 12px; font-weight: 500; line-height: 16px; white-space: nowrap; cursor: pointer;
}
.add:hover { background: #ede9e7; }
.keys { display: inline-flex; align-items: center; opacity: 0.55; }
.keys svg { width: 12px; height: 12px; margin-left: -1px; }
@keyframes picker-in { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
`;
/* eslint-enable @malini/desktop/no-literal-product-colors */

const GLYPHS = {
	element:
		'M2.25 3.5V2.25H3.5M6 2.25h1M9.5 2.25h1.25V3.5M2.25 6v1M2.25 9.5v1.25H3.5M6.75 6.75 13.5 9.25 10.5 10.5 9.25 13.5Z',
	enter: 'M12.25 3.25v3.25a2.5 2.5 0 0 1-2.5 2.5h-6M7.5 5.25 3.75 9l3.75 3.75',
} as const;

const glyph = (name: keyof typeof GLYPHS): string =>
	`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${GLYPHS[name]}"/></svg>`;

const SITE = (hero: string): string => `
	<div class="site">
		<header>
			<span class="logo" data-pick="span.logo"><i></i>Tony</span>
			<nav><span data-pick="a.docs">Docs</span><span data-pick="a.download">Download</span></nav>
		</header>
		<main>
			<h1 data-pick="h1">Talk to your Mac.</h1>
			<p data-pick="p.lede">Tony listens, then does what you said.</p>
			${hero ? `<img data-pick="img.hero" src="${hero}" alt="">` : ''}
		</main>
		<footer>
			<span data-pick="span.copyright">© 2026 Bestboy</span>
			<nav>
				<a data-pick="a" href="#privacy">Privacy</a>
				<a data-pick="a" href="#terms">Terms</a>
				<a class="changelog" data-pick="a.changelog" href="#changelog">Changelog</a>
			</nav>
		</footer>
	</div>`;

type Pick = Readonly<{
	tab: BrowserTabArgs;
	resolve: (pick: BrowserPick | null) => void;
}>;

type Point = Readonly<{ x: number; y: number }>;

const states = new Map<string, BrowserState>();
const keyOf = (tab: BrowserTabArgs): string => `${tab.workstreamId}/${tab.tabId}`;
let shown: string | null = null;
let pending: Pick | null = null;
let locked = false;
let dragFrom: Point | null = null;
let dragged: Box | null = null;
let page: ShadowRoot | null = null;

function blank(tab: BrowserTabArgs): BrowserState {
	return {
		workstreamId: tab.workstreamId,
		tabId: tab.tabId,
		url: '',
		title: '',
		favicon: null,
		loading: false,
		canGoBack: false,
		canGoForward: false,
		failure: null,
	};
}

function part<Tag extends keyof HTMLElementTagNameMap>(
	tag: Tag,
	className: string,
	html = '',
): HTMLElementTagNameMap[Tag] {
	const element = document.createElement(tag);
	element.className = className;
	element.innerHTML = html;
	return element;
}

function root(): ShadowRoot {
	if (page) return page;
	const host = document.createElement('div');
	host.dataset['demoPage'] = '';
	page = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = PAGE_CSS;
	const frame = part('div', 'frame', SITE(demoMediaUrl('tony-hero-after.webp') ?? ''));
	frame.hidden = true;
	page.append(style, frame);
	document.body.append(host);
	return page;
}

function frameOf(): HTMLElement {
	const frame = root().querySelector<HTMLElement>('.frame');
	if (!frame) throw new Error('the demo page has no frame');
	return frame;
}

function place(bounds: BrowserBounds): void {
	const frame = frameOf();
	Object.assign(frame.style, {
		left: `${bounds.x}px`,
		top: `${bounds.y}px`,
		width: `${bounds.width}px`,
		height: `${bounds.height}px`,
	});
	frame.hidden = false;
}

function hide(tab: BrowserTabArgs): void {
	if (shown !== keyOf(tab)) return;
	shown = null;
	frameOf().hidden = true;
}

type Box = Readonly<{ left: number; top: number; width: number; height: number }>;

function boxOf(element: Element): Box {
	const frame = frameOf().getBoundingClientRect();
	const rect = element.getBoundingClientRect();
	return {
		left: rect.left - frame.left,
		top: rect.top - frame.top,
		width: rect.width,
		height: rect.height,
	};
}

function at(element: HTMLElement, box: Box): void {
	Object.assign(element.style, {
		transform: `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`,
		width: `${Math.round(box.width)}px`,
		height: `${Math.round(box.height)}px`,
	});
}

function moveTo(element: HTMLElement, left: number, top: number): void {
	element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function clear(selector: string): void {
	for (const element of frameOf().querySelectorAll(selector)) element.remove();
}

function sizeOf(box: Box): string {
	return `${Math.round(box.width)}×${Math.round(box.height)}`;
}

function outline(box: Box, name: string, area: boolean): void {
	const frame = frameOf();
	const edge = frame.querySelector<HTMLElement>('.box') ?? frame.appendChild(part('div', 'box'));
	const tag = frame.querySelector<HTMLElement>('.tag') ?? frame.appendChild(part('div', 'tag'));
	edge.classList.toggle('area', area);
	at(edge, box);
	tag.innerHTML = `${name}<span>${sizeOf(box)}</span>`;
	moveTo(tag, box.left, box.top - 24 < 4 ? box.top + box.height + 6 : box.top - 24);
}

function hover(target: Element | null): void {
	if (locked || dragFrom) return;
	const element = target?.closest<HTMLElement>('[data-pick]');
	if (element) outline(boxOf(element), element.dataset['pick'] ?? '', false);
	else clear('.box, .tag');
}

function pointOf(event: PointerEvent): Point {
	const frame = frameOf().getBoundingClientRect();
	return { x: event.clientX - frame.left, y: event.clientY - frame.top };
}

function stretch(event: PointerEvent): void {
	if (!dragFrom || locked) return;
	const to = pointOf(event);
	const box = {
		left: Math.min(dragFrom.x, to.x),
		top: Math.min(dragFrom.y, to.y),
		width: Math.abs(to.x - dragFrom.x),
		height: Math.abs(to.y - dragFrom.y),
	};
	if (!dragged && Math.max(box.width, box.height) < 4) return;
	dragged = box;
	outline(box, 'Area', true);
}

function selecting(): void {
	locked = false;
	clear('.box, .tag, .hint, .panel');
	frameOf().append(
		part('div', 'hint', 'Click an element. Or drag an area<span>Esc to leave</span>'),
	);
}

function endPick(): void {
	pending = null;
	locked = false;
	dragFrom = null;
	dragged = null;
	frameOf().classList.remove('picking');
	clear('.box, .tag, .hint, .panel');
}

function lock(element: HTMLElement | null, box: Box): void {
	const pick = pending;
	if (!pick) return;
	locked = true;
	const frame = frameOf();
	clear('.hint, .tag');
	frame.querySelector('.box')?.classList.add('locked');
	const name = element?.dataset['pick'] ?? 'Area';
	const panel = part(
		'div',
		'panel',
		`<div class="head"><span class="chip">${glyph('element')}${name}<span class="chip-size">${sizeOf(box)}</span></span></div>
		<textarea class="field" rows="2" maxlength="4000" placeholder="What should change. Optional" aria-label="Comment"></textarea>
		<div class="foot"><button class="add" type="button" aria-keyshortcuts="Meta+Enter">Add to chat<span class="keys" aria-hidden="true">⌘${glyph('enter')}</span></button></div>`,
	);
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-label', element ? `Comment on ${name}` : 'Comment on the area');
	frame.append(panel);
	const width = panel.offsetWidth;
	const height = panel.offsetHeight;
	const below = box.top + box.height + 10;
	moveTo(
		panel,
		Math.min(Math.max(8, box.left + box.width - width), frame.clientWidth - width - 8),
		below + height < frame.clientHeight - 8 ? below : Math.max(8, box.top - height - 10),
	);
	const field = panel.querySelector('textarea');
	const add = panel.querySelector('button');
	if (!field || !add) return;
	const submit = (): void => {
		endPick();
		pick.resolve(picked(pick.tab, element, box, field.value.trim()));
		if (element) fixOnceAnswered(pick.tab.workstreamId, element);
	};
	add.addEventListener('click', submit);
	field.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			selecting();
		}
		if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		submit();
	});
	field.focus({ preventScroll: true });
}

function picked(
	tab: BrowserTabArgs,
	element: HTMLElement | null,
	box: Box,
	comment: string,
): BrowserPick {
	const text = element?.textContent?.trim() ?? '';
	return {
		reference: {
			url: states.get(keyOf(tab))?.url ?? '',
			rect: { top: box.top, left: box.left, width: box.width, height: box.height },
			...(element ? { domPath: element.dataset['pick'] ?? '', html: element.outerHTML } : {}),
			...(text ? { text } : {}),
			...(comment ? { comment } : {}),
		},
		screenshot: { mediaType: 'image/png', base64: blankShot() },
	};
}

function blankShot(): string {
	const canvas = document.createElement('canvas');
	canvas.width = 1;
	canvas.height = 1;
	return canvas.toDataURL('image/png').split(',')[1] ?? '';
}

function fixOnceAnswered(workstreamId: string, element: HTMLElement): void {
	let asked: string | null = null;
	const stop = window.malini.on('chat:agent-event', ({ sessionId: id, runId, event }) => {
		if (id !== sessionId(workstreamId)) return;
		if (event['type'] === 'user.message') asked ??= runId;
		if (event['type'] !== 'run.completed' || runId !== asked) return;
		stop();
		element.classList.add('fixed');
	});
}

function cancel(): void {
	const pick = pending;
	endPick();
	pick?.resolve(null);
}

export function pagePart(selector: string): HTMLElement | null {
	return root().querySelector<HTMLElement>(selector);
}

export function openPage(emit: DemoEmit, workstreamId: string, url: string): void {
	const tab = { workstreamId, tabId: `tab-${workstreamId}` };
	const state: BrowserState = { ...blank(tab), url, title: 'Tony' };
	states.set(keyOf(tab), state);
	emit('browser:tab-opened', { ...tab, openerTabId: null, background: false });
	emit('browser:state-changed', state);
}

export const browserHandlers = (emit: DemoEmit): DemoHandlers => {
	const listen = (): void => {
		const frame = frameOf();
		frame.addEventListener('pointerdown', (event) => {
			if (!pending || locked || event.button !== 0) return;
			dragFrom = pointOf(event);
			dragged = null;
		});
		frame.addEventListener('pointermove', (event) => {
			if (!pending) return;
			stretch(event);
			hover(event.target instanceof Element ? event.target : null);
		});
		addEventListener('pointerup', () => {
			const area = dragged;
			dragFrom = null;
			if (pending && !locked && area) lock(null, area);
		});
		frame.addEventListener('click', (event) => {
			const target = event.target instanceof Element ? event.target : null;
			if (target?.closest('.panel')) return;
			if (pending || target?.closest('a')) event.preventDefault();
			if (!pending || locked) return;
			const element = target?.closest<HTMLElement>('[data-pick]');
			if (element) lock(element, boxOf(element));
		});
		addEventListener('keydown', (event) => {
			if (event.key === 'Escape' && pending && !locked) cancel();
		});
	};
	let listening = false;
	const ready = (): void => {
		if (listening) return;
		listening = true;
		listen();
	};
	return {
		'browser.state': (tab) => states.get(keyOf(tab)) ?? blank(tab),
		'browser.navigate': ({ workstreamId, tabId, url }) => {
			const tab = { workstreamId, tabId };
			const state: BrowserState = { ...blank(tab), url, title: 'Tony' };
			states.set(keyOf(tab), state);
			emit('browser:state-changed', state);
		},
		'browser.show': ({ bounds, ...tab }) => {
			if (!states.get(keyOf(tab))?.url) return;
			ready();
			shown = keyOf(tab);
			place(bounds);
		},
		'browser.hide': hide,
		'browser.cover': (tab) => {
			hide(tab);
			return null;
		},
		'browser.snapshot': () => null,
		'browser.reload': () => undefined,
		'browser.open-externally': () => undefined,
		'browser.go-back': () => undefined,
		'browser.go-forward': () => undefined,
		'browser.resized': () => undefined,
		'browser.close': (tab) => {
			states.delete(keyOf(tab));
		},
		'browser.cancel-pick': () => cancel(),
		'browser.pick-element': (tab) =>
			new Promise<BrowserPick | null>((resolve) => {
				cancel();
				ready();
				pending = { tab, resolve };
				frameOf().classList.add('picking');
				selecting();
			}),
	};
};
