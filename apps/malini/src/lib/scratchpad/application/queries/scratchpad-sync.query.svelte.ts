import type { ScratchpadSync } from '$contract/scratchpad';
import { scratchpadSyncAggregate } from '$lib/scratchpad/infrastructure/aggregates/scratchpad-sync.aggregate.svelte';

export { scratchpadSyncQuery };

class ScratchpadSyncQuery {
	public readonly data: (repositoryFullName: string) => ScratchpadSync | null = $derived(
		(repositoryFullName: string) => scratchpadSyncAggregate.states[repositoryFullName] ?? null,
	);
}

const scratchpadSyncQuery = new ScratchpadSyncQuery();
