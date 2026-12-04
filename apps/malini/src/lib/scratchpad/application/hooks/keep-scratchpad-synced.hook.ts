import { acceptScratchpadSyncedCommand } from '$lib/scratchpad/application/commands/accept-scratchpad-synced.command';
import { syncScratchpadCommand } from '$lib/scratchpad/application/commands/sync-scratchpad.command';
import { SCRATCHPAD_PULL_EVERY_MS } from '$lib/scratchpad/domain/scratchpad-sharing';
import { scratchpadService } from '$lib/scratchpad/infrastructure/services/scratchpad.service';

export { keepScratchpadSyncedHook };

const shown = new Map<string, number>();

let stopPulling: (() => void) | null = null;

function keepScratchpadSyncedHook(repositoryFullName: string): () => void {
	shown.set(repositoryFullName, (shown.get(repositoryFullName) ?? 0) + 1);
	stopPulling ??= startPulling();
	syncScratchpadCommand(repositoryFullName);
	let released = false;
	return () => {
		if (released) return;
		released = true;
		const left = (shown.get(repositoryFullName) ?? 1) - 1;
		if (left > 0) shown.set(repositoryFullName, left);
		else shown.delete(repositoryFullName);
		if (shown.size > 0) return;
		stopPulling?.();
		stopPulling = null;
	};
}

function startPulling(): () => void {
	const pull = (): void => {
		if (document.hidden) return;
		for (const repositoryFullName of shown.keys()) syncScratchpadCommand(repositoryFullName);
	};
	const timer = setInterval(pull, SCRATCHPAD_PULL_EVERY_MS);
	document.addEventListener('visibilitychange', pull);
	const stopFollowing = scratchpadService.onSynced((event) => {
		if (shown.has(event.repositoryFullName)) acceptScratchpadSyncedCommand(event);
	});
	return () => {
		clearInterval(timer);
		document.removeEventListener('visibilitychange', pull);
		stopFollowing();
	};
}
