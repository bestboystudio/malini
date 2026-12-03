import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { failureLine } from '$shared/errors/failure-copy';

export { outdentInitiativeDependencyCommand };

async function outdentInitiativeDependencyCommand(id: string): Promise<void> {
	const title =
		initiativesAggregate.list
			.flatMap(({ dependencies }) => dependencies)
			.find((dependency) => dependency.id === id)?.title ?? '';
	try {
		initiativesAggregate.set(await initiativesService.outdent(id));
	} catch (error) {
		toast.error(failureLine(`"${title}" not moved`, error));
	}
}
