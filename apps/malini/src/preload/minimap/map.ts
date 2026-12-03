import { ipcRenderer } from 'electron';
import {
	MINIMAP_HOLD_CHANNEL,
	MINIMAP_PAN_CHANNEL,
	MINIMAP_RESET_CHANNEL,
	MINIMAP_STATE_CHANNEL,
	MINIMAP_TILE_CHANNEL,
	MINIMAP_WHEEL_CHANNEL,
	type MinimapState,
	type MinimapTile,
	type PageViewport,
} from '../../contract/minimap';

const STYLE = `
:root {
	color-scheme: dark;
	--surface: #1a1817;
	--well: #2f2c29;
	--border: #3c3835;
	--text: #d2cecb;
	--secondary: #b3aeaa;
	--hover: #3c3835;
}
@media (prefers-color-scheme: light) {
	:root {
		color-scheme: light;
		--surface: #f0edeb;
		--well: #f9f8f6;
		--border: #e0dcd8;
		--text: #2f2d2b;
		--secondary: #514d49;
		--hover: #f9f8f6;
	}
}
html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
body {
	font: 11px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
	-webkit-font-smoothing: antialiased;
	user-select: none;
}
.map {
	position: fixed;
	inset: 0;
	display: grid;
	grid-template-rows: 1fr 26px;
	overflow: hidden;
	border-radius: 10px;
	background: var(--surface);
	opacity: 0;
	transform: scale(0.96);
	transform-origin: top right;
	transition: opacity 180ms ease-out, transform 180ms ease-out;
}
.map::after {
	content: '';
	position: absolute;
	inset: 0;
	border-radius: inherit;
	box-shadow: inset 0 0 0 0.5px var(--border);
	pointer-events: none;
}
.map.on { opacity: 1; transform: none; }
.thumb { position: relative; overflow: hidden; background: var(--well); cursor: grab; touch-action: none; }
.thumb:active { cursor: grabbing; }
.doc { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
.doc img { position: absolute; display: block; }
.rect {
	position: absolute;
	top: 0;
	left: 0;
	box-sizing: border-box;
	border: 1.5px solid #ffffffe6;
	border-radius: 3px;
	box-shadow: 0 0 0 400px #0000007a;
	pointer-events: none;
}
.foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 4px 0 9px;
	border-top: 0.5px solid var(--border);
	color: var(--secondary);
	font-variant-numeric: tabular-nums;
}
button {
	height: 20px;
	padding: 0 7px;
	border: 0;
	border-radius: 999px;
	background: none;
	color: var(--secondary);
	font: inherit;
	cursor: pointer;
}
button:hover { background: var(--hover); color: var(--text); }
@media (prefers-reduced-motion: reduce) {
	.map { transform: none; transition: opacity 180ms ease-out; }
}
`;

function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string,
	parent: HTMLElement,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	node.className = className;
	parent.append(node);
	return node;
}

const clamp = (value: number, low: number, high: number): number =>
	Math.min(Math.max(value, low), Math.max(low, high));

export function mountMap(): void {
	const style = document.createElement('style');
	style.textContent = STYLE;
	document.head.append(style);
	const map = element('div', 'map', document.body);
	map.setAttribute('role', 'group');
	map.setAttribute('aria-label', 'Page map');
	const thumb = element('div', 'thumb', map);
	const doc = element('div', 'doc', thumb);
	const rect = element('div', 'rect', thumb);
	const foot = element('div', 'foot', map);
	const zoom = element('span', 'zoom', foot);
	const reset = element('button', '', foot);
	reset.type = 'button';
	reset.textContent = 'Reset';

	const images = new Map<number, HTMLImageElement>();
	let viewport: PageViewport | null = null;
	let shown = false;
	let hovered = false;
	let dragging = false;
	let held = false;

	const render = (): void => {
		map.classList.toggle('on', shown);
		if (!viewport) return;
		const scale = thumb.clientWidth / viewport.layoutWidth;
		doc.style.transform = `scale(${String(scale)}) translate(${String(-viewport.layoutX)}px, ${String(-viewport.layoutY)}px)`;
		rect.style.transform = `translate(${String((viewport.x - viewport.layoutX) * scale)}px, ${String((viewport.y - viewport.layoutY) * scale)}px)`;
		rect.style.width = `${String(viewport.width * scale)}px`;
		rect.style.height = `${String(viewport.height * scale)}px`;
		zoom.textContent = `${String(Math.round(viewport.scale * 100))}%`;
	};
	const hold = (): void => {
		if (held === (hovered || dragging)) return;
		held = hovered || dragging;
		ipcRenderer.send(MINIMAP_HOLD_CHANNEL, held);
	};
	const moveTo = (event: PointerEvent): void => {
		if (!viewport) return;
		const box = thumb.getBoundingClientRect();
		const scale = box.width / viewport.layoutWidth;
		const { layoutX, layoutY, layoutWidth, layoutHeight, width, height } = viewport;
		const x = clamp(
			layoutX + (event.clientX - box.left) / scale - width / 2,
			layoutX,
			layoutX + layoutWidth - width,
		);
		const y = clamp(
			layoutY + (event.clientY - box.top) / scale - height / 2,
			layoutY,
			layoutY + layoutHeight - height,
		);
		viewport = { ...viewport, x, y };
		render();
		ipcRenderer.send(MINIMAP_PAN_CHANNEL, { x, y });
	};
	const resetZoom = (): void => ipcRenderer.send(MINIMAP_RESET_CHANNEL);
	const release = (): void => {
		dragging = false;
		hold();
	};

	map.addEventListener('pointerenter', () => {
		hovered = true;
		hold();
	});
	map.addEventListener('pointerleave', () => {
		hovered = false;
		hold();
	});
	thumb.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		dragging = true;
		thumb.setPointerCapture(event.pointerId);
		hold();
		moveTo(event);
	});
	thumb.addEventListener('pointermove', (event) => {
		if (dragging) moveTo(event);
	});
	thumb.addEventListener('pointerup', release);
	thumb.addEventListener('lostpointercapture', release);
	thumb.addEventListener('dblclick', resetZoom);
	reset.addEventListener('click', resetZoom);
	window.addEventListener(
		'wheel',
		(event) => {
			event.preventDefault();
			if (!event.ctrlKey)
				ipcRenderer.send(MINIMAP_WHEEL_CHANNEL, { x: event.deltaX, y: event.deltaY });
		},
		{ passive: false },
	);
	window.addEventListener('resize', render);

	ipcRenderer.on(MINIMAP_TILE_CHANNEL, (_event, tile: MinimapTile) => {
		const image = new Image();
		image.src = tile.url;
		image.draggable = false;
		image.alt = '';
		Object.assign(image.style, {
			left: `${String(tile.rect.x)}px`,
			top: `${String(tile.rect.y)}px`,
			width: `${String(tile.rect.width)}px`,
			height: `${String(tile.rect.height)}px`,
		});
		images.get(tile.id)?.remove();
		images.set(tile.id, image);
		doc.append(image);
	});
	ipcRenderer.on(MINIMAP_STATE_CHANNEL, (_event, state: MinimapState) => {
		const kept = new Set(state.tiles);
		for (const [id, image] of images) {
			if (kept.has(id)) continue;
			image.remove();
			images.delete(id);
		}
		viewport =
			dragging && viewport ? { ...state.viewport, x: viewport.x, y: viewport.y } : state.viewport;
		shown = state.shown;
		render();
	});
}
