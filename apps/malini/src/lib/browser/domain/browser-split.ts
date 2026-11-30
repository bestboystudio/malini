import { DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import type { BrowserTab } from './browser-tab';

export function browserPanels(tabs: readonly BrowserTab[]): readonly string[] {
	return [...new Set(tabs.map(({ panel }) => panel))];
}

export function browserColumns(tabs: readonly BrowserTab[], panel: string): readonly BrowserTab[] {
	return tabs.filter((tab) => tab.panel === panel);
}

export function splitBrowserTabs(
	tabs: readonly BrowserTab[],
	from: string,
	into: string,
): readonly BrowserTab[] {
	const moving = browserColumns(tabs, from);
	if (from === into || moving.length === 0 || browserColumns(tabs, into).length === 0) return tabs;
	const used = new Set(tabs.map(({ profile }) => profile));
	const joined = moving.map((tab) => {
		const profile = tab.profile === DEFAULT_BROWSER_PROFILE ? freeColumnProfile(used) : tab.profile;
		used.add(profile);
		return { ...tab, panel: into, profile };
	});
	const rest = tabs.filter(({ panel }) => panel !== from);
	const end = rest.reduce((last, { panel }, index) => (panel === into ? index + 1 : last), 0);
	return [...rest.slice(0, end), ...joined, ...rest.slice(end)];
}

function freeColumnProfile(used: ReadonlySet<string>): string {
	let column = 1;
	while (used.has(`column-${column}`)) column += 1;
	return `column-${column}`;
}
