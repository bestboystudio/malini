import type { MediaPanelPlace } from '$lib/chat/domain/context-media';
import { mediaPanelPlacesService } from '$lib/chat/infrastructure/services/media-panel-places.service';
import { mediaPanelPlaces } from '$lib/chat/infrastructure/stores/media-panel-places.store.svelte';

export { loadMediaPanelPlacesCommand };

function loadMediaPanelPlacesCommand(): void {
	if (mediaPanelPlaces.places !== null) return;
	void (async () => {
		let places: ReadonlyMap<string, MediaPanelPlace> = new Map();
		try {
			places = await mediaPanelPlacesService.read();
		} catch {}
		mediaPanelPlaces.settle(places);
	})();
}
