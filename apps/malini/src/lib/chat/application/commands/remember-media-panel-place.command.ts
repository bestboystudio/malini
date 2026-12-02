import type { MediaPanelPlace } from '$lib/chat/domain/context-media';
import { mediaPanelPlaces } from '$lib/chat/infrastructure/stores/media-panel-places.store';

export { rememberMediaPanelPlaceCommand };

function rememberMediaPanelPlaceCommand(workstreamId: string, place: MediaPanelPlace): void {
	mediaPanelPlaces.remember(workstreamId, place);
}
