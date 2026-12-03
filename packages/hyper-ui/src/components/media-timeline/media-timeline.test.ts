import { describe, expect, it } from 'vitest';
import { segmentAt, segmentFill, timeAt, timelineSegments } from './media-timeline';

describe('media timeline geometry', () => {
	const segments = timelineSegments([0, 4, 4, 12, 30], 20);

	it('cuts one segment per chapter inside the length, once each', () => {
		expect(segments).toEqual([
			{ start: 0, end: 4, index: 0 },
			{ start: 4, end: 12, index: 1 },
			{ start: 12, end: 20, index: 2 },
		]);
		expect(timelineSegments([], 0)).toEqual([{ start: 0, end: 0, index: 0 }]);
	});

	it('finds the segment and its fill for a moment', () => {
		expect(segmentAt(segments, 3.9)).toBe(0);
		expect(segmentAt(segments, 4)).toBe(1);
		expect(segmentAt(segments, 20)).toBe(2);
		expect(segmentFill({ start: 4, end: 12, index: 1 }, 8)).toBe(0.5);
		expect(segmentFill({ start: 4, end: 12, index: 1 }, 2)).toBe(0);
	});

	it('maps a point on a 206px rail with two 3px gaps back to its moment', () => {
		expect(timeAt(segments, 0, 206, 20)).toBe(0);
		expect(timeAt(segments, 40, 206, 20)).toBe(4);
		expect(timeAt(segments, 41.4, 206, 20)).toBe(4);
		expect(timeAt(segments, 83, 206, 20)).toBeCloseTo(8);
		expect(timeAt(segments, 206, 206, 20)).toBe(20);
		expect(timeAt(segments, 500, 206, 20)).toBe(20);
		expect(timeAt(segments, -10, 206, 20)).toBe(0);
	});
});
