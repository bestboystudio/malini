import { SETTING_PLACES, settingById } from '$contract/settings-catalog';
import type { BeforeNavigate, PageState } from '$shared/router/hash-router.svelte';
import { goto, pushState, replaceState } from '$shared/router/navigation';
import { REPOSITORIES_HREF, settingPlaceHref } from '$shared/router/routes-hrefs';
import { navigating, page } from '$shared/router/state';

const SETTINGS_PATH = /^\/settings(?:\/|$)/u;

export function openSettingsOverPage(navigation: BeforeNavigate): void {
	const url = navigation.to?.url;
	if (url === undefined || !SETTINGS_PATH.test(url.pathname)) return;
	navigation.cancel();
	const setting = settingById(url.searchParams.get('setting') ?? '');
	if (setting && !SETTING_PLACES[setting.place].inSettings) {
		void goto(settingPlaceHref(setting.place));
		return;
	}
	const opened: PageState = setting
		? { settings: settingPlaceHref(setting.place), setting: setting.id }
		: { settings: url.pathname.replace(/\/$/u, '') };
	if (navigation.type === 'enter') {
		void openOverRepositories(opened);
		return;
	}
	void openOverLandedPage(opened, navigation.type === 'popstate');
}

async function openOverLandedPage(opened: PageState, popped: boolean): Promise<void> {
	for (let landing = navigating.complete; landing; landing = navigating.complete) await landing;
	const state = { ...page.state, ...opened };
	if (opened.setting === undefined) delete state.setting;
	if (popped || page.state.settings !== undefined) replaceState('', state);
	else pushState('', state);
}

async function openOverRepositories(opened: PageState): Promise<void> {
	await goto(REPOSITORIES_HREF, { replaceState: true });
	pushState('', opened);
}
