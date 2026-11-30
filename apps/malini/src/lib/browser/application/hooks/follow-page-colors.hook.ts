import { pageColorsService } from '../../infrastructure/services/page-colors.service';
import { darkPagesStore } from '../../infrastructure/stores/dark-pages.store.svelte';

export { followPageColorsHook };

function followPageColorsHook(): () => void {
	return pageColorsService.watch((colors) => {
		darkPagesStore.darkMalini = colors !== null;
		void pageColorsService.send(colors).catch(() => undefined);
	});
}
