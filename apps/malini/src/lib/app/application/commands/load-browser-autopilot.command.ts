import { browserAutopilotService } from '$lib/app/infrastructure/services/browser-autopilot.service';
import { browserAutopilotStore } from '$lib/app/infrastructure/stores/browser-autopilot.store.svelte';

export function loadBrowserAutopilotCommand(): void {
	void (async () => {
		try {
			browserAutopilotStore.replace(await browserAutopilotService.read());
		} catch (error) {
			console.error('[malini app] could not read browser autopilot', error);
		}
	})();
}
