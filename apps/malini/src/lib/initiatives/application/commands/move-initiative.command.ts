import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { sanitizeFailureDetail } from '$shared/errors/failure-copy';

export { moveInitiativeCommand };

async function moveInitiativeCommand(id: string, index: number): Promise<void> {
	const title = initiativesAggregate.list.find((initiative) => initiative.id === id)?.title ?? '';
	try {
		initiativesAggregate.set(await initiativesService.move(id, index));
	} catch (error) {
		const detail = sanitizeFailureDetail(error instanceof Error ? error.message : null);
		toast.error(`"${title}" not moved${detail ? ` · ${detail}` : ''}.`);
	}
}
