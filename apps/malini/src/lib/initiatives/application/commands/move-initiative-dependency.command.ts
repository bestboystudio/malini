import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { sanitizeFailureDetail } from '$shared/errors/failure-copy';

export { moveInitiativeDependencyCommand };

async function moveInitiativeDependencyCommand(
	id: string,
	initiativeId: string,
	index: number,
): Promise<void> {
	const title =
		initiativesAggregate.list
			.flatMap(({ dependencies }) => dependencies)
			.find((dependency) => dependency.id === id)?.title ?? '';
	try {
		initiativesAggregate.set(await initiativesService.moveDependency(id, initiativeId, index));
	} catch (error) {
		const detail = sanitizeFailureDetail(error instanceof Error ? error.message : null);
		toast.error(`"${title}" not moved${detail ? ` · ${detail}` : ''}.`);
	}
}
