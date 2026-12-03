import { videoChaptersPath, type VideoChapter } from '$contract/workstream-images';
import { videoChaptersKey } from '$lib/chat/domain/video-playback';
import { videoChaptersAggregate } from '$lib/chat/infrastructure/aggregates/video-chapters.aggregate.svelte';
import { workstreamFiles } from '$lib/chat/infrastructure/services/workstream-files.service';

export function videoChaptersHook(workstreamId: () => string, path: () => string | null): void {
	$effect(() => {
		const id = workstreamId();
		const video = path();
		if (video === null) return;
		const sidecar = videoChaptersPath(video);
		let live = true;
		const read = async (): Promise<void> => {
			let chapters: readonly VideoChapter[] = [];
			try {
				chapters = await workstreamFiles.readVideoChapters(id, video);
			} catch {}
			if (live) videoChaptersAggregate.settle(videoChaptersKey(id, video), chapters);
		};
		void read();
		const stop = workstreamFiles.onChanged(id, (changed) => {
			if (changed === null || changed.includes(sidecar)) void read();
		});
		return () => {
			live = false;
			stop();
		};
	});
}
