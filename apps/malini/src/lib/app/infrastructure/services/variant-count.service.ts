import { VARIANT_COUNT_SETTING, variantCountOf } from '$contract/agent';
import { invoke } from '$shared/port/invoke';

class VariantCountService {
	async read(): Promise<number> {
		const settings = await invoke('app.list-settings', undefined);
		return variantCountOf(settings[VARIANT_COUNT_SETTING]);
	}

	write(count: number): Promise<void> {
		return invoke('app.set-setting', { key: VARIANT_COUNT_SETTING, value: String(count) });
	}
}

export const variantCountService = new VariantCountService();
