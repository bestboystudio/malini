class VariantCountStore {
	count = $state<number | null>(null);

	replace(count: number | null): void {
		this.count = count;
	}
}

export const variantCountStore = new VariantCountStore();
