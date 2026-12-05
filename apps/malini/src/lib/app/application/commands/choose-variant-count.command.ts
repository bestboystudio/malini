import { variantCountService } from '$lib/app/infrastructure/services/variant-count.service';
import { variantCountStore } from '$lib/app/infrastructure/stores/variant-count.store.svelte';

export function chooseVariantCountCommand(count: number): void {
	const previous = variantCountStore.count;
	if (previous === null || count === previous) return;
	variantCountStore.replace(count);
	void (async () => {
		try {
			await variantCountService.write(count);
		} catch (error) {
			variantCountStore.replace(previous);
			console.error('[malini app] could not save the variant count', error);
		}
	})();
}
