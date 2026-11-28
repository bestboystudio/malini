class BrowserDragStore {
	panel: string | null = $state(null);

	set(panel: string | null): void {
		this.panel = panel;
	}
}

export const browserDragStore = new BrowserDragStore();
