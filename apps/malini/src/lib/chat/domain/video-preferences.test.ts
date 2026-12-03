import { describe, expect, it } from 'vitest';
import {
	DEFAULT_VIDEO_PREFERENCES,
	parseVideoPreferences,
	stepVideoSpeed,
} from './video-preferences';

describe('parseVideoPreferences', () => {
	it('reads what the store saved', () => {
		expect(
			parseVideoPreferences('{"muted":false,"volume":0.4,"speed":1.5,"remaining":true}'),
		).toEqual({ muted: false, volume: 0.4, speed: 1.5, remaining: true });
	});

	it('falls back field by field on anything it cannot trust', () => {
		expect(parseVideoPreferences(null)).toEqual(DEFAULT_VIDEO_PREFERENCES);
		expect(parseVideoPreferences('not json')).toEqual(DEFAULT_VIDEO_PREFERENCES);
		expect(parseVideoPreferences('[]')).toEqual(DEFAULT_VIDEO_PREFERENCES);
		expect(parseVideoPreferences('{"muted":"no","volume":3,"speed":3,"remaining":"yes"}')).toEqual(
			DEFAULT_VIDEO_PREFERENCES,
		);
		expect(parseVideoPreferences('{"volume":0}')).toEqual({
			...DEFAULT_VIDEO_PREFERENCES,
			volume: 0,
		});
	});
});

describe('stepVideoSpeed', () => {
	it('steps one speed up or down and stops at either end', () => {
		expect(stepVideoSpeed(1, 1)).toBe(1.25);
		expect(stepVideoSpeed(1, -1)).toBe(0.75);
		expect(stepVideoSpeed(2, 1)).toBe(2);
		expect(stepVideoSpeed(0.25, -1)).toBe(0.25);
	});
});
