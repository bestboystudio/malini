import { toast } from '$hyper-ui/components/toast';
import { autofixPrompt, type AutofixCase } from '$lib/chat/domain/autofix-prompt';
import { errorMessage } from '$lib/chat/domain/error-message';
import { readNewChatSetup } from '$lib/chat/infrastructure/services/model-preferences.storage';
import { promptDelivery } from '$lib/chat/infrastructure/services/prompt-delivery.service';
import { sessionActivation } from '$lib/chat/infrastructure/services/session-activation.service';
import { autofixTurnsStore } from '$lib/chat/infrastructure/stores/autofix-turns.store.svelte';
import { aboutWorkstream } from '$shared/errors/toast-subject';
import { roleForAgentMode, type ChatSetup } from '$shared/providers/providers.api';
import {
	checkoutHealthQuery,
	dependencyInstallQuery,
	repairCheckoutCommand,
	seedWorkstreamDependenciesCommand,
	workstreamByIdQuery,
	workstreamProjectQuery,
	type Workstream,
} from '$shared/repositories/repositories.api';

export { autofixCommand, type AutofixRequest };

type AutofixRequest =
	| Readonly<{ subject: 'checkout' | 'install' }>
	| Readonly<{ subject: 'inspector'; said: string; then: () => void }>;

type AutofixPlan = Readonly<{ problem: AutofixCase; then: () => void }>;

function autofixCommand(workstreamId: string, request: AutofixRequest): void {
	const workstream = workstreamByIdQuery.data(workstreamId);
	if (!workstream || autofixTurnsStore.has(workstreamId, request.subject)) return;
	const { problem, then } = autofixPlan(workstream, request);
	const { selection, profile } = readNewChatSetup(workstreamId);
	const setup: ChatSetup = { selection, profile: { ...profile, mode: 'agent' } };
	autofixTurnsStore.begin(workstreamId, request.subject, then);
	void (async () => {
		try {
			const sessionId = await sessionActivation.mint({
				workstreamId,
				setup,
				activate: false,
				displayName: `Autofix: ${request.subject}`,
			});
			await promptDelivery.dispatch({
				workstreamId,
				sessionId,
				prompt: autofixPrompt(problem),
				role: roleForAgentMode(setup.profile.mode),
				provider: selection.provider,
				model: selection.model,
				profile: setup.profile,
				contextFiles: [],
				attachments: [],
				transcriptReferences: [],
				elementReferences: [],
				automated: true,
			});
			autofixTurnsStore.seat(workstreamId, request.subject, sessionId);
		} catch (error) {
			autofixTurnsStore.end(workstreamId, request.subject);
			toast.error(
				`The agent did not start · ${errorMessage(error, 'nothing changed')}`,
				aboutWorkstream(workstreamId),
			);
		}
	})();
}

function autofixPlan(workstream: Workstream, request: AutofixRequest): AutofixPlan {
	const { id, path: folder } = workstream;
	switch (request.subject) {
		case 'checkout':
			return {
				problem: {
					subject: 'checkout',
					folder,
					repository: workstreamProjectQuery.data(id)?.repoPath ?? null,
					branch: workstream.branch,
					said: checkoutHealthQuery.data(id).said,
				},
				then: () => repairCheckoutCommand(id),
			};
		case 'install': {
			const install = dependencyInstallQuery.data(id);
			return {
				problem: {
					subject: 'install',
					folder,
					command: install?.command ?? null,
					said: install?.detail ?? null,
				},
				then: () => seedWorkstreamDependenciesCommand(id),
			};
		}
		case 'inspector':
			return { problem: { subject: 'inspector', folder, said: request.said }, then: request.then };
	}
}
