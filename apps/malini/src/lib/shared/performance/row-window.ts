export type RowWindow = Readonly<{ start: number; end: number }>;

const OVERSCAN_ROWS = 8;

export function rowWindow(
	count: number,
	scrollTop: number,
	viewportHeight: number,
	rowPx: number,
): RowWindow {
	const first = Math.floor(scrollTop / rowPx) - OVERSCAN_ROWS;
	const last = Math.ceil((scrollTop + viewportHeight) / rowPx) + OVERSCAN_ROWS;
	const end = Math.min(count, Math.max(0, last));
	return { start: Math.min(end, Math.max(0, first)), end };
}
