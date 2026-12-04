import { describe, expect, it } from 'vitest';
import { peopleLine, syncedLabel, syncedLine } from './scratchpad-sharing';

describe('syncedLabel', () => {
	const at = '2026-11-22T10:00:00.000Z';
	const after = (seconds: number): number => Date.parse(at) + seconds * 1000;

	it('counts up from the last sync', () => {
		expect(syncedLabel(at, after(1))).toBe('Shared just now');
		expect(syncedLabel(at, after(3))).toBe('Shared 3 s ago');
		expect(syncedLabel(at, after(125))).toBe('Shared 2 min ago');
		expect(syncedLabel(at, after(7200))).toBe('Shared 2 h ago');
		expect(syncedLabel(at, after(3 * 86_400))).toBe('Shared 3 d ago');
	});

	it('says when it never synced', () => {
		expect(syncedLabel(null, after(0))).toBe('Not shared yet');
	});
});

describe('syncedLine', () => {
	it('names who edited the scratchpad, and stays quiet for your own edits', () => {
		expect(syncedLine({ repositoryFullName: 'acme/rocket', people: ['robin', 'kit'] })).toBe(
			'robin and kit edited the scratchpad of acme/rocket',
		);
		expect(syncedLine({ repositoryFullName: 'acme/rocket', people: [] })).toBeNull();
		expect(peopleLine([])).toBe('Someone');
	});
});
