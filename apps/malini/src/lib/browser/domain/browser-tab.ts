import type { BrowserState, BrowserTabArgs } from '$contract/browser';
import { browserAddressLabel } from './browser-address';

export const BROWSER_TAB_PANEL_PREFIX = 'malini.browser.tab:';

export type BrowserTab = Readonly<{
	tabId: string;
	profile: string;
	panel: string;
	opener?: string;
}>;

export function browserTabKey(tab: BrowserTabArgs): string {
	return `${tab.workstreamId}/${tab.tabId}`;
}

export function browserTabPanelId(panel: string): string {
	return `${BROWSER_TAB_PANEL_PREFIX}${panel}`;
}

export function browserPanelOf(panelId: string): string | null {
	return panelId.startsWith(BROWSER_TAB_PANEL_PREFIX)
		? panelId.slice(BROWSER_TAB_PANEL_PREFIX.length)
		: null;
}

export function browserTabLabel(state: BrowserState | null): string {
	const title = state?.title.trim() ?? '';
	if (title && title !== state?.url) return title;
	return state?.url ? browserAddressLabel(state.url) : 'New tab';
}
