import { splitBrowserTabs } from '../../domain/browser-split';
import { browserTabKey } from '../../domain/browser-tab';
import { browserStatesAggregate } from '../../infrastructure/aggregates/browser-states.aggregate.svelte';
import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import { saveBrowserTabs } from '../../infrastructure/services/browser-pages.storage';
import { navigateBrowserCommand } from './navigate-browser.command';

export { splitBrowserPanelCommand };

function splitBrowserPanelCommand(workstreamId: string, from: string, into: string): void {
	const tabs = browserTabsAggregate.tabsOf(workstreamId);
	const next = splitBrowserTabs(tabs, from, into, columnProfile);
	if (next === tabs) return;
	browserTabsAggregate.set(workstreamId, next);
	saveBrowserTabs(workstreamId, next);
	for (const { tabId, profile } of next) {
		if (tabs.some((before) => before.tabId === tabId && before.profile === profile)) continue;
		const tab = { workstreamId, tabId };
		const url = browserStatesAggregate.byTab[browserTabKey(tab)]?.url ?? '';
		if (url) navigateBrowserCommand(tab, url);
	}
}

function columnProfile(): string {
	return `column-${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`;
}
