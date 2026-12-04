import { scratchpadSpotsService } from '$lib/scratchpad/infrastructure/services/scratchpad-spots.service';
import { scratchpadSpotsStore } from '$lib/scratchpad/infrastructure/stores/scratchpad-spots.store.svelte';

export { loadScratchpadSpotsCommand };

function loadScratchpadSpotsCommand(): void {
	if (scratchpadSpotsStore.spots !== null) return;
	void (async () => {
		let spots: ReadonlyMap<string, number> = new Map();
		try {
			spots = await scratchpadSpotsService.read();
		} catch {}
		scratchpadSpotsStore.settle(spots);
	})();
}
