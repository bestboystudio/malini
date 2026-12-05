import type { BrowserAutopilot } from '$contract/agent';
import { browserAutopilotStore } from '$lib/app/infrastructure/stores/browser-autopilot.store.svelte';

class BrowserAutopilotQuery {
	public readonly data: BrowserAutopilot | null = $derived(browserAutopilotStore.mode);
}

export const browserAutopilotQuery = new BrowserAutopilotQuery();
