import { WEB_ERRANDS_SETTING, webErrandsOf, type WebErrands } from '$contract/agent';
import { invoke } from '$shared/port/invoke';

class WebErrandsService {
	async read(): Promise<WebErrands> {
		const settings = await invoke('app.list-settings', undefined);
		return webErrandsOf(settings[WEB_ERRANDS_SETTING]);
	}

	write(mode: WebErrands): Promise<void> {
		return invoke('app.set-setting', { key: WEB_ERRANDS_SETTING, value: mode });
	}
}

export const webErrandsService = new WebErrandsService();
