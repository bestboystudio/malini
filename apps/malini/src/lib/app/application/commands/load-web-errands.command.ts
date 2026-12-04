import { webErrandsService } from '$lib/app/infrastructure/services/web-errands.service';
import { webErrandsStore } from '$lib/app/infrastructure/stores/web-errands.store.svelte';

export function loadWebErrandsCommand(): void {
	void (async () => {
		try {
			webErrandsStore.replace(await webErrandsService.read());
		} catch (error) {
			console.error('[malini app] could not read who runs web errands', error);
		}
	})();
}
