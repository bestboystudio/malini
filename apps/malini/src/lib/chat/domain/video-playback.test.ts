import { describe, expect, it } from 'vitest';
import { chapterAt, parseVideoPositions, rememberPosition, resumePoint } from './video-playback';

describe('chapterAt', () => {
	const chapters = [
		{ start: 2, title: 'Sign in' },
		{ start: 9, title: 'Pay' },
	];

	it('names the chapter that holds a moment, and none before the first', () => {
		expect(chapterAt(chapters, 0)).toBeNull();
		expect(chapterAt(chapters, 2)?.title).toBe('Sign in');
		expect(chapterAt(chapters, 8.99)?.title).toBe('Sign in');
		expect(chapterAt(chapters, 40)?.title).toBe('Pay');
	});
});

describe('resumePoint', () => {
	it('resumes a long recording from where it was left', () => {
		expect(resumePoint(42.5, 120)).toBe(42.5);
	});

	it('starts over a short clip, the first second, the last seconds and an unknown length', () => {
		expect(resumePoint(10, 29)).toBeNull();
		expect(resumePoint(0.5, 120)).toBeNull();
		expect(resumePoint(116, 120)).toBeNull();
		expect(resumePoint(42, Number.NaN)).toBeNull();
		expect(resumePoint(undefined, 120)).toBeNull();
	});
});

describe('rememberPosition', () => {
	it('keeps the newest place last, forgets a finished one and holds 200 places', () => {
		const one = rememberPosition({}, 'a', 42.04, 120);
		expect(one).toEqual({ a: 42 });
		expect(rememberPosition(one, 'a', 118, 120)).toEqual({});

		let many = {};
		for (let at = 0; at < 205; at++) many = rememberPosition(many, `clip-${at}`, 40, 120);
		const kept = Object.keys(many);
		expect(kept).toHaveLength(200);
		expect(kept[0]).toBe('clip-5');
		expect(kept.at(-1)).toBe('clip-204');
	});
});

describe('parseVideoPositions', () => {
	it('reads saved places and drops anything it cannot trust', () => {
		expect(parseVideoPositions('{"a":42,"b":"x","c":-1}')).toEqual({ a: 42 });
		expect(parseVideoPositions('not json')).toEqual({});
		expect(parseVideoPositions('[1]')).toEqual({});
		expect(parseVideoPositions(null)).toEqual({});
	});
});
