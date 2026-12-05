import { variantCountStore } from '$lib/app/infrastructure/stores/variant-count.store.svelte';

class VariantCountQuery {
	public readonly data: number | null = $derived(variantCountStore.count);
}

export const variantCountQuery = new VariantCountQuery();
