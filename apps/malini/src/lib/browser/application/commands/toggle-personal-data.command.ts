import { personalDataService } from '../../infrastructure/services/personal-data.service';
import { personalDataStore } from '../../infrastructure/stores/personal-data.store.svelte';

export { togglePersonalDataCommand };

async function togglePersonalDataCommand(site: string): Promise<void> {
	const hides = !personalDataStore.sites[site];
	personalDataStore.setSite(site, hides);
	try {
		await personalDataService.setHides(site, hides);
	} catch {
		personalDataStore.setSite(site, !hides);
	}
}
