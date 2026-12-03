import { videoPositionsStore } from '$lib/chat/infrastructure/stores/video-positions.store.svelte';

export function rememberVideoPositionCommand(key: string, seconds: number, duration: number): void {
	videoPositionsStore.remember(key, seconds, duration);
}
