import { scratchpadsAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpads.aggregate.svelte';
import { scratchpadSyncAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpad-sync.aggregate.svelte';
import { scratchpadService } from '$lib/scratchpad/infrastructure/services/scratchpad.service';
import { sanitizeFailureDetail } from '$shared/errors/failure-copy';

export { syncScratchpadCommand };

function syncScratchpadCommand(repositoryFullName: string): void {
	if (!scratchpadSyncAggregate.begin(repositoryFullName)) return;
	void (async () => {
		try {
			const state = await scratchpadService.syncState(repositoryFullName);
			scratchpadSyncAggregate.set(state);
			if (!state.enabled) return;
			const content = await scratchpadService.sync(repositoryFullName);
			if (scratchpadsAggregate.stateOf(repositoryFullName)?.status === 'ready') {
				scratchpadsAggregate.set(repositoryFullName, { status: 'ready', content });
			}
			scratchpadSyncAggregate.set(await scratchpadService.syncState(repositoryFullName));
		} catch (error) {
			const detail = sanitizeFailureDetail(error instanceof Error ? error.message : null);
			scratchpadSyncAggregate.fail(repositoryFullName, detail || 'GitHub did not answer');
		} finally {
			scratchpadSyncAggregate.end(repositoryFullName);
		}
	})();
}
