import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { failureLine } from '$shared/errors/failure-copy';

export { createInitiativeCommand };

async function createInitiativeCommand(
	repositoryFullName: string,
	title: string,
	after?: string,
): Promise<string | null> {
	const known = new Set(initiativesAggregate.list.map(({ id }) => id));
	try {
		const list = await initiativesService.create({
			repositoryFullName,
			title,
			...(after === undefined ? {} : { after }),
		});
		initiativesAggregate.set(list);
		return list.find((initiative) => !known.has(initiative.id))?.id ?? null;
	} catch (error) {
		toast.error(`${failureLine(`"${title}" not saved`, error)} It is still in the field.`);
		return null;
	}
}
