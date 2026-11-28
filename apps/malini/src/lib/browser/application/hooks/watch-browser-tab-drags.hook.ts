import { INSPECTOR_PANEL_DRAG_TYPE } from '$shared/extensions/inspector-panel';

import { browserPanelOf } from '../../domain/browser-tab';
import { browserDragStore } from '../../infrastructure/stores/browser-drag.store.svelte';

export { watchBrowserTabDragsHook };

function watchBrowserTabDragsHook(): () => void {
	const start = (event: DragEvent): void => {
		browserDragStore.set(
			browserPanelOf(event.dataTransfer?.getData(INSPECTOR_PANEL_DRAG_TYPE) ?? ''),
		);
	};
	const end = (): void => browserDragStore.set(null);
	document.addEventListener('dragstart', start);
	document.addEventListener('dragend', end);
	document.addEventListener('drop', end);
	return () => {
		document.removeEventListener('dragstart', start);
		document.removeEventListener('dragend', end);
		document.removeEventListener('drop', end);
	};
}
