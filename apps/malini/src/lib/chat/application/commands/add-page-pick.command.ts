import type { BrowserPick } from '$contract/browser';
import { toast } from '$hyper-ui/components/toast';
import { aboutWorkstream } from '$shared/errors/toast-subject';
import { agentDraftScopeKey } from '$lib/chat/domain/draft';
import { elementReferenceKey, MAX_ELEMENT_REFERENCES } from '$lib/chat/domain/element-reference';
import { errorMessage } from '$lib/chat/domain/error-message';
import { agentDrafts } from '$lib/chat/infrastructure/aggregates/agent-drafts.aggregate.svelte';
import { chatBootstrap } from '$lib/chat/infrastructure/services/chat-bootstrap.service';
import { composerAttachments } from '$lib/chat/infrastructure/services/composer-attachments.service.svelte';
import { chatSessionStore } from '$lib/chat/infrastructure/stores/chat-session.store.svelte';
import { composerSubmissionsStore } from '$lib/chat/infrastructure/stores/composer-submissions.store.svelte';

export { addPagePickCommand };

function addPagePickCommand(workstreamId: string, pick: BrowserPick): void {
	void (async () => {
		try {
			const fileName = pick.reference.domPath === undefined ? 'area.png' : 'element.png';
			const screenshot = await composerAttachments.stageBytes(
				workstreamId,
				fileName,
				pick.screenshot.base64,
			);
			await chatBootstrap.settled(workstreamId);
			const scope = agentDraftScopeKey(workstreamId, chatSessionStore.sessionId);
			const picks = agentDrafts.draftFor(scope).elementReferences;
			const key = elementReferenceKey(pick.reference);
			const replaced = picks.find((existing) => elementReferenceKey(existing) === key);
			if (!replaced && picks.length >= MAX_ELEMENT_REFERENCES) {
				throw new Error(`A message holds ${MAX_ELEMENT_REFERENCES} page picks`);
			}
			if (replaced?.screenshot) agentDrafts.detachAttachment(scope, replaced.screenshot);
			agentDrafts.setAttachments(scope, [...agentDrafts.draftFor(scope).attachments, screenshot]);
			const kept = agentDrafts.draftFor(scope).attachments.some(({ id }) => id === screenshot.id);
			if (!kept) composerAttachments.release(workstreamId, [screenshot]);
			agentDrafts.setElementReferences(scope, [
				...picks.filter((existing) => existing !== replaced),
				kept ? { ...pick.reference, screenshot: screenshot.id } : pick.reference,
			]);
			composerSubmissionsStore.markRestored(scope, 'filled');
		} catch (error) {
			toast.error(
				`Could not add the pick to the chat · ${errorMessage(error, 'Staging failed')}`,
				aboutWorkstream(workstreamId),
			);
		}
	})();
}
