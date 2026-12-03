import type { MediaPanelPlace } from '$lib/chat/domain/context-media';
import { mediaPanelPlacesService } from '$lib/chat/infrastructure/services/media-panel-places.service';
import { mediaPanelPlaces } from '$lib/chat/infrastructure/stores/media-panel-places.store.svelte';

export { rememberMediaPanelPlaceCommand };

function rememberMediaPanelPlaceCommand(workstreamId: string, place: MediaPanelPlace): void {
	if (!mediaPanelPlaces.remember(workstreamId, place) || !mediaPanelPlaces.places) return;
	const places = mediaPanelPlaces.places;
	void (async () => {
		try {
			await mediaPanelPlacesService.write(places);
		} catch {}
	})();
}
