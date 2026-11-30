import { pageColorsService } from '../../infrastructure/services/page-colors.service';
import { darkPagesStore } from '../../infrastructure/stores/dark-pages.store.svelte';

export { loadDarkPageCommand };

function loadDarkPageCommand(site: string): void {
	if (site in darkPagesStore.sites) return;
	void (async () => {
		try {
			darkPagesStore.setSite(site, await pageColorsService.dark(site));
		} catch {}
	})();
}
