import type { MediaPanelPlace } from '$lib/chat/domain/context-media';

class MediaPanelPlacesStore {
	readonly #places = new Map<string, MediaPanelPlace>();

	placeFor(workstreamId: string): MediaPanelPlace | null {
		return this.#places.get(workstreamId) ?? null;
	}

	remember(workstreamId: string, place: MediaPanelPlace): void {
		this.#places.set(workstreamId, place);
	}
}

export const mediaPanelPlaces = new MediaPanelPlacesStore();
