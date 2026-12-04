import type { BrowserAutopilot } from '$contract/agent';
import { browserAutopilotService } from '$lib/app/infrastructure/services/browser-autopilot.service';
import { browserAutopilotStore } from '$lib/app/infrastructure/stores/browser-autopilot.store.svelte';

export function chooseBrowserAutopilotCommand(mode: BrowserAutopilot): void {
	const previous = browserAutopilotStore.mode;
	if (previous === null || mode === previous) return;
	browserAutopilotStore.replace(mode);
	void (async () => {
		try {
			await browserAutopilotService.write(mode);
		} catch (error) {
			browserAutopilotStore.replace(previous);
			console.error('[malini app] could not save browser autopilot', error);
		}
	})();
}
