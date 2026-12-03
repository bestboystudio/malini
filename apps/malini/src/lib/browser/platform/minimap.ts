import { join } from 'node:path';
import {
	WebContentsView,
	type BrowserWindow,
	type NativeImage,
	type Session,
	type WebContents,
} from 'electron';
import {
	MINIMAP_HOLD_CHANNEL,
	MINIMAP_PAGE_ARGUMENT,
	MINIMAP_PAN_CHANNEL,
	MINIMAP_RESET_CHANNEL,
	MINIMAP_STATE_CHANNEL,
	MINIMAP_TILE_CHANNEL,
	MINIMAP_WHEEL_CHANNEL,
	PAGE_VIEWPORT_CHANNEL,
	minimapPoint,
	type MinimapRect,
	type MinimapState,
	type MinimapTile,
	type PageViewport,
} from '$contract/minimap';
import type { Rectangle } from './page';

const MINIMAP_PRELOAD = join(__dirname, '../preload/minimap.js');
const MINIMAP_PAGE = 'data:text/html,<!doctype html><title>Page map</title>';
// eslint-disable-next-line @malini/desktop/no-literal-product-colors
const CLEAR = '#00000000';
const MAP_WIDTH = 124;
const FOOTER_HEIGHT = 26;
const INSET = 10;
const RADIUS = 10;
const IDLE_MS = 1_500;
const FADE_MS = 180;
const STILL_MS = 250;
const MAX_TILES = 24;
const TILE_DENSITY = 2;

type Tile = Readonly<{ id: number; rect: MinimapRect; image: NativeImage }>;

export interface Minimap {
	placed(window: BrowserWindow, front: boolean): void;
	moved(bounds: Rectangle): void;
	shown(visible: boolean): void;
	removed(window: BrowserWindow): void;
	close(): void;
}

export function prepareMinimap(partition: Session): void {
	partition.registerPreloadScript({ type: 'frame', filePath: MINIMAP_PRELOAD });
}

export function minimapBounds(page: Rectangle, viewport: PageViewport): Rectangle {
	const height =
		Math.round((MAP_WIDTH * viewport.layoutHeight) / viewport.layoutWidth) + FOOTER_HEIGHT;
	return {
		x: page.x + page.width - MAP_WIDTH - INSET,
		y: page.y + INSET,
		width: MAP_WIDTH,
		height,
	};
}

export function tileWidth(rect: MinimapRect, viewport: PageViewport): number {
	return Math.max(1, Math.round((rect.width * MAP_WIDTH * TILE_DENSITY) / viewport.layoutWidth));
}

export function pageViewport(value: unknown): PageViewport | null {
	if (typeof value !== 'object' || value === null) return null;
	const read = (key: keyof PageViewport): number => {
		const field: unknown = Reflect.get(value, key);
		return typeof field === 'number' ? field : Number.NaN;
	};
	const viewport: PageViewport = {
		scale: read('scale'),
		x: read('x'),
		y: read('y'),
		width: read('width'),
		height: read('height'),
		layoutX: read('layoutX'),
		layoutY: read('layoutY'),
		layoutWidth: read('layoutWidth'),
		layoutHeight: read('layoutHeight'),
	};
	const finite = Object.values(viewport).every(Number.isFinite);
	return finite && viewport.scale > 0 && viewport.layoutWidth > 0 && viewport.layoutHeight > 0
		? viewport
		: null;
}

