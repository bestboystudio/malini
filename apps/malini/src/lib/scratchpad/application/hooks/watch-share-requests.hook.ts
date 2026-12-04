import type { ScratchpadShareRequest } from '$contract/scratchpad';
import { toast } from '$hyper-ui/components/toast';
import { setScratchpadSyncCommand } from '$lib/scratchpad/application/commands/set-scratchpad-sync.command';
import { syncScratchpadCommand } from '$lib/scratchpad/application/commands/sync-scratchpad.command';
import { shareAcceptedLine, shareRequestLine } from '$lib/scratchpad/domain/scratchpad-sharing';
import { scratchpadService } from '$lib/scratchpad/infrastructure/services/scratchpad.service';

export { watchShareRequestsHook };

function watchShareRequestsHook(onShared: (repositoryFullName: string) => void): () => void {
	const asked = new Set<string>();
	const ask = (request: ScratchpadShareRequest): void => {
		const { repositoryFullName } = request;
		const key = [repositoryFullName, ...request.people].join('\n').toLowerCase();
		if (asked.has(key)) return;
		asked.add(key);
		syncScratchpadCommand(repositoryFullName);
		toast.info(shareRequestLine(request), {
			id: `share-request:${repositoryFullName.toLowerCase()}`,
			ttlMs: null,
			actions: [
				{
					label: 'Share',
					onclick: () =>
						setScratchpadSyncCommand(repositoryFullName, true, () => onShared(repositoryFullName)),
				},
				{
					label: 'Not now',
					onclick: () =>
						void scratchpadService.dismissShareRequest(repositoryFullName).catch(() => undefined),
				},
			],
		});
	};
	void (async () => {
		try {
			for (const request of await scratchpadService.shareRequests()) ask(request);
		} catch {
			return;
		}
	})();
	const stopAsking = scratchpadService.onShareRequested(ask);
	const stopAccepting = scratchpadService.onShareAccepted((event) => {
		toast.success(shareAcceptedLine(event));
		syncScratchpadCommand(event.repositoryFullName);
	});
	return () => {
		stopAccepting();
		stopAsking();
	};
}
