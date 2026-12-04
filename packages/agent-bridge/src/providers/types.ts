import type { AgentEvent, McpServerReport } from '../types.js';
import type { AgentBoundary, AgentLineage, AgentRunProfile, AgentTheme } from '../agent-profile.js';
import type { SandboxGrant } from '../sandbox.js';
import type {
	BrowserRequest,
	BrowserResult,
	ConversationHistoryMessage,
	HistoryResult,
	PlatformRequest,
	PlatformResult,
	Secrets,
	BrowserAutopilot,
} from '../protocol.js';
import type { ProviderApprovalReply, ProviderQuestionReply } from '../interaction-types.js';

export interface ProviderContext {
	readonly sessionId: string;
	readonly workstreamId: string;
	readonly cwd: string;
	readonly model?: string;
	readonly env?: Readonly<Record<string, string>>;
	readonly providerSessionId?: string;
	readonly conversationHistory?: readonly ConversationHistoryMessage[];
	readonly requestBrowser: BrowserRequester;
	readonly requestPlatform: PlatformRequester;
	readonly requestHistory: () => Promise<HistoryResult>;
}

export type BrowserRequester = (request: BrowserRequest) => Promise<BrowserResult>;

export type PlatformRequester = (request: PlatformRequest) => Promise<PlatformResult>;

export type ProviderEventListener = (ev: AgentEvent) => void;

export interface ProviderHandle {
	sendPrompt(
		prompt: string,
		runId: string,
		profile?: AgentRunProfile,
		resumeAt?: string,
		freshConversation?: boolean,
		skills?: readonly string[],
		steer?: boolean,
		theme?: AgentTheme,
		lineage?: AgentLineage,
		plugins?: readonly string[],
		compactWindow?: number,
		boundary?: AgentBoundary,
		steReplies?: boolean,
		sandboxGrants?: readonly SandboxGrant[],
		outsideAllowed?: boolean,
		compactOutput?: boolean,
		variants?: number,
		browserAutopilot?: BrowserAutopilot,
	): Promise<void>;
	cancel(runId: string): Promise<void>;
	respondToApproval?(reply: ProviderApprovalReply): Promise<void>;
	respondToQuestion?(reply: ProviderQuestionReply): Promise<void>;
	refreshSessionStatus?(): Promise<void>;
	reconnectMcpServer?(serverName: string, plugins?: readonly string[]): Promise<void>;
	adoptMcpServer?(server: McpServerReport): Promise<void>;
	switchMcpServer?(serverName: string, on: boolean): Promise<boolean>;
	stopTask?(runId: string, taskId: string): Promise<void>;
	setSecrets?(secrets: Secrets): Promise<void>;
	setEnvironment?(environment: Secrets): Promise<void>;
	close(): Promise<void>;
}

export type ProviderFactory = (
	ctx: ProviderContext,
	emit: ProviderEventListener,
) => Promise<ProviderHandle>;