export function followMinimap(page: WebContents, resetZoom: () => Promise<void>): Minimap {
	let viewport: PageViewport | null = null;
	let tiles: Tile[] = [];
	let nextTile = 1;
	let version = 0;
	let host: BrowserWindow | null = null;
	let front = false;
	let visible = true;
	let bounds: Rectangle | null = null;
	// ponytail: one map view and renderer per zoomed tab; share one per window if processes pile up
	let overlay: WebContentsView | null = null;
	let overlayContents: WebContents | null = null;
	let ready = false;
	let shown = false;
	let held = false;
	let idle: NodeJS.Timeout | undefined;
	let fade: NodeJS.Timeout | undefined;
	let still: NodeJS.Timeout | undefined;

	const onScreen = (): boolean =>
		front && visible && host !== null && !host.isDestroyed() && !page.isDestroyed();
	const send = (channel: string, payload: MinimapState | MinimapTile): void => {
		if (overlayContents && ready && !overlayContents.isDestroyed()) {
			overlayContents.send(channel, payload);
		}
	};
	const sendTile = ({ id, rect, image }: Tile): void =>
		send(MINIMAP_TILE_CHANNEL, { id, rect, url: image.toDataURL() });
	const sendState = (): void => {
		if (viewport)
			send(MINIMAP_STATE_CHANNEL, { viewport, tiles: tiles.map(({ id }) => id), shown });
	};
	const place = (): void => {
		if (overlay && bounds && viewport) overlay.setBounds(minimapBounds(bounds, viewport));
	};
	const arm = (): void => {
		clearTimeout(idle);
		if (shown && !held) idle = setTimeout(fadeOut, IDLE_MS);
	};
	const fadeOut = (): void => {
		clearTimeout(idle);
		if (!shown) return;
		shown = false;
		sendState();
		clearTimeout(fade);
		fade = setTimeout(() => {
			if (!shown) overlay?.setVisible(false);
		}, FADE_MS);
	};
	const conceal = (): void => {
		clearTimeout(idle);
		clearTimeout(fade);
		shown = false;
		held = false;
		sendState();
		overlay?.setVisible(false);
	};
	const forward = (channel: string, value: unknown): void => {
		const point = minimapPoint(value);
		if (point && !page.isDestroyed()) page.send(channel, point);
	};
	const create = (window: BrowserWindow): WebContentsView => {
		const view = new WebContentsView({
			webPreferences: {
				preload: MINIMAP_PRELOAD,
				additionalArguments: [MINIMAP_PAGE_ARGUMENT],
				sandbox: true,
				contextIsolation: true,
				nodeIntegration: false,
			},
		});
		view.setBackgroundColor(CLEAR);
		view.setBorderRadius(RADIUS);
		view.setVisible(false);
		const contents = view.webContents;
		overlayContents = contents;
		contents.on('will-navigate', (event) => event.preventDefault());
		contents.setWindowOpenHandler(() => ({ action: 'deny' }));
		contents.on('focus', () => {
			if (!page.isDestroyed()) page.focus();
		});
		contents.on('did-finish-load', () => {
			ready = true;
			for (const tile of tiles) sendTile(tile);
			sendState();
		});
		contents.ipc.on(MINIMAP_HOLD_CHANNEL, (_event, value: unknown) => {
			held = value === true;
			arm();
		});
		contents.ipc.on(MINIMAP_PAN_CHANNEL, (_event, value: unknown) =>
			forward(MINIMAP_PAN_CHANNEL, value),
		);
		contents.ipc.on(MINIMAP_WHEEL_CHANNEL, (_event, value: unknown) =>
			forward(MINIMAP_WHEEL_CHANNEL, value),
		);
		contents.ipc.on(MINIMAP_RESET_CHANNEL, () => void resetZoom().catch(() => undefined));
		window.contentView.addChildView(view);
		void contents.loadURL(MINIMAP_PAGE).catch(() => undefined);
		return view;
	};
	const show = (): void => {
		if (!host || !onScreen() || !viewport || viewport.scale <= 1) return;
		overlay ??= create(host);
		place();
		clearTimeout(fade);
		overlay.setVisible(true);
		shown = true;
		sendState();
		arm();
	};
	const capture = async (): Promise<void> => {
		const seen = viewport;
		const at = version;
		if (!seen || !onScreen()) return;
		const zoom = page.getZoomFactor();
		const image = await page
			.capturePage({
				x: 0,
				y: 0,
				width: Math.round(seen.layoutWidth * zoom),
				height: Math.round(seen.layoutHeight * zoom),
			})
			.catch(() => null);
		if (!image || image.isEmpty() || at !== version || page.isDestroyed()) return;
		const rect = { x: seen.x, y: seen.y, width: seen.width, height: seen.height };
		const tile = {
			id: nextTile,
			rect,
			image: image.resize({ width: tileWidth(rect, seen), quality: 'good' }),
		};
		nextTile += 1;
		// ponytail: keeps the newest zoomed captures only; merge them into one picture if a long pan loses detail
		tiles = seen.scale > 1 ? [...tiles, tile].slice(-MAX_TILES) : [tile];
		sendTile(tile);
		sendState();
	};
	const captureWhenStill = (): void => {
		clearTimeout(still);
		still = setTimeout(() => void capture(), STILL_MS);
	};
	const forget = (): void => {
		tiles = [];
		version += 1;
		sendState();
	};

	page.ipc.on(PAGE_VIEWPORT_CHANNEL, (event, value: unknown) => {
		if (event.senderFrame?.parent !== null) return;
		const next = pageViewport(value);
		if (!next) return;
		version += 1;
		const wasZoomed = viewport !== null && viewport.scale > 1;
		viewport = next;
		captureWhenStill();
		if (next.scale > 1) show();
		else if (wasZoomed) fadeOut();
		sendState();
	});
	page.on('did-navigate', () => {
		conceal();
		forget();
		viewport = null;
	});

	const close = (): void => {
		clearTimeout(idle);
		clearTimeout(fade);
		clearTimeout(still);
		if (overlayContents && !overlayContents.isDestroyed()) overlayContents.close();
		overlay = null;
		overlayContents = null;
	};
	page.once('destroyed', close);

	return {
		placed: (window, isFront) => {
			host = window;
			front = isFront;
			if (overlay) window.contentView.addChildView(overlay);
			if (isFront) captureWhenStill();
			else conceal();
		},
		moved: (next) => {
			if (bounds && next.width !== bounds.width) forget();
			bounds = next;
			place();
		},
		shown: (isVisible) => {
			visible = isVisible;
			if (isVisible) captureWhenStill();
			else conceal();
		},
		removed: (window) => {
			front = false;
			conceal();
			if (overlay) window.contentView.removeChildView(overlay);
		},
		close,
	};
}
