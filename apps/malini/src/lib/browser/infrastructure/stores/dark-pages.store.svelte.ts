class DarkPagesStore {
	darkMalini = $state(false);
	sites: Readonly<Record<string, boolean>> = $state.raw({});

	setSite(site: string, dark: boolean): void {
		if (this.sites[site] === dark) return;
		this.sites = { ...this.sites, [site]: dark };
	}
}

export const darkPagesStore = new DarkPagesStore();
