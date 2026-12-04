import { describe, expect, it } from 'vitest';
import { readScratchpadSpots, withScratchpadSpot } from './scratchpad';

describe('scratchpad spots', () => {
	it('keeps each spot it can read and drops the rest', () => {
		const setting = JSON.stringify([
			['bestboyhq/grip', 620],
			['bestboyhq/malini', -1],
			[42, 3],
			'x',
		]);
		expect([...readScratchpadSpots(setting)]).toEqual([['bestboyhq/grip', 620]]);
		expect(readScratchpadSpots('{not json').size).toBe(0);
		expect(readScratchpadSpots(undefined).size).toBe(0);
	});

	it('moves a remembered repository to the end and keeps the last 200', () => {
		let spots: ReadonlyMap<string, number> = new Map();
		for (let index = 0; index < 201; index += 1)
			spots = withScratchpadSpot(spots, `repo-${index}`, index);
		expect(spots.size).toBe(200);
		expect(spots.has('repo-0')).toBe(false);
		spots = withScratchpadSpot(spots, 'repo-1', 7);
		expect([...spots].at(-1)).toEqual(['repo-1', 7]);
		expect(spots.size).toBe(200);
	});
});
