import { browserDragStore } from '../../infrastructure/stores/browser-drag.store.svelte';

export { browserDragQuery };

class BrowserDragQuery {
	public readonly data: string | null = $derived(browserDragStore.panel);
}

const browserDragQuery = new BrowserDragQuery();
