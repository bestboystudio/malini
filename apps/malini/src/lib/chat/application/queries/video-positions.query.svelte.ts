import type { VideoPositions } from '$lib/chat/domain/video-playback';
import { videoPositionsStore } from '$lib/chat/infrastructure/stores/video-positions.store.svelte';

class VideoPositionsQuery {
	public readonly data: VideoPositions = $derived(videoPositionsStore.positions);
}

export const videoPositionsQuery = new VideoPositionsQuery();
