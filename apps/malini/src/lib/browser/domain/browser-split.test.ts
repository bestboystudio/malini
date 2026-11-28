import { describe, expect, it } from 'vitest';
import { browserColumns, browserPanels, splitBrowserTabs } from './browser-split';

const tab = (tabId: string, profile = 'default', panel = tabId) => ({ tabId, profile, panel });

describe('splitBrowserTabs', () => {
	it('puts a dragged tab after the last column of the panel it lands on, in the lowest free column profile', () => {
		const tabs = [tab('a'), tab('b', 'column-1', 'a'), tab('c'), tab('d')];

		const split = splitBrowserTabs(tabs, 'd', 'a');

		expect(split).toEqual([
			tab('a'),
			tab('b', 'column-1', 'a'),
			tab('d', 'column-2', 'a'),
			tab('c'),
		]);
		expect(browserPanels(split)).toEqual(['a', 'c']);
		expect(browserColumns(split, 'a').map(({ tabId }) => tabId)).toEqual(['a', 'b', 'd']);
	});

	it('moves every column of a dragged split, and a column keeps the profile it has', () => {
		const tabs = [tab('a'), tab('c'), tab('d', 'column-1', 'c')];

		expect(splitBrowserTabs(tabs, 'c', 'a')).toEqual([
			tab('a'),
			tab('c', 'column-2', 'a'),
			tab('d', 'column-1', 'a'),
		]);
	});

	it('changes nothing for a drop on the same panel or on a panel that is gone', () => {
		const tabs = [tab('a'), tab('b')];

		expect(splitBrowserTabs(tabs, 'a', 'a')).toBe(tabs);
		expect(splitBrowserTabs(tabs, 'a', 'gone')).toBe(tabs);
		expect(splitBrowserTabs(tabs, 'gone', 'a')).toBe(tabs);
	});
});
