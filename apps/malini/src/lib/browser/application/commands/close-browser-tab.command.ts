import type { BrowserTabArgs } from '$contract/browser';

import { isColumnProfile } from '../../domain/browser-split';
import { browserTabKey } from '../../domain/browser-tab';
import { browserStatesAggregate } from '../../infrastructure/aggregates/browser-states.aggregate.svelte';
import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import {
	forgetBrowserPage,
	saveBrowserTabs,
} from '../../infrastructure/services/browser-pages.storage';
import { browserService } from '../../infrastructure/services/browser.service';
import { browserViewStore } from '../../infrastructure/stores/browser-view.store.svelte';
import { loadBrowserTabsCommand } from './load-browser-tabs.command';

export { closeBrowserTabCommand };

function closeBrowserTabCommand(tab: BrowserTabArgs): void {
	loadBrowserTabsCommand(tab.workstreamId);
	const tabs = browserTabsAggregate.tabsOf(tab.workstreamId);
	const closed = tabs.find(({ tabId }) => tabId === tab.tabId);
	const remaining = tabs.filter(({ tabId }) => tabId !== tab.tabId);
	browserTabsAggregate.set(tab.workstreamId, remaining);
	saveBrowserTabs(tab.workstreamId, remaining);
	const profile = closed?.profile ?? '';
	const forgetsProfile =
		isColumnProfile(profile) && !remaining.some((other) => other.profile === profile);
	void (async () => {
		await browserService.close(tab).catch(() => undefined);
		forgetBrowserPage(tab);
		browserStatesAggregate.forget(tab);
		browserViewStore.forget(browserTabKey(tab));
		if (forgetsProfile) await browserService.forgetProfile(profile).catch(() => undefined);
	})();
}
