import { describe, expect, it } from 'vitest';
import { minimapBounds, pageViewport, tileWidth } from './minimap';

const VIEWPORT = {
	scale: 2,
	x: 100,
	y: 300,
	width: 240,
	height: 320,
	layoutX: 0,
	layoutY: 200,
	layoutWidth: 480,
	layoutHeight: 640,
};

describe('minimapBounds', () => {
	it('sits 10 px inside the page top right corner, with the page shape above a 26 px footer', () => {
		expect(minimapBounds({ x: 600, y: 80, width: 480, height: 640 }, VIEWPORT)).toEqual({
			x: 946,
			y: 90,
			width: 124,
			height: 191,
		});
	});
});

describe('tileWidth', () => {
	it('draws a capture at twice the map scale', () => {
		expect(tileWidth({ x: 0, y: 200, width: 480, height: 640 }, VIEWPORT)).toBe(248);
		expect(tileWidth({ x: 100, y: 300, width: 240, height: 320 }, VIEWPORT)).toBe(124);
	});
});

describe('pageViewport', () => {
	it('reads a viewport the page reports', () => {
		expect(pageViewport({ ...VIEWPORT })).toEqual(VIEWPORT);
	});

	it.each<[string, unknown]>([
		['nothing', null],
		['a number', 2],
		['a missing field', { ...VIEWPORT, layoutHeight: undefined }],
		['a field that is not a number', { ...VIEWPORT, x: '100' }],
		['an infinite field', { ...VIEWPORT, y: Number.POSITIVE_INFINITY }],
		['an empty layout', { ...VIEWPORT, layoutWidth: 0 }],
		['no scale', { ...VIEWPORT, scale: 0 }],
	])('refuses %s', (_name, value) => {
		expect(pageViewport(value)).toBeNull();
	});
});
