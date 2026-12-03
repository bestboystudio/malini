import { describe, expect, it } from 'vitest';
import { remoteChangeLine, syncedLabel } from './plan';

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

describe('remoteChangeLine', () => {
	it('names who changed what', () => {
		expect(remoteChangeLine({ actor: 'Robin', kind: 'closed', title: 'Pick a name' })).toBe(
			'Robin closed Pick a name',
		);
		expect(remoteChangeLine({ actor: null, kind: 'dated', title: 'Season 1 opens' })).toBe(
			'Someone moved Season 1 opens',
		);
	});
});
