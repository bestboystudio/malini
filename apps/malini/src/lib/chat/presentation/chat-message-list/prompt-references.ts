import type { StagedAgentAttachment } from '$lib/chat/domain/composer-actions';
import type { AgentElementReference } from '$lib/chat/domain/element-reference';
import { elementReferenceKey } from '$lib/chat/domain/element-reference';
import { attachmentsOutsidePicks, referencesOutsidePrompt } from '../inline-prompt-chips';

export function attachmentsOutsidePrompt(
	text: string,
	attachments: readonly StagedAgentAttachment[],
	picks: readonly AgentElementReference[],
): readonly StagedAgentAttachment[] {
	const loose = attachmentsOutsidePicks(attachments, picks);
	return referencesOutsidePrompt(text, 'attachment', loose, (item) => item.id);
}

export function contextFilesOutsidePrompt(
	text: string,
	paths: readonly string[],
): readonly string[] {
	return referencesOutsidePrompt(text, 'context', paths, (path) => path);
}

export function elementReferencesOutsidePrompt(
	text: string,
	references: readonly AgentElementReference[],
): readonly AgentElementReference[] {
	return referencesOutsidePrompt(text, 'element', references, elementReferenceKey);
}
