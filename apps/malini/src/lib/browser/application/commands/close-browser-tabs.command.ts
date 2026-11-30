import { browserColumns } from '../../domain/browser-split';
import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import { closeBrowserTabCommand } from './close-browser-tab.command';

export { closeBrowserTabsCommand };

function closeBrowserTabsCommand(workstreamId: string, panel: string): void {
	for (const { tabId } of browserColumns(browserTabsAggregate.tabsOf(workstreamId), panel)) {
		closeBrowserTabCommand({ workstreamId, tabId });
	}
}
