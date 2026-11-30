class PersonalDataStore {
	sites: Readonly<Record<string, boolean>> = $state.raw({});

	setSite(site: string, hides: boolean): void {
		if (this.sites[site] === hides) return;
		this.sites = { ...this.sites, [site]: hides };
	}
}

export const personalDataStore = new PersonalDataStore();
