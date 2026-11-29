import { BRIDGE_EVENT_TYPES } from './generated/protocol-contract.js';
import type { AgentQuestion, ProviderPermissionDescriptor } from './interaction-types.js';
import type { SandboxGrant } from './sandbox.js';

export type RunFailureKind =
	| 'usage-limit'
	| 'rate-limit'
	| 'overloaded'
	| 'server-error'
	| 'network'
	| 'sign-in'
	| 'billing'
	| 'model'
	| 'request'
	| 'unknown';

export type RunFailure = {
	kind: RunFailureKind;
	resetsAt?: string;
	status?: number;
};

export type ToolSandbox = 'kept' | 'inside';

export type AgentEvent =
	| { type: 'run.started'; runId: string; sessionId: string }
	| { type: 'user.message'; runId: string; text: string }
	| { type: 'assistant.message'; runId: string; text: string; contentId?: string }
	| { type: 'assistant.delta'; runId: string; contentId: string; text: string }
	| { type: 'thinking.delta'; runId: string; contentId: string; text: string }
	| {
			type: 'thinking.message';
			runId: string;
			contentId: string;
			text: string;
			durationMs?: number;
	  }
	| {
			type: 'tool.input.delta';
			runId: string;
			toolCallId: string;
			name: string;
			inputJsonDelta: string;
	  }
	| {
			type: 'stream.discarded';
			runId: string;
			contentIds: readonly string[];
			toolCallIds: readonly string[];
	  }
	| { type: 'plan.updated'; runId: string; text: string }
	| {
			type: 'tool.started';
			runId: string;
			name: string;
			input?: unknown;
			toolCallId?: string;
			parentToolCallId?: string;
			ts?: number;
	  }
	| {
			type: 'tool.completed';
			runId: string;
			name: string;
			output?: unknown;
			sandbox?: ToolSandbox;
			toolCallId?: string;
			parentToolCallId?: string;
			ts?: number;
	  }
	| {
			type: 'tool.failed';
			runId: string;
			name: string;
			toolCallId?: string;
			parentToolCallId?: string;
			error: string;
			autoModeReason?: string;
			sandbox?: ToolSandbox;
			ts?: number;
	  }
	| {
			type: 'command.completed';
			runId: string;
			command: string;
			description?: string;
			exitCode: number;
			parentToolCallId?: string;
	  }
	| { type: 'file.changed'; runId: string; path: string; parentToolCallId?: string }
	| {
			type: 'approval.requested';
			sessionId: string;
			runId: string;
			approvalId: string;
			reason: string;
			toolName?: string;
			input?: unknown;
			permission?: ProviderPermissionDescriptor;
			autoModeRule?: string;
			autoModeUnavailable?: true;
	  }
	| {
			type: 'question.requested';
			sessionId: string;
			runId: string;
			questionId: string;
			questions: readonly AgentQuestion[];
			toolName?: string;
			toolCallId?: string;
	  }
	| { type: 'approval.withdrawn'; runId: string; approvalId: string }
	| { type: 'question.withdrawn'; runId: string; questionId: string }
	| {
			type: 'usage.updated';
			runId: string;
			inputTokens?: number;
			outputTokens?: number;
			costUsd?: number;
			contextTokens?: number;
			contextWindowTokens?: number;
			providerMetrics?: Record<string, unknown>;
			interim?: boolean;
	  }
	| {
			type: 'mcp.status';
			runId: string;
			servers: McpServerReport[];
	  }
	| {
			type: 'background.updated';
			runId: string;
			waiting: boolean;
			tasks: BackgroundTask[];
			summary?: string;
			providerCursor?: string;
			interim?: boolean;
			handedOff?: boolean;
	  }
	| { type: 'turn.answered'; runId: string }
	| { type: 'turn.ended'; runId: string }
	| { type: 'turn.resumed'; runId: string }
	| {
			type: 'run.completed';
			runId: string;
			summary: string;
			providerCursor?: string;
			handedOff?: boolean;
	  }
	| {
			type: 'run.failed';
			runId: string;
			error: string;
			failure?: RunFailure;
			providerCursor?: string;
			handedOff?: boolean;
	  }
	| {
			type: 'session.state';
			sessionId: string;
			status: SessionStatus;
			providerSessionId?: string;
	  }
	| {
			type: 'sandbox.granted';
			sessionId: string;
			runId: string;
			process: string;
			grant: SandboxGrant;
	  };

type MissingGeneratedEvent = Exclude<AgentEvent['type'], (typeof BRIDGE_EVENT_TYPES)[number]>;
type UnknownGeneratedEvent = Exclude<(typeof BRIDGE_EVENT_TYPES)[number], AgentEvent['type']>;
const EVENT_CONTRACT_IS_EXHAUSTIVE: MissingGeneratedEvent extends never ? true : never = true;
const GENERATED_EVENTS_ARE_KNOWN: UnknownGeneratedEvent extends never ? true : never = true;
void EVENT_CONTRACT_IS_EXHAUSTIVE;
void GENERATED_EVENTS_ARE_KNOWN;

export interface McpServerReport {
	readonly name: string;
	readonly status: string;
	readonly error?: string;
	readonly source?: string;
	readonly toolCount?: number;
	readonly browser?: boolean;
}

export interface McpServerListing {
	readonly servers: readonly McpServerReport[];
	readonly settled: boolean;
	readonly error?: string;
}

export const BACKGROUND_TASK_KINDS = ['command', 'agent', 'task'] as const;

export type BackgroundTaskKind = (typeof BACKGROUND_TASK_KINDS)[number];

export interface BackgroundTask {
	readonly taskId: string;
	readonly kind: BackgroundTaskKind;
	readonly description: string;
	readonly startedAt: number;
	readonly toolCallId?: string;
	readonly detail?: string;
}

export type SessionStatus = 'idle' | 'running' | 'waiting_for_approval' | 'completed' | 'failed';
