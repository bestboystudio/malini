import type { WebErrands } from '$contract/agent';
import { webErrandsService } from '$lib/app/infrastructure/services/web-errands.service';
import { webErrandsStore } from '$lib/app/infrastructure/stores/web-errands.store.svelte';

export function chooseWebErrandsCommand(mode: WebErrands): void {
	const previous = webErrandsStore.mode;
	if (previous === null || mode === previous) return;
	webErrandsStore.replace(mode);
	void (async () => {
		try {
			await webErrandsService.write(mode);
		} catch (error) {
			webErrandsStore.replace(previous);
			console.error('[malini app] could not save who runs web errands', error);
		}
	})();
}
