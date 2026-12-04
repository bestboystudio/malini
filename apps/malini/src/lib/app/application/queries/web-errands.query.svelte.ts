import type { WebErrands } from '$contract/agent';
import { webErrandsStore } from '$lib/app/infrastructure/stores/web-errands.store.svelte';

class WebErrandsQuery {
	public readonly data: WebErrands | null = $derived(webErrandsStore.mode);
}

export const webErrandsQuery = new WebErrandsQuery();
