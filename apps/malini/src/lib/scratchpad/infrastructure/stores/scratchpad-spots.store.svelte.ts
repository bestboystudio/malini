import { scratchpadKey, withScratchpadSpot } from '$lib/scratchpad/domain/scratchpad';

class ScratchpadSpotsStore {
	spots: ReadonlyMap<string, number> | null = $state.raw(null);

	settle(spots: ReadonlyMap<string, number>): void {
		this.spots ??= spots;
	}

	remember(repositoryFullName: string, pos: number): boolean {
		const repository = scratchpadKey(repositoryFullName);
		const spots = this.spots ?? new Map<string, number>();
		if (spots.get(repository) === pos) return false;
		this.spots = withScratchpadSpot(spots, repository, pos);
		return true;
	}

	spotOf(repositoryFullName: string): number | null {
		return this.spots?.get(scratchpadKey(repositoryFullName)) ?? null;
	}
}

export const scratchpadSpotsStore = new ScratchpadSpotsStore();
