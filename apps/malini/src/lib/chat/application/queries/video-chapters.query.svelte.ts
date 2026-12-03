import type { VideoChapter } from '$contract/workstream-images';
import { videoChaptersAggregate } from '$lib/chat/infrastructure/aggregates/video-chapters.aggregate.svelte';

class VideoChaptersQuery {
	public readonly data: Readonly<Record<string, readonly VideoChapter[]>> = $derived(
		videoChaptersAggregate.chapters,
	);
}

export const videoChaptersQuery = new VideoChaptersQuery();
