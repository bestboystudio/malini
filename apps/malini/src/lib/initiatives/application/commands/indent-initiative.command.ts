import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { failureLine } from '$shared/errors/failure-copy';

export { indentInitiativeCommand };

async function indentInitiativeCommand(id: string): Promise<void> {
	const title = initiativesAggregate.list.find((initiative) => initiative.id === id)?.title ?? '';
	try {
		initiativesAggregate.set(await initiativesService.indent(id));
	} catch (error) {
		toast.error(failureLine(`"${title}" not moved`, error));
	}
}
