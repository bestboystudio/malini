import { describe, expect, it } from 'vitest';
import {
	readBrowserTabs,
	readLastBrowserPage,
	rememberBrowserPage,
	saveBrowserTabs,
} from './browser-pages.storage';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: (key) => void items.delete(key),
	};
}

describe('browser pages storage', () => {
	it('remembers web pages and worktree files, and nothing else', () => {
		const storage = memoryStorage();
		const tab = { workstreamId: 'ws-1', tabId: 'tab-1' };
		for (const url of ['http://localhost:5173/', 'malini-worktree://ws-1/docs/report.html']) {
			rememberBrowserPage(tab, url, storage);
			expect(readLastBrowserPage(tab, storage)).toBe(url);
		}
		rememberBrowserPage(tab, 'about:blank', storage);
		expect(readLastBrowserPage(tab, storage)).toBe('malini-worktree://ws-1/docs/report.html');
	});

	it('keeps each tab with its profile and panel, reads older tabs as their own panel, and drops broken ones', () => {
		const storage = memoryStorage();
		storage.setItem(
			'malini.browser.tabs:v1:ws-1',
			JSON.stringify(['old', { tabId: 'cats', profile: 'reddit-cats' }, { tabId: 'x' }, 7]),
		);
		expect(readBrowserTabs('ws-1', storage)).toEqual([
			{ tabId: 'old', profile: 'default', panel: 'old' },
			{ tabId: 'cats', profile: 'reddit-cats', panel: 'cats' },
		]);

		const tabs = [
			{ tabId: 'old', profile: 'default', panel: 'old' },
			{ tabId: 'beside', profile: 'column-1', panel: 'old' },
		];
		saveBrowserTabs('ws-1', tabs, storage);
		expect(readBrowserTabs('ws-1', storage)).toEqual(tabs);
		saveBrowserTabs('ws-1', [], storage);
		expect(readBrowserTabs('ws-1', storage)).toEqual([]);
	});
});
