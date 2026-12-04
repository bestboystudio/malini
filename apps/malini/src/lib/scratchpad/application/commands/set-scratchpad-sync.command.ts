import { toast } from '$hyper-ui/components/toast';
import { syncScratchpadCommand } from '$lib/scratchpad/application/commands/sync-scratchpad.command';
import { scratchpadSyncAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpad-sync.aggregate.svelte';
import { scratchpadService } from '$lib/scratchpad/infrastructure/services/scratchpad.service';
import { failureLine } from '$shared/errors/failure-copy';

export { setScratchpadSyncCommand };

function setScratchpadSyncCommand(
	repositoryFullName: string,
	enabled: boolean,
	onDone: () => void = () => undefined,
): void {
	const before = scratchpadSyncAggregate.states[repositoryFullName];
	if (before) scratchpadSyncAggregate.set({ ...before, enabled, error: null });
	void (async () => {
		try {
			scratchpadSyncAggregate.set(await scratchpadService.setSync({ repositoryFullName, enabled }));
			if (enabled) syncScratchpadCommand(repositoryFullName);
			onDone();
		} catch (error) {
			if (before) scratchpadSyncAggregate.set(before);
			toast.error(failureLine(`Sharing not turned ${enabled ? 'on' : 'off'}`, error));
		}
	})();
}
