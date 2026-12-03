import { toast } from '$hyper-ui/components/toast';
import { syncPlanCommand } from '$lib/initiatives/application/commands/sync-plan.command';
import { planSyncAggregate } from '$lib/initiatives/infrastructure/aggregates/plan-sync.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { failureLine } from '$shared/errors/failure-copy';

export { setPlanSyncCommand };

function setPlanSyncCommand(
	repositoryFullName: string,
	enabled: boolean,
	onDone: () => void = () => undefined,
): void {
	const before = planSyncAggregate.states[repositoryFullName];
	if (before) planSyncAggregate.set({ ...before, enabled, error: null });
	void (async () => {
		try {
			planSyncAggregate.set(await initiativesService.setSync({ repositoryFullName, enabled }));
			if (enabled) syncPlanCommand(repositoryFullName);
			onDone();
		} catch (error) {
			if (before) planSyncAggregate.set(before);
			toast.error(failureLine(`Sharing not turned ${enabled ? 'on' : 'off'}`, error));
		}
	})();
}
