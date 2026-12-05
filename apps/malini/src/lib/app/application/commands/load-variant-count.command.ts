import { variantCountService } from '$lib/app/infrastructure/services/variant-count.service';
import { variantCountStore } from '$lib/app/infrastructure/stores/variant-count.store.svelte';

export function loadVariantCountCommand(): void {
	void (async () => {
		try {
			variantCountStore.replace(await variantCountService.read());
		} catch (error) {
			console.error('[malini app] could not read the variant count', error);
		}
	})();
}
