import { scratchpadSpotsStore } from '$lib/scratchpad/infrastructure/stores/scratchpad-spots.store.svelte';

export { rememberScratchpadSpotCommand };

function rememberScratchpadSpotCommand(repositoryFullName: string, pos: number): void {
	scratchpadSpotsStore.remember(repositoryFullName, pos);
}
