import type { BrowserTabArgs } from '$contract/browser';
import { toast } from '$hyper-ui/components/toast';
import { aboutWorkstream } from '$shared/errors/toast-subject';

import { browserFailure } from '../../domain/browser-failure';
import { browserService } from '../../infrastructure/services/browser.service';

export { openBrowserPageExternallyCommand };

function openBrowserPageExternallyCommand(tab: BrowserTabArgs): void {
	void (async () => {
		try {
			await browserService.openExternally(tab);
		} catch (error) {
			toast.error(
				browserFailure('Could not open the page in your browser', error),
				aboutWorkstream(tab.workstreamId),
			);
		}
	})();
}
