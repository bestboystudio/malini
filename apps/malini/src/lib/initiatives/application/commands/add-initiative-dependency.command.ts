import { toast } from '$hyper-ui/components/toast';
import { initiativesAggregate } from '$lib/initiatives/infrastructure/aggregates/initiatives.aggregate.svelte';
import { initiativesService } from '$lib/initiatives/infrastructure/services/initiatives.service';
import { sanitizeFailureDetail } from '$shared/errors/failure-copy';

export { addInitiativeDependencyCommand };

async function addInitiativeDependencyCommand(
	initiativeId: string,
	title: string,
	after?: string,
): Promise<string | null> {
	const known = new Set(
		initiativesAggregate.list.flatMap(({ dependencies }) => dependencies).map(({ id }) => id),
	);
	try {
		const list = await initiativesService.addDependency(initiativeId, title, after);
		initiativesAggregate.set(list);
		return (
			list
				.flatMap(({ dependencies }) => dependencies)
				.find((dependency) => !known.has(dependency.id))?.id ?? null
		);
	} catch (error) {
		const detail = sanitizeFailureDetail(error instanceof Error ? error.message : null);
		toast.error(`"${title}" not added${detail ? ` · ${detail}` : ''}. It is still in the field.`);
		return null;
	}
}
