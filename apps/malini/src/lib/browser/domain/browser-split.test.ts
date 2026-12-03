import { describe, expect, it } from 'vitest';
import { browserColumns, browserPanels, isColumnProfile, splitBrowserTabs } from './browser-split';

const tab = (tabId: string, profile = 'default', panel = tabId) => ({ tabId, profile, panel });

function freshProfiles(...names: string[]): () => string {
	return () => {
		const name = names.shift();
		if (!name) throw new Error('no fresh profile left');
		return name;
	};
}

describe('splitBrowserTabs', () => {
	it('puts a dragged tab after the last column of the panel it lands on, in a fresh profile', () => {
		const tabs = [tab('a'), tab('b', 'column-1', 'a'), tab('c'), tab('d')];

		const split = splitBrowserTabs(tabs, 'd', 'a', freshProfiles('column-fresh'));

		expect(split).toEqual([
			tab('a'),
			tab('b', 'column-1', 'a'),
			tab('d', 'column-fresh', 'a'),
			tab('c'),
		]);
		expect(browserPanels(split)).toEqual(['a', 'c']);
		expect(browserColumns(split, 'a').map(({ tabId }) => tabId)).toEqual(['a', 'b', 'd']);
	});

	it('moves every column of a dragged split, and a column keeps the profile it has', () => {
		const tabs = [tab('a'), tab('c'), tab('d', 'column-1', 'c')];

		expect(splitBrowserTabs(tabs, 'c', 'a', freshProfiles('column-fresh'))).toEqual([
			tab('a'),
			tab('c', 'column-fresh', 'a'),
			tab('d', 'column-1', 'a'),
		]);
	});

	it('changes nothing for a drop on the same panel or on a panel that is gone', () => {
		const tabs = [tab('a'), tab('b')];
		const never = freshProfiles();

		expect(splitBrowserTabs(tabs, 'a', 'a', never)).toBe(tabs);
		expect(splitBrowserTabs(tabs, 'a', 'gone', never)).toBe(tabs);
		expect(splitBrowserTabs(tabs, 'gone', 'a', never)).toBe(tabs);
	});
});

describe('isColumnProfile', () => {
	it('knows a profile a split made, never the default or a column from before', () => {
		expect(isColumnProfile('column-0123456789abcdef01234567')).toBe(true);
		expect(isColumnProfile('default')).toBe(false);
		expect(isColumnProfile('column-1')).toBe(false);
		expect(isColumnProfile('column-0123456789abcdef0123456')).toBe(false);
	});
});
