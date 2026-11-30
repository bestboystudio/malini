export type PickerCommand =
	{ readonly kind: 'select' } | { readonly kind: 'comment' } | { readonly kind: 'end' };

export const MAX_COMMENT_CHARS = 4_000;

export function pickerScript(command: PickerCommand): string {
	return `(${PICKER_PROGRAM})(${JSON.stringify(command)}, ${JSON.stringify(PICKER_CSS)}, ${JSON.stringify(GLYPHS)}, ${CSS_PATH})`;
}

export function sourceScript(domPath: string): string {
	return `(${SOURCE_PROGRAM})(${JSON.stringify(domPath)})`;
}

/* eslint-disable @malini/desktop/no-literal-product-colors */
export const PAGE_PALETTE = {
	surface: '#2a2927',
	raised: '#312f2d',
	border: '#42403f',
	borderSoft: '#42403f99',
	text: '#f7f5f3',
	secondary: '#b8b5b2',
	faint: '#86817e',
	placeholder: '#74706d',
	accent: '#3e9df3',
	accentFill: '#3e9df31f',
	accentRing: '#3e9df359',
	send: '#fcfbfb',
	sendHover: '#ede9e7',
	sendText: '#161413',
	shadow: '#00000066',
	shadowNear: '#00000033',
} as const;
/* eslint-enable @malini/desktop/no-literal-product-colors */

export const GLYPHS = {
	element:
		'M2.25 3.5V2.25H3.5M6 2.25h1M9.5 2.25h1.25V3.5M2.25 6v1M2.25 9.5v1.25H3.5M6.75 6.75 13.5 9.25 10.5 10.5 9.25 13.5Z',
	enter: 'M12.25 3.25v3.25a2.5 2.5 0 0 1-2.5 2.5h-6M7.5 5.25 3.75 9l3.75 3.75',
	user: 'M5.5 4.75a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0ZM3.75 13.25v-.5a3 3 0 0 1 3-3h2.5a3 3 0 0 1 3 3v.5',
} as const;

