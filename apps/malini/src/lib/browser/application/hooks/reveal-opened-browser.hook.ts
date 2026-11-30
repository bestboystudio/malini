import { inspectorPanelCommands } from '$shared/extensions/panel-requests.store.svelte';

import { browserTabPanelId } from '../../domain/browser-tab';
import { browserTabsAggregate } from '../../infrastructure/aggregates/browser-tabs.aggregate.svelte';
import { browserService } from '../../infrastructure/services/browser.service';
import { addBrowserTabCommand } from '../commands/add-browser-tab.command';

export { revealOpenedBrowserHook };

function revealOpenedBrowserHook(): () => void {
	return browserService.onTabOpened(({ openerTabId, background, ...tab }) => {
		addBrowserTabCommand(tab, openerTabId ?? undefined);
		if (background) return;
		const panel = browserTabsAggregate.find(tab)?.panel ?? tab.tabId;
		inspectorPanelCommands.reveal(tab.workstreamId, browserTabPanelId(panel));
	});
}
