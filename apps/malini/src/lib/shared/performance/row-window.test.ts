import { describe, expect, it } from 'vitest';
import { rowWindow } from './row-window';

describe('rowWindow', () => {
	it('renders the rows in view and a few around them, never the whole list', () => {
		expect(rowWindow(558, 0, 96, 24)).toEqual({ start: 0, end: 12 });
		expect(rowWindow(558, 2400, 480, 24)).toEqual({ start: 92, end: 128 });
		expect(rowWindow(558, 13392, 480, 24)).toEqual({ start: 550, end: 558 });
		expect(rowWindow(500, 6400, 900, 64)).toEqual({ start: 92, end: 123 });
	});

	it('keeps a short list whole and survives a scroll past a list that shrank', () => {
		expect(rowWindow(8, 0, 96, 24)).toEqual({ start: 0, end: 8 });
		expect(rowWindow(3, 2400, 480, 24)).toEqual({ start: 3, end: 3 });
		expect(rowWindow(0, 0, 0, 24)).toEqual({ start: 0, end: 0 });
	});
});
