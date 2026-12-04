import {
	BROWSER_AUTOPILOT_SETTING,
	browserAutopilotOf,
	type BrowserAutopilot,
} from '$contract/agent';
import { invoke } from '$shared/port/invoke';

class BrowserAutopilotService {
	async read(): Promise<BrowserAutopilot> {
		const settings = await invoke('app.list-settings', undefined);
		return browserAutopilotOf(settings[BROWSER_AUTOPILOT_SETTING]);
	}

	write(mode: BrowserAutopilot): Promise<void> {
		return invoke('app.set-setting', { key: BROWSER_AUTOPILOT_SETTING, value: mode });
	}
}

export const browserAutopilotService = new BrowserAutopilotService();
