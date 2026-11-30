import { darkPagesStore } from '../../infrastructure/stores/dark-pages.store.svelte';

export { darkPageQuery };

class DarkPageQuery {
	public readonly data: (site: string) => boolean | null = $derived((site: string) =>
		darkPagesStore.darkMalini ? (darkPagesStore.sites[site] ?? null) : null,
	);
}

const darkPageQuery = new DarkPageQuery();
