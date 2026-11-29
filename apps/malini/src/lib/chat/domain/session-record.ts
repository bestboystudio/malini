import type { AgentRunProfile, AgentSessionOrigin } from '$contract/agent';
import { isSessionStatus, type SessionStatus } from '$contract/agent-state-machine';
import type { RunId } from './run';
import type { SessionId } from './session';

export type SessionState = SessionStatus;
export type SessionStatusFilter = SessionState;

export type SessionRecord = {
	id: SessionId;
	workstreamId: string;
	displayName: string;
	provider: string;
	model: string | null;
	status: SessionState;
	currentRunId: RunId | null;
	lastError: string | null;
	startedAt: string;
	origin: AgentSessionOrigin;
	latestProfile: AgentRunProfile | null;
	userPrompted: boolean;
};

export function sessionStateFromReported(value: string): SessionState {
	return isSessionStatus(value) ? value : 'idle';
}
