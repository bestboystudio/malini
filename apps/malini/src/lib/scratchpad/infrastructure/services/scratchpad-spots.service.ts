import { invoke } from '$shared/port/invoke';
import { SCRATCHPAD_SPOTS_SETTING, readScratchpadSpots } from '$lib/scratchpad/domain/scratchpad';

class ScratchpadSpotsService {
	async read(): Promise<Map<string, number>> {
		const settings = await invoke('app.list-settings', undefined);
		return readScratchpadSpots(settings[SCRATCHPAD_SPOTS_SETTING]);
	}

	async write(spots: ReadonlyMap<string, number>): Promise<void> {
		await invoke('app.set-setting', {
			key: SCRATCHPAD_SPOTS_SETTING,
			value: JSON.stringify([...spots]),
		});
	}
}

export const scratchpadSpotsService = new ScratchpadSpotsService();
