import type { SettingEntry } from '$contract/settings-catalog';
import { goto } from '$shared/router/navigation';
import { settingHref } from '$shared/router/routes-hrefs';

export function openSettingCommand(entry: SettingEntry): void {
	void goto(settingHref(entry));
}
