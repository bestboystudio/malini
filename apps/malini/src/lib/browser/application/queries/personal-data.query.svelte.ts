import { personalDataStore } from '../../infrastructure/stores/personal-data.store.svelte';

export { personalDataQuery };

class PersonalDataQuery {
	public readonly data: (site: string) => boolean | null = $derived(
		(site: string) => personalDataStore.sites[site] ?? null,
	);
}

const personalDataQuery = new PersonalDataQuery();
