import type { VideoChapter } from '$contract/workstream-images';

class VideoChaptersAggregate {
	chapters: Readonly<Record<string, readonly VideoChapter[]>> = $state.raw({});

	settle(key: string, chapters: readonly VideoChapter[]): void {
		this.chapters = { ...this.chapters, [key]: chapters };
	}
}

export const videoChaptersAggregate = new VideoChaptersAggregate();
