import {
	sameMediaPanelPlace,
	withMediaPanelPlace,
	type MediaPanelPlace,
} from '$lib/chat/domain/context-media';

class MediaPanelPlacesStore {
	places: ReadonlyMap<string, MediaPanelPlace> | null = $state.raw(null);

	settle(places: ReadonlyMap<string, MediaPanelPlace>): void {
		this.places ??= places;
	}

	remember(workstreamId: string, place: MediaPanelPlace): boolean {
		const places = this.places ?? new Map<string, MediaPanelPlace>();
		if (sameMediaPanelPlace(places.get(workstreamId), place)) return false;
		this.places = withMediaPanelPlace(places, workstreamId, place);
		return true;
	}
}

export const mediaPanelPlaces = new MediaPanelPlacesStore();
