import { DEFAULT_BROWSER_PROFILE, type BrowserTabArgs } from '$contract/browser';

import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import { saveBrowserTabs } from '../../infrastructure/services/browser-pages.storage';
import { loadBrowserTabsCommand } from './load-browser-tabs.command';

export { addBrowserTabCommand };

function addBrowserTabCommand({ workstreamId, tabId }: BrowserTabArgs, openerTabId?: string): void {
	loadBrowserTabsCommand(workstreamId);
	const tabs = browserTabsAggregate.tabsOf(workstreamId);
	if (tabs.some((tab) => tab.tabId === tabId)) return;
	const opener = tabs.find((tab) => tab.tabId === openerTabId);
	const tab = opener
		? { tabId, profile: opener.profile, panel: tabId, opener: opener.panel }
		: { tabId, profile: DEFAULT_BROWSER_PROFILE, panel: tabId };
	const next = [...tabs, tab];
	browserTabsAggregate.set(workstreamId, next);
	saveBrowserTabs(workstreamId, next);
}
