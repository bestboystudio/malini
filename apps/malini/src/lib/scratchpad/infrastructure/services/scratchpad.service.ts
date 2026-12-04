import type {
	ScratchpadShareAcceptedEvent,
	ScratchpadShareRequest,
	ScratchpadSync,
	ScratchpadSyncedEvent,
	SetScratchpadSyncArgs,
} from '$contract/scratchpad';
import { onPlatformEvent } from '$shared/port/events';
import { invoke } from '$shared/port/invoke';

class ScratchpadService {
	load(repositoryFullName: string): Promise<string | null> {
		return invoke('scratchpad.load', { repositoryFullName });
	}

	async save(repositoryFullName: string, content: string): Promise<void> {
		await invoke('scratchpad.save', { repositoryFullName, content });
	}

	syncState(repositoryFullName: string): Promise<ScratchpadSync> {
		return invoke('scratchpad.sync-state', { repositoryFullName });
	}

	setSync(args: SetScratchpadSyncArgs): Promise<ScratchpadSync> {
		return invoke('scratchpad.set-sync', args);
	}

	sync(repositoryFullName: string): Promise<string | null> {
		return invoke('scratchpad.sync', { repositoryFullName });
	}

	onSynced(listener: (event: ScratchpadSyncedEvent) => void): () => void {
		return onPlatformEvent('scratchpad:synced', listener);
	}

	shareRequests(): Promise<ScratchpadShareRequest[]> {
		return invoke('scratchpad.share-requests', undefined);
	}

	async dismissShareRequest(repositoryFullName: string): Promise<void> {
		await invoke('scratchpad.dismiss-share-request', { repositoryFullName });
	}

	onShareRequested(listener: (request: ScratchpadShareRequest) => void): () => void {
		return onPlatformEvent('scratchpad:share-requested', listener);
	}

	onShareAccepted(listener: (event: ScratchpadShareAcceptedEvent) => void): () => void {
		return onPlatformEvent('scratchpad:share-accepted', listener);
	}
}

export const scratchpadService = new ScratchpadService();
