import { SvelteMap } from 'svelte/reactivity';
import { scratchpadKey } from '$lib/scratchpad/domain/scratchpad';

class ScratchpadSpotsStore {
	readonly #spots = new SvelteMap<string, number>();

	remember(repositoryFullName: string, pos: number): void {
		this.#spots.set(scratchpadKey(repositoryFullName), pos);
	}

	spotOf(repositoryFullName: string): number | null {
		return this.#spots.get(scratchpadKey(repositoryFullName)) ?? null;
	}
}

export const scratchpadSpotsStore = new ScratchpadSpotsStore();
