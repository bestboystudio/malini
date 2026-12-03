import type { MediaPanelPlace } from '$lib/chat/domain/context-media';
import { mediaPanelPlaces } from '$lib/chat/infrastructure/stores/media-panel-places.store.svelte';

export { mediaPanelPlaceQuery };

class MediaPanelPlaceQuery {
	public readonly loaded: boolean = $derived(mediaPanelPlaces.places !== null);
	public readonly data: (workstreamId: string) => MediaPanelPlace | null = $derived(
		(workstreamId: string) => mediaPanelPlaces.places?.get(workstreamId) ?? null,
	);
}

const mediaPanelPlaceQuery = new MediaPanelPlaceQuery();
