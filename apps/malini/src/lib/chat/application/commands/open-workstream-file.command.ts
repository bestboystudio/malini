import { createAgentFileMentionOpener } from '$lib/chat/infrastructure/services/agent-file-mention-target.service';

export { openWorkstreamFileCommand };

const openRepositoryFile = createAgentFileMentionOpener();

function openWorkstreamFileCommand(workstreamId: string, path: string, name: string): void {
	openRepositoryFile(workstreamId, { path, line: null }, name);
}
