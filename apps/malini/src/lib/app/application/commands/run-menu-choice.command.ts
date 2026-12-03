import type { MenuCommand } from '$contract/events';
import { reopenChatCommand } from '$lib/chat/application/commands/reopen-chat.command';
import { startFreshChatCommand } from '$lib/chat/application/commands/start-fresh-chat.command';
import { openCommandCenterCommand } from '$lib/app/application/commands/open-command-center.command';
import {
	createWorkstreamHereCommand,
	requestRepositoryFolderCommand,
} from '$shared/repositories/repositories.api';
import { back, goto } from '$shared/router/navigation';
import { ACCOUNT_SETTINGS_HREF, SETTINGS_HREF } from '$shared/router/routes-hrefs';
import { page } from '$shared/router/state';
import { workstreamTabs } from '$shared/shell/workstream-tabs.store.svelte';

export { runMenuChoiceCommand };

const MENU_CHOICES: Readonly<Record<MenuCommand, () => void>> = {
	'new-workstream': createWorkstreamHereCommand,
	'new-chat': startChatHere,
	'reopen-chat': reopenChatHere,
	'open-folder': requestRepositoryFolderCommand,
	'find-repository': () => openCommandCenterCommand('find'),
	accounts: () => void goto(ACCOUNT_SETTINGS_HREF),
	settings: () => void goto(SETTINGS_HREF),
};

function runMenuChoiceCommand(command: MenuCommand): void {
	const run = MENU_CHOICES[command];
	if (command === 'accounts' || command === 'settings' || page.state.settings === undefined) {
		run();
		return;
	}
	void (async () => {
		await back();
		run();
	})();
}

function startChatHere(): void {
	const workstreamId = page.params.workstreamId;
	if (!workstreamId) return;
	workstreamTabs.startFreshChat(workstreamId);
	void startFreshChatCommand();
}

function reopenChatHere(): void {
	const workstreamId = page.params.workstreamId;
	if (!workstreamId) return;
	reopenChatCommand(workstreamId);
}
