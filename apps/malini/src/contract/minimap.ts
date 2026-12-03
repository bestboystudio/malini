export const MINIMAP_PAGE_ARGUMENT = '--malini-page-map';

export const PAGE_VIEWPORT_CHANNEL = 'malini:page-viewport';

export type PageViewport = Readonly<{
	scale: number;
	x: number;
	y: number;
	width: number;
	height: number;
	layoutX: number;
	layoutY: number;
	layoutWidth: number;
	layoutHeight: number;
}>;

export const MINIMAP_STATE_CHANNEL = 'malini:minimap-state';

export const MINIMAP_TILE_CHANNEL = 'malini:minimap-tile';

export const MINIMAP_PAN_CHANNEL = 'malini:minimap-pan';

export const MINIMAP_WHEEL_CHANNEL = 'malini:minimap-wheel';

export const MINIMAP_RESET_CHANNEL = 'malini:minimap-reset';

export const MINIMAP_HOLD_CHANNEL = 'malini:minimap-hold';

export type MinimapPoint = Readonly<{ x: number; y: number }>;

export type MinimapRect = MinimapPoint & Readonly<{ width: number; height: number }>;

export type MinimapTile = Readonly<{ id: number; url: string; rect: MinimapRect }>;

export function minimapPoint(value: unknown): MinimapPoint | null {
	if (typeof value !== 'object' || value === null) return null;
	const x: unknown = Reflect.get(value, 'x');
	const y: unknown = Reflect.get(value, 'y');
	return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
		? { x, y }
		: null;
}

export type MinimapState = Readonly<{
	viewport: PageViewport;
	tiles: readonly number[];
	shown: boolean;
}>;
