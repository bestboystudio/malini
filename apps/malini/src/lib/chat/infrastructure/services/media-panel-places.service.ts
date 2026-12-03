import { invoke } from '$shared/port/invoke';
import {
	MEDIA_PANEL_PLACES_SETTING,
	readMediaPanelPlaces,
	type MediaPanelPlace,
} from '$lib/chat/domain/context-media';

class MediaPanelPlacesService {
	async read(): Promise<Map<string, MediaPanelPlace>> {
		const settings = await invoke('app.list-settings', undefined);
		return readMediaPanelPlaces(settings[MEDIA_PANEL_PLACES_SETTING]);
	}

	async write(places: ReadonlyMap<string, MediaPanelPlace>): Promise<void> {
		await invoke('app.set-setting', {
			key: MEDIA_PANEL_PLACES_SETTING,
			value: JSON.stringify([...places]),
		});
	}
}

export const mediaPanelPlacesService = new MediaPanelPlacesService();
