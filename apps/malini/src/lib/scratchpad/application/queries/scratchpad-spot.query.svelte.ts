import { scratchpadSpotsStore } from '$lib/scratchpad/infrastructure/stores/scratchpad-spots.store.svelte';

export { scratchpadSpotQuery };

class ScratchpadSpotQuery {
	public readonly loaded: boolean = $derived(scratchpadSpotsStore.spots !== null);
	public readonly data: (repositoryFullName: string) => number | null = $derived(
		(repositoryFullName: string) => scratchpadSpotsStore.spotOf(repositoryFullName),
	);
}

const scratchpadSpotQuery = new ScratchpadSpotQuery();