export const SYSTEM_FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif`;
const MONO_FONT = `ui-monospace, 'SF Mono', Menlo, monospace`;

export const CSS_PATH = String.raw`(element) => {
	const doc = element.ownerDocument;
	const escape = (value) =>
		globalThis.CSS && typeof CSS.escape === 'function' ? CSS.escape(value) : value;
	const readable = (value) =>
		/^[A-Za-z_][\w-]{0,31}$/.test(value) &&
		!value.startsWith('svelte-') &&
		!/^(?:s|css|sc|jsx)-(?=[\w-]*\d)[\w-]{5,}$/.test(value);
	const parts = [];
	for (let at = element; at && at !== doc.documentElement; at = at.parentElement) {
		if (at === doc.body) {
			parts.unshift('body');
			break;
		}
		if (at.id && doc.querySelectorAll('#' + escape(at.id)).length === 1) {
			parts.unshift(at.localName + '#' + escape(at.id));
			break;
		}
		const classes = Array.from(at.classList).filter(readable).slice(0, 2);
		let piece = at.localName + classes.map((value) => '.' + escape(value)).join('');
		const parent = at.parentElement;
		const twins = parent
			? Array.from(parent.children).filter((sibling) => sibling.localName === at.localName)
			: [];
		if (twins.length > 1) piece += ':nth-of-type(' + (twins.indexOf(at) + 1) + ')';
		parts.unshift(piece);
	}
	return parts.length > 0 ? parts.join(' > ') : element.localName;
}`;

const PICKER_CSS = `
[hidden] { display: none !important; }
.layer {
	position: fixed; inset: 0; pointer-events: none;
	font: 13px/20px ${SYSTEM_FONT}; color: ${PAGE_PALETTE.text};
	-webkit-font-smoothing: antialiased; letter-spacing: normal; text-align: left;
}
.veil { position: fixed; inset: 0; pointer-events: auto; cursor: default; }
.veil.select { cursor: crosshair; }
.box {
	position: fixed; top: 0; left: 0; box-sizing: border-box;
	border: 1.5px solid ${PAGE_PALETTE.accent}; border-radius: 3px; background: ${PAGE_PALETTE.accentFill};
	transition: transform 80ms ease-out, width 80ms ease-out, height 80ms ease-out;
}
.box.area { border-style: dashed; border-radius: 2px; transition: none; }
.box.locked {
	border-width: 2px; border-style: solid; background: transparent;
	box-shadow: 0 0 0 3px ${PAGE_PALETTE.accentRing};
}
.tag {
	position: fixed; top: 0; left: 0; display: flex; align-items: baseline; gap: 6px;
	box-sizing: border-box; max-width: calc(100vw - 12px); padding: 2px 7px;
	border: 1px solid ${PAGE_PALETTE.border}; border-radius: 6px; background: ${PAGE_PALETTE.raised};
	box-shadow: 0 2px 8px ${PAGE_PALETTE.shadowNear};
	font: 500 11px/16px ${MONO_FONT}; white-space: nowrap;
}
.tag-name, .chip-name { overflow: hidden; text-overflow: ellipsis; }
.tag-size, .chip-size { flex: none; color: ${PAGE_PALETTE.faint}; font-weight: 400; }
.hint {
	position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
	display: flex; gap: 8px; padding: 6px 12px;
	border: 1px solid ${PAGE_PALETTE.border}; border-radius: 999px; background: ${PAGE_PALETTE.raised};
	box-shadow: 0 8px 24px ${PAGE_PALETTE.shadow}; font-size: 12px; line-height: 16px; white-space: nowrap;
}
.hint.bottom { top: auto; bottom: 12px; }
.hint-keys { color: ${PAGE_PALETTE.faint}; }
.panel {
	position: fixed; top: 0; left: 0; display: flex; flex-direction: column;
	box-sizing: border-box; overflow: hidden;
	border: 1px solid ${PAGE_PALETTE.borderSoft}; border-radius: 12px; background: ${PAGE_PALETTE.surface};
	box-shadow: 0 16px 40px ${PAGE_PALETTE.shadow}, 0 2px 8px ${PAGE_PALETTE.shadowNear};
	pointer-events: auto; cursor: default; transition: border-color 150ms ease-out;
	animation: malini-picker-in 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.panel:hover, .panel:focus-within { border-color: ${PAGE_PALETTE.border}; }
.head { display: flex; padding: 10px 12px 0; }
.chip {
	display: inline-flex; align-items: center; gap: 6px; max-width: 100%; box-sizing: border-box;
	height: 22px; padding: 0 7px 0 6px; border: 1px solid ${PAGE_PALETTE.border}; border-radius: 6px;
	background: ${PAGE_PALETTE.raised}; color: ${PAGE_PALETTE.secondary};
	font: 12px/16px ${MONO_FONT}; white-space: nowrap;
}
.chip svg { flex: none; width: 12px; height: 12px; color: ${PAGE_PALETTE.faint}; }
.field {
	all: unset; display: block; box-sizing: border-box; width: 100%; min-height: 48px; max-height: 168px;
	overflow-y: auto; padding: 8px 14px 4px; color: ${PAGE_PALETTE.text}; font: inherit; font-size: 14px;
	line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; caret-color: ${PAGE_PALETTE.text};
	cursor: text;
}
.field::placeholder { color: ${PAGE_PALETTE.placeholder}; opacity: 1; }
.foot { display: flex; justify-content: flex-end; padding: 4px 8px 8px; }
.add {
	all: unset; display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box;
	height: 28px; padding: 0 8px 0 12px; border-radius: 999px;
	background: ${PAGE_PALETTE.send}; color: ${PAGE_PALETTE.sendText};
	font: 500 12px/16px ${SYSTEM_FONT}; white-space: nowrap; cursor: pointer;
	transition: transform 100ms ease-out;
}
.add:hover { background: ${PAGE_PALETTE.sendHover}; }
.add:active { transform: scale(0.97); }
.add:focus-visible { box-shadow: 0 0 0 2px ${PAGE_PALETTE.surface}, 0 0 0 4px ${PAGE_PALETTE.accent}; }
.keys { display: inline-flex; align-items: center; opacity: 0.55; }
.keys svg { width: 12px; height: 12px; margin-left: -1px; }
.live { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@keyframes malini-picker-in { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
@media (prefers-reduced-motion: reduce) {
	.box, .add, .panel { transition: none; }
	.panel { animation: none; }
}
`;

const PICKER_PROGRAM = String.raw`(command, css, glyphs, cssPath) => {
	const KEY = '__maliniPicker';
	const running = globalThis[KEY];
	if (command.kind === 'end') {
		if (running) running.end();
		return null;
	}
	if (command.kind === 'comment') return running ? running.comment() : null;
	return (running || start()).select();

	function start() {
		const doc = document;
		const previousFocus =
			doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
		const host = doc.createElement('malini-picker');
		host.style.cssText =
			'all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important; pointer-events: none !important;';
		const root = host.attachShadow({ mode: 'closed' });
		adopt(root);

		const layer = part('div', 'layer');
		const veil = part('div', 'veil');
		const box = part('div', 'box');
		const tag = part('div', 'tag');
		const tagName = part('span', 'tag-name');
		const tagSize = part('span', 'tag-size');
		tag.append(tagName, tagSize);
		const hint = part('div', 'hint');
		const hintMain = part('span', 'hint-main');
		const hintKeys = part('span', 'hint-keys');
		hint.append(hintMain, hintKeys);
		const panel = part('div', 'panel');
		panel.setAttribute('role', 'dialog');
		panel.setAttribute('aria-modal', 'true');
		const head = part('div', 'head');
		const chip = part('span', 'chip');
		const chipName = part('span', 'chip-name');
		const chipSize = part('span', 'chip-size');
		chip.append(glyph(glyphs.element), chipName, chipSize);
		head.append(chip);
		const field = doc.createElement('textarea');
		field.className = 'field';
		field.rows = 2;
		field.maxLength = ${MAX_COMMENT_CHARS};
		field.placeholder = 'What should change. Optional';
		field.setAttribute('aria-label', 'Comment');
		const foot = part('div', 'foot');
		const add = doc.createElement('button');
		add.type = 'button';
		add.className = 'add';
		add.setAttribute('aria-keyshortcuts', 'Meta+Enter');
		const keys = part('span', 'keys');
		keys.setAttribute('aria-hidden', 'true');
		keys.append('⌘', glyph(glyphs.enter));
		add.append('Add to chat', keys);
		foot.append(add);
		panel.append(head, field, foot);
		const live = part('div', 'live');
		live.setAttribute('role', 'status');
		layer.append(veil, box, tag, hint, panel, live);
		root.append(layer);
		for (const piece of [box, tag, hint, panel]) piece.hidden = true;
		doc.documentElement.append(host);

		let mode = 'idle';
		let current = null;
		let picked = null;
		let drag = null;
		let lastPoint = null;
		let side = null;
		let pending = null;
		let scheduled = false;
		let ended = false;
		let usedKeys = false;

		const ui = {
			pointerdown: onPointerDown,
			pointermove: onPointerMove,
			pointerup: onPointerUp,
			pointercancel: onPointerCancel,
			click: onClick,
			contextmenu: onContextMenu,
			keydown: onKey,
			input: refresh,
		};
		const pointerish = new Set([
			'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointerdown', 'pointermove',
			'pointerup', 'pointercancel', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave',
			'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
			'dragstart',
		]);
		const types = [
			...pointerish, 'wheel', 'keydown', 'keyup', 'keypress', 'beforeinput', 'input',
			'compositionstart', 'compositionupdate', 'compositionend', 'paste', 'copy', 'cut', 'select',
			'focusin', 'focusout', 'focus', 'blur',
		];
		for (const type of types) window.addEventListener(type, guard, { capture: true });
		addEventListener('scroll', onScroll, { capture: true, passive: true });
		addEventListener('resize', schedule, { passive: true });

		const api = { select, comment, end };
		globalThis[KEY] = api;
		return api;

		function select() {
			return new Promise((resolve) => {
				finish(null);
				pending = resolve;
				if (mode !== 'select') enterSelect();
				else announce('Pick mode. Click an element, or drag an area. Escape leaves.');
			});
		}

		function enterSelect() {
			mode = 'select';
			picked = null;
			drag = null;
			side = null;
			panel.hidden = true;
			veil.classList.add('select');
			showHint();
			if (lastPoint) hover(lastPoint.x, lastPoint.y);
			announce('Pick mode. Click an element, or drag an area. Escape leaves.');
			schedule();
		}

		function comment() {
			return new Promise((resolve) => {
				finish(null);
				if (!picked || ended) {
					resolve(null);
					return;
				}
				pending = resolve;
				mode = 'comment';
				side = null;
				const name = picked.element ? nameOf(picked.element) : 'Area';
				chipName.textContent = name;
				chipSize.textContent = size(picked.rect);
				panel.setAttribute('aria-label', 'Comment on ' + (picked.element ? name : 'the area'));
				field.value = '';
				veil.classList.remove('select');
				panel.hidden = false;
				refresh();
				field.focus({ preventScroll: true });
				announce('Picked ' + name + '. Write a comment, then press Command Return.');
			});
		}

		function end() {
			if (ended) return;
			ended = true;
			for (const type of types) window.removeEventListener(type, guard, true);
			removeEventListener('scroll', onScroll, true);
			removeEventListener('resize', schedule);
			host.remove();
			if (globalThis[KEY] === api) delete globalThis[KEY];
			if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
				previousFocus.focus({ preventScroll: true });
			}
			finish(null);
		}

		function finish(value) {
			const resolve = pending;
			pending = null;
			if (resolve) resolve(value);
		}

		async function lock(selection) {
			mode = 'locked';
			drag = null;
			picked = selection;
			for (const piece of [box, tag, hint]) piece.hidden = true;
			await nextFrames();
			if (ended || picked !== selection) return;
			const element = selection.element;
			if (element) selection.rect = element.getBoundingClientRect();
			const rect = {
				top: selection.rect.top,
				left: selection.rect.left,
				width: selection.rect.width,
				height: selection.rect.height,
			};
			selection.page = { top: rect.top + scrollY, left: rect.left + scrollX };
			const base = {
				rect,
				scroll: { x: scrollX, y: scrollY },
				url: location.href,
				viewport: { width: innerWidth, height: innerHeight },
			};
			if (!element) {
				finish({ kind: 'area', ...base });
				return;
			}
			finish({
				kind: 'element',
				...base,
				domPath: cssPath(element),
				html: element.outerHTML.slice(0, 2048),
				text: (element.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300),
			});
		}

		function addToChat() {
			if (mode !== 'comment') return;
			mode = 'added';
			finish({ kind: 'add', comment: field.value.trim() });
		}

		function reselect() {
			if (mode !== 'comment') return;
			enterSelect();
			finish({ kind: 'reselect' });
		}

		function guard(event) {
			if (event.target !== host) {
				if (pointerish.has(event.type)) block(event);
				else if (event.type === 'keydown') onKey(event);
				return;
			}
			event.stopImmediatePropagation();
			const handle = ui[event.type];
			if (handle) handle(event);
		}

		function block(event) {
			event.preventDefault();
			event.stopImmediatePropagation();
		}

		function inPanel(event) {
			if (panel.hidden) return false;
			if (event.detail === 0 && event.type === 'click') return panel.contains(root.activeElement);
			const hit = root.elementFromPoint(event.clientX, event.clientY);
			return hit !== null && panel.contains(hit);
		}

		function onPointerDown(event) {
			lastPoint = { x: event.clientX, y: event.clientY };
			if (inPanel(event)) return;
			event.preventDefault();
			if (mode === 'comment') {
				reselect();
				return;
			}
			if (mode !== 'select' || event.button !== 0) return;
			drag = { id: event.pointerId, x: event.clientX, y: event.clientY, area: false, rect: null };
			try {
				veil.setPointerCapture(event.pointerId);
			} catch {}
		}

		function onPointerMove(event) {
			lastPoint = { x: event.clientX, y: event.clientY };
			if (mode !== 'select') return;
			if (drag && drag.id === event.pointerId) {
				const dx = event.clientX - drag.x;
				const dy = event.clientY - drag.y;
				if (!drag.area && (Math.abs(dx) >= 4 || Math.abs(dy) >= 4)) drag.area = true;
				if (drag.area) {
					drag.rect = between(drag.x, drag.y, event.clientX, event.clientY);
					schedule();
					return;
				}
			}
			hover(event.clientX, event.clientY);
		}

		function onPointerUp(event) {
			if (mode !== 'select' || !drag || drag.id !== event.pointerId) return;
			const done = drag;
			drag = null;
			if (done.area) {
				const rect = between(done.x, done.y, event.clientX, event.clientY);
				if (rect.width >= 2 && rect.height >= 2) lock({ element: null, rect });
				else schedule();
				return;
			}
			hover(event.clientX, event.clientY);
			if (current) lock({ element: current, rect: current.getBoundingClientRect() });
		}

		function onPointerCancel() {
			drag = null;
			schedule();
		}

		function onContextMenu(event) {
			if (!inPanel(event)) event.preventDefault();
		}

		function onScroll() {
			if (mode === 'select' && lastPoint && !drag) hover(lastPoint.x, lastPoint.y);
			schedule();
		}

		function onClick(event) {
			if (!inPanel(event)) {
				event.preventDefault();
				return;
			}
			const hit = event.detail === 0 ? root.activeElement : root.elementFromPoint(event.clientX, event.clientY);
			if (hit && add.contains(hit)) addToChat();
		}

		function onKey(event) {
			if (event.isComposing) return;
			const own = event.target === host;
			if (event.key === 'Escape') {
				block(event);
				if (mode === 'comment') reselect();
				else end();
				return;
			}
			if (mode === 'select') {
				if (moveSelection(event)) block(event);
				return;
			}
			if (mode !== 'comment' || !own) return;
			if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				addToChat();
			} else if (event.key === 'Tab') {
				event.preventDefault();
				(root.activeElement === field ? add : field).focus();
			}
		}

		function moveSelection(event) {
			if (event.key === 'Enter') {
				if (current) lock({ element: current, rect: current.getBoundingClientRect() });
				return true;
			}
			const steps = {
				ArrowUp: 'parentElement',
				ArrowDown: 'firstElementChild',
				ArrowLeft: 'previousElementSibling',
				ArrowRight: 'nextElementSibling',
			};
			const step = steps[event.key];
			if (!step) return false;
			const next = current ? current[step] : startingElement();
			if (next && next !== doc.documentElement) {
				current = next;
				if (typeof current.scrollIntoView === 'function') {
					current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				}
				announce(nameOf(current));
			}
			if (!usedKeys) {
				usedKeys = true;
				showHint();
			}
			schedule();
			return true;
		}

		function startingElement() {
			const center = doc.elementFromPoint(innerWidth / 2, innerHeight / 2);
			return center && center !== host && center !== doc.documentElement ? center : doc.body;
		}

		function hover(x, y) {
			const target = doc
				.elementsFromPoint(x, y)
				.find((element) => element !== host && element !== doc.documentElement);
			if (target && target !== current) {
				current = target;
				schedule();
			}
		}

		function refresh() {
			field.style.height = 'auto';
			field.style.height = Math.min(field.scrollHeight, 160) + 'px';
			schedule();
		}

		function schedule() {
			if (scheduled || ended) return;
			scheduled = true;
			requestAnimationFrame(update);
		}

		function update() {
			scheduled = false;
			if (ended) return;
			if (mode === 'select') {
				const area = drag && drag.area ? drag.rect : null;
				const rect = area || (current && current.isConnected ? current.getBoundingClientRect() : null);
				outline(rect, area ? 'area' : '');
				showTag(rect, area ? 'Area' : current && nameOf(current));
				placeHint(rect);
			} else if (mode === 'comment' && picked) {
				const rect = pickedRect();
				outline(rect, picked.element ? 'locked' : 'locked area');
				placePanel(rect);
			}
		}

		function pickedRect() {
			if (picked.element && picked.element.isConnected) return picked.element.getBoundingClientRect();
			const top = picked.page.top - scrollY;
			const left = picked.page.left - scrollX;
			return { top, left, width: picked.rect.width, height: picked.rect.height, right: left + picked.rect.width, bottom: top + picked.rect.height };
		}

		function outline(rect, kind) {
			box.hidden = !rect;
			if (!rect) return;
			box.className = kind ? 'box ' + kind : 'box';
			box.style.transform = 'translate(' + rect.left + 'px, ' + rect.top + 'px)';
			box.style.width = rect.width + 'px';
			box.style.height = rect.height + 'px';
		}

		function showTag(rect, name) {
			tag.hidden = !rect || !name;
			if (tag.hidden) return;
			tagName.textContent = name;
			tagSize.textContent = size(rect);
			const width = tag.offsetWidth;
			const height = tag.offsetHeight;
			let top = rect.top - height - 6;
			if (top < 6) top = rect.top + rect.height + 6;
			if (top + height > innerHeight - 6) top = clamp(rect.top + 6, 6, innerHeight - height - 6);
			const left = clamp(rect.left, 6, innerWidth - width - 6);
			tag.style.transform = 'translate(' + left + 'px, ' + top + 'px)';
		}

		function showHint() {
			hintMain.textContent = usedKeys ? 'Arrow keys to move' : 'Click an element. Or drag an area';
			hintKeys.textContent = usedKeys ? 'Enter to pick · Esc to leave' : 'Esc to leave';
			hint.hidden = false;
		}

		function placeHint(rect) {
			hint.hidden = false;
			const width = hint.offsetWidth;
			const height = hint.offsetHeight;
			const covered =
				Boolean(rect) &&
				rect.top < height + 20 &&
				rect.top + rect.height > 0 &&
				rect.left < (innerWidth + width) / 2 &&
				rect.left + rect.width > (innerWidth - width) / 2;
			hint.classList.toggle('bottom', covered);
		}

		function placePanel(rect) {
			const margin = 8;
			const gap = 8;
			const width = Math.min(320, innerWidth - margin * 2);
			panel.style.width = width + 'px';
			const height = panel.offsetHeight;
			const right = rect.left + rect.width;
			const bottom = rect.top + rect.height;
			if (!side) {
				if (innerHeight - bottom - gap - margin >= height) side = 'below';
				else if (rect.top - gap - margin >= height) side = 'above';
				else if (innerWidth - right - gap - margin >= width) side = 'right';
				else if (rect.left - gap - margin >= width) side = 'left';
				else side = 'inside';
			}
			const endAligned = rect.left + width > innerWidth - margin && right - width >= margin;
			let left = endAligned ? right - width : rect.left;
			let top = bottom - height - margin;
			if (side === 'below') top = bottom + gap;
			if (side === 'above') top = rect.top - gap - height;
			if (side === 'right' || side === 'left') {
				left = side === 'right' ? right + gap : rect.left - gap - width;
				top = rect.top;
			}
			panel.style.left = clamp(left, margin, innerWidth - width - margin) + 'px';
			panel.style.top = clamp(top, margin, innerHeight - height - margin) + 'px';
			panel.style.transformOrigin =
				(side === 'above' ? 'bottom ' : 'top ') +
				(side === 'left' || (side !== 'right' && endAligned) ? 'right' : 'left');
		}

		function between(x1, y1, x2, y2) {
			const left = clamp(Math.min(x1, x2), 0, innerWidth);
			const top = clamp(Math.min(y1, y2), 0, innerHeight);
			const width = clamp(Math.max(x1, x2), 0, innerWidth) - left;
			const height = clamp(Math.max(y1, y2), 0, innerHeight) - top;
			return { top, left, width, height };
		}

		function nameOf(element) {
			return cssPath(element).split(' > ').pop().replace(/:nth-of-type\(\d+\)$/, '');
		}

		function announce(text) {
			live.textContent = text;
		}

		function nextFrames() {
			return new Promise((resolve) => {
				const timer = setTimeout(resolve, 150);
				requestAnimationFrame(() =>
					requestAnimationFrame(() => {
						clearTimeout(timer);
						resolve();
					}),
				);
			});
		}

		function size(rect) {
			return Math.round(rect.width) + ' × ' + Math.round(rect.height);
		}

		function clamp(value, min, max) {
			return Math.min(Math.max(value, min), Math.max(min, max));
		}

		function part(name, className) {
			const element = doc.createElement(name);
			element.className = className;
			return element;
		}

		function adopt(target) {
			try {
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(css);
				target.adoptedStyleSheets = [sheet];
			} catch {
				const style = doc.createElement('style');
				style.textContent = css;
				target.append(style);
			}
		}

		function glyph(path) {
			const ns = 'http://www.w3.org/2000/svg';
			const svg = doc.createElementNS(ns, 'svg');
			const attributes = {
				viewBox: '0 0 16 16',
				fill: 'none',
				stroke: 'currentColor',
				'stroke-width': '1.5',
				'stroke-linecap': 'round',
				'stroke-linejoin': 'round',
				'aria-hidden': 'true',
			};
			for (const name of Object.keys(attributes)) svg.setAttribute(name, attributes[name]);
			const line = doc.createElementNS(ns, 'path');
			line.setAttribute('d', path);
			svg.append(line);
			return svg;
		}
	}
}`;

const SOURCE_PROGRAM = String.raw`(path) => {
	try {
		const element = document.querySelector(path);
		if (!element) return null;
		for (let at = element, depth = 0; at && depth < 50; at = at.parentElement, depth += 1) {
			const loc = at.__svelte_meta && at.__svelte_meta.loc;
			if (loc && loc.file && typeof loc.line === 'number') {
				return loc.file + ':' + loc.line + ':' + (typeof loc.column === 'number' ? loc.column : 0);
			}
		}
		const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
		let fiber = fiberKey ? element[fiberKey] : null;
		for (let depth = 0; fiber && depth < 200; fiber = fiber.return, depth += 1) {
			const source = fiber._debugSource;
			if (source && source.fileName && typeof source.lineNumber === 'number') {
				return (
					source.fileName +
					':' +
					source.lineNumber +
					(typeof source.columnNumber === 'number' ? ':' + source.columnNumber : '')
				);
			}
		}
		for (let at = element, depth = 0; at && depth < 50; at = at.parentElement, depth += 1) {
			const component = at.__vueParentComponent;
			const file = component && component.type && component.type.__file;
			if (typeof file === 'string' && file.length > 0) return file;
		}
	} catch {}
	return null;
}`;
