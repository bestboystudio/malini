import { untrack } from 'svelte';
import { chatOccupancy } from '$lib/chat/infrastructure/services/chat-occupancy.service';
import { autofixTurnsStore } from '$lib/chat/infrastructure/stores/autofix-turns.store.svelte';

export function followAutofixTurnsHook(): () => void {
	return $effect.root(() => {
		$effect(() => {
			const ended = autofixTurnsStore.turns.filter(
				({ sessionId }) => sessionId !== null && !chatOccupancy.sessionIsBusy(sessionId),
			);
			untrack(() => {
				for (const { workstreamId, subject, then } of ended) {
					then();
					autofixTurnsStore.end(workstreamId, subject);
				}
			});
		});
	});
}
