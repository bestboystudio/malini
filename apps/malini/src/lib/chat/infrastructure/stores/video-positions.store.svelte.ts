import {
	parseVideoPositions,
	rememberPosition,
	type VideoPositions,
} from '$lib/chat/domain/video-playback';

const STORAGE_KEY = 'malini.chat.video-positions:v1';

class VideoPositionsStore {
	positions: VideoPositions = $state.raw(load());

	remember(key: string, seconds: number, duration: number): void {
		const next = rememberPosition(this.positions, key, seconds, duration);
		if (next[key] === this.positions[key]) return;
		this.positions = next;
		try {
			globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {}
	}
}

function load(): VideoPositions {
	try {
		return parseVideoPositions(globalThis.localStorage?.getItem(STORAGE_KEY) ?? null);
	} catch {
		return {};
	}
}

export const videoPositionsStore = new VideoPositionsStore();
