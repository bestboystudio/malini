import type { MediaPanelPlace } from '$lib/chat/domain/context-media';
import { mediaPanelPlaces } from '$lib/chat/infrastructure/stores/media-panel-places.store';

export { mediaPanelPlaceQuery };

class MediaPanelPlaceQuery {
	public readonly data: (workstreamId: string) => MediaPanelPlace | null = $derived(
		(workstreamId: string) => mediaPanelPlaces.placeFor(workstreamId),
	);
}

const mediaPanelPlaceQuery = new MediaPanelPlaceQuery();
