import { scratchpadSpotsService } from '$lib/scratchpad/infrastructure/services/scratchpad-spots.service';
import { scratchpadSpotsStore } from '$lib/scratchpad/infrastructure/stores/scratchpad-spots.store.svelte';

export { rememberScratchpadSpotCommand };

function rememberScratchpadSpotCommand(repositoryFullName: string, pos: number): void {
	if (!scratchpadSpotsStore.remember(repositoryFullName, pos) || !scratchpadSpotsStore.spots)
		return;
	const spots = scratchpadSpotsStore.spots;
	void (async () => {
		try {
			await scratchpadSpotsService.write(spots);
		} catch {}
	})();
}
