import { DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import type { BrowserTab } from './browser-tab';

const COLUMN_PROFILE = /^column-[0-9a-f]{24}$/u;

export function browserPanels(tabs: readonly BrowserTab[]): readonly string[] {
	return [...new Set(tabs.map(({ panel }) => panel))];
}

export function browserColumns(tabs: readonly BrowserTab[], panel: string): readonly BrowserTab[] {
	return tabs.filter((tab) => tab.panel === panel);
}

export function isColumnProfile(profile: string): boolean {
	return COLUMN_PROFILE.test(profile);
}

export function canSplitBrowserTabs(
	tabs: readonly BrowserTab[],
	from: string,
	into: string,
): boolean {
	return (
		from !== into && browserColumns(tabs, from).length > 0 && browserColumns(tabs, into).length > 0
	);
}

export function splitBrowserTabs(
	tabs: readonly BrowserTab[],
	from: string,
	into: string,
	freshProfile: () => string,
): readonly BrowserTab[] {
	if (!canSplitBrowserTabs(tabs, from, into)) return tabs;
	const joined = browserColumns(tabs, from).map((tab) => ({
		...tab,
		panel: into,
		profile: tab.profile === DEFAULT_BROWSER_PROFILE ? freshProfile() : tab.profile,
	}));
	const rest = tabs.filter(({ panel }) => panel !== from);
	const end = rest.reduce((last, { panel }, index) => (panel === into ? index + 1 : last), 0);
	return [...rest.slice(0, end), ...joined, ...rest.slice(end)];
}
