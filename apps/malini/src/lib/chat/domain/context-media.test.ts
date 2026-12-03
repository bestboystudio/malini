import { describe, expect, it } from 'vitest';
import type { ContextMedia } from '$contract/workstream-images';
import {
	contextMediaTabs,
	readMediaPanelPlaces,
	type MediaPanelPlace,
	touchesContextMedia,
	withMediaPanelPlace,
} from './context-media';

function item(path: string, category: ContextMedia['category']): ContextMedia {
	return { path, size: 1, modifiedAt: '2026-01-01T00:00:00.000Z', category };
}

describe('touchesContextMedia', () => {
	it('reads again when a change lands in .context, or when the watcher lost count', () => {
		expect(touchesContextMedia(['.context/shot.png'])).toBe(true);
		expect(touchesContextMedia(['src/app.ts', '.context'])).toBe(true);
		expect(touchesContextMedia(null)).toBe(true);
	});

	it('stays put for changes anywhere else', () => {
		expect(touchesContextMedia([])).toBe(false);
		expect(touchesContextMedia(['src/app.ts', '.contextual/shot.png', 'docs/.context/a.png'])).toBe(
			false,
		);
	});
});

describe('contextMediaTabs', () => {
	it('counts every file under All, then each category that has files, in a fixed order', () => {
		expect(
			contextMediaTabs([
				item('.context/notes.md', 'documents'),
				item('.context/a.png', 'images'),
				item('.context/voice.mp3', 'audio'),
				item('.context/b.png', 'images'),
			]),
		).toEqual([
			{ category: 'all', count: 4 },
			{ category: 'images', count: 2 },
			{ category: 'audio', count: 1 },
			{ category: 'documents', count: 1 },
		]);
	});
});

describe('readMediaPanelPlaces', () => {
	it('keeps each workstream place it can read and drops the rest', () => {
		const setting = JSON.stringify([
			['ws-a', { category: 'images', scrollTop: 3400 }],
			['ws-b', { category: 'sketches', scrollTop: 10 }],
			['ws-c', { category: 'all', scrollTop: -1 }],
			[42, { category: 'all', scrollTop: 0 }],
			'ws-d',
		]);
		expect([...readMediaPanelPlaces(setting)]).toEqual([
			['ws-a', { category: 'images', scrollTop: 3400 }],
		]);
		expect(readMediaPanelPlaces('{not json').size).toBe(0);
		expect(readMediaPanelPlaces(undefined).size).toBe(0);
	});
});

describe('withMediaPanelPlace', () => {
	it('moves the place it keeps to the newest and drops the oldest past 200', () => {
		const places = new Map<string, MediaPanelPlace>();
		for (let at = 0; at < 200; at += 1) {
			places.set(`ws-${String(at)}`, { category: 'all', scrollTop: at });
		}
		const next = withMediaPanelPlace(places, 'ws-new', { category: 'videos', scrollTop: 7 });
		expect(next.size).toBe(200);
		expect(next.has('ws-0')).toBe(false);
		expect([...next.keys()].at(-1)).toBe('ws-new');
		const again = withMediaPanelPlace(next, 'ws-1', { category: 'all', scrollTop: 0 });
		expect([...again.keys()].at(-1)).toBe('ws-1');
	});
});
