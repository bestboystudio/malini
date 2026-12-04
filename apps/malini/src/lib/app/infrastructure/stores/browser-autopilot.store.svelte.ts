import type { BrowserAutopilot } from '$contract/agent';

class BrowserAutopilotStore {
	mode = $state<BrowserAutopilot | null>(null);

	replace(mode: BrowserAutopilot | null): void {
		this.mode = mode;
	}
}

export const browserAutopilotStore = new BrowserAutopilotStore();
