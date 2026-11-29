import type { AgentRunProfile, AgentSessionOrigin } from '$contract/agent';
import type { SessionId } from './session';
import type { SessionState } from './session-record';

export type ChatSessionSummary = Readonly<{
	id: SessionId;
	workstreamId: string;
	displayName: string;
	provider: string;
	model: string | null;
	status: SessionState;
	startedAt: string;
	origin: AgentSessionOrigin;
	latestProfile: AgentRunProfile | null;
	userPrompted: boolean;
}>;
