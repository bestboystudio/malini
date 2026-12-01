import {
	REPOSITORIES_WORKSTREAM_CHECKOUT_HEALTH_CHANNEL,
	type WorkstreamFilesChangedPayload,
} from '$contract/events';
import type { WorkstreamImageRead } from '$contract/repositories';
import type { VideoChapter } from '$contract/workstream-images';
import type { WorkstreamFile } from '$lib/chat/domain/workstream-file';
import { onPlatformEvent } from '$shared/port/events';
import { invoke } from '$shared/port/invoke';

class WorkstreamFilesService {
	list(workstreamId: string): Promise<WorkstreamFile[]> {
		return invoke('repositories.workstream-files', { workstreamId });
	}

	readImage(workstreamId: string, path: string): Promise<WorkstreamImageRead> {
		return invoke('repositories.read-workstream-image', { workstreamId, path });
	}

	readVideoChapters(workstreamId: string, path: string): Promise<readonly VideoChapter[]> {
		return invoke('repositories.read-video-chapters', { workstreamId, path });
	}

	onChanged(
		workstreamId: string,
		listener: (changedPaths: readonly string[] | null) => void,
	): () => void {
		return onPlatformEvent(
			'repositories:workstream-files-changed',
			(payload: WorkstreamFilesChangedPayload | null) => {
				if (payload?.workstreamId !== workstreamId) return;
				listener(Array.isArray(payload.paths) ? payload.paths.filter(isString) : null);
			},
		);
	}

	onCheckoutHealed(workstreamId: string, listener: () => void): () => void {
		return onPlatformEvent(REPOSITORIES_WORKSTREAM_CHECKOUT_HEALTH_CHANNEL, (payload) => {
			if (payload.workstreamId === workstreamId && payload.state === 'healthy') listener();
		});
	}
}

function isString(value: unknown): value is string {
	return typeof value === 'string';
}

export const workstreamFiles = new WorkstreamFilesService();
