import type { WebErrands } from '$contract/agent';

class WebErrandsStore {
	mode = $state<WebErrands | null>(null);

	replace(mode: WebErrands | null): void {
		this.mode = mode;
	}
}

export const webErrandsStore = new WebErrandsStore();
