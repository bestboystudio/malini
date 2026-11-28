import { DEFAULT_BROWSER_PROFILE, type BrowserTabArgs } from '$contract/browser';

import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import { saveBrowserTabs } from '../../infrastructure/services/browser-pages.storage';
import { loadBrowserTabsCommand } from './load-browser-tabs.command';

export { addBrowserTabCommand };

function addBrowserTabCommand({ workstreamId, tabId }: BrowserTabArgs): void {
	loadBrowserTabsCommand(workstreamId);
	const tabs = browserTabsAggregate.tabsOf(workstreamId);
	if (tabs.some((tab) => tab.tabId === tabId)) return;
	const next = [...tabs, { tabId, profile: DEFAULT_BROWSER_PROFILE, panel: tabId }];
	browserTabsAggregate.set(workstreamId, next);
	saveBrowserTabs(workstreamId, next);
}
