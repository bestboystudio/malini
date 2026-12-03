import { chatOccupancy } from '$lib/chat/infrastructure/services/chat-occupancy.service';
import { rememberChatPick } from '$lib/chat/infrastructure/services/model-preferences.storage';
import { chatModelStore } from '$lib/chat/infrastructure/stores/chat-model.store.svelte';
import { chatRoute } from '$lib/chat/infrastructure/stores/chat-route.store.svelte';
import { chatSessionStore } from '$lib/chat/infrastructure/stores/chat-session.store.svelte';
import {
	isValidModelSelection,
	roleForAgentMode,
	type AgentReasoningEffort,
	type ModelSelection,
} from '$shared/providers/providers.api';

export { selectModelCommand };

function selectModelCommand(nextSelection: ModelSelection, effort?: AgentReasoningEffort): void {
	if (!isValidModelSelection(nextSelection)) return;
	if (!chatRoute.workstreamId) return;
	const sessionId =
		chatModelStore.adoptPreview(chatRoute.requestedSessionId) ?? chatSessionStore.sessionId;
	chatModelStore.noteUserChoice();
	chatModelStore.selection = nextSelection;
	if (effort) chatModelStore.profile = { ...chatModelStore.profile, effort };
	rememberChatPick(sessionId, chatModelStore.setup());
	chatSessionStore.createFreshSessionOnNextPrompt = chatOccupancy.freshSessionRequired(
		sessionId,
		roleForAgentMode(chatModelStore.profile.mode),
		nextSelection,
	);
	chatSessionStore.bootError = null;
}
