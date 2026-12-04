import type { ScratchpadSyncedEvent } from '$contract/scratchpad';
import { toast } from '$hyper-ui/components/toast';
import { syncedLine } from '$lib/scratchpad/domain/scratchpad-sharing';
import { scratchpadsAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpads.aggregate.svelte';
import { scratchpadSyncAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpad-sync.aggregate.svelte';
import { scratchpadService } from '$lib/scratchpad/infrastructure/services/scratchpad.service';

export { acceptScratchpadSyncedCommand };

function acceptScratchpadSyncedCommand(event: ScratchpadSyncedEvent): void {
	const line = syncedLine(event);
	if (line !== null) toast.info(line);
	void (async () => {
		try {
			const content = await scratchpadService.load(event.repositoryFullName);
			scratchpadsAggregate.set(event.repositoryFullName, { status: 'ready', content });
			scratchpadSyncAggregate.set(await scratchpadService.syncState(event.repositoryFullName));
		} catch {
			return;
		}
	})();
}
