import type { AutofixSubject } from '$lib/chat/domain/autofix-prompt';
import { autofixTurnsStore } from '$lib/chat/infrastructure/stores/autofix-turns.store.svelte';

export { autofixTurnQuery };

class AutofixTurnQuery {
	public readonly data: (workstreamId: string, subject: AutofixSubject) => boolean = $derived(
		(workstreamId: string, subject: AutofixSubject) => autofixTurnsStore.has(workstreamId, subject),
	);
}

const autofixTurnQuery = new AutofixTurnQuery();
