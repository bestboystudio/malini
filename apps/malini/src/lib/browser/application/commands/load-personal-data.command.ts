import { personalDataService } from '../../infrastructure/services/personal-data.service';
import { personalDataStore } from '../../infrastructure/stores/personal-data.store.svelte';

export { loadPersonalDataCommand };

function loadPersonalDataCommand(site: string): void {
	if (site in personalDataStore.sites) return;
	void (async () => {
		try {
			personalDataStore.setSite(site, await personalDataService.hides(site));
		} catch {}
	})();
}
