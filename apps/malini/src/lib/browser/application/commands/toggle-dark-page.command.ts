import { pageColorsService } from '../../infrastructure/services/page-colors.service';
import { darkPagesStore } from '../../infrastructure/stores/dark-pages.store.svelte';

export { toggleDarkPageCommand };

async function toggleDarkPageCommand(site: string): Promise<void> {
	const dark = !darkPagesStore.sites[site];
	darkPagesStore.setSite(site, dark);
	try {
		await pageColorsService.setDark(site, dark);
	} catch {
		darkPagesStore.setSite(site, !dark);
	}
}
