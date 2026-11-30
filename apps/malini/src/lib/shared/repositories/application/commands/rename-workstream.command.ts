import { toast } from '$hyper-ui/components/toast';
import { aboutWorkstream } from '$shared/errors/toast-subject';
import { typedWorkstreamName } from '$shared/repositories/domain/workstream-names';
import { workstreamsAggregate } from '$shared/repositories/infrastructure/aggregates/workstreams.aggregate.svelte';
import { workstreamsService } from '$shared/repositories/infrastructure/services/workstreams.service';

export { renameWorkstreamCommand };

function renameWorkstreamCommand(workstreamId: string, typed: string): void {
	const name = typedWorkstreamName(typed);
	if (name === null) return;
	workstreamsAggregate.rename(workstreamId, name);
	void (async () => {
		try {
			await workstreamsService.rename(workstreamId, name);
		} catch {
			void workstreamsAggregate.refresh();
			toast.error('Could not rename the workstream', aboutWorkstream(workstreamId));
		}
	})();
}
