import type {
	AdoptedAgentAttachment,
	AgentApprovalDecision,
	AgentApprovalDecisionResult,
	AgentApprovalScope,
	AgentElementReference,
	AgentEventEnvelope,
	AgentQuestionAnswer,
	AgentRunChangePatch,
	AgentRunProfile,
	AgentSessionChangePatch,
	AgentSessionChanges,
	AgentSessionChangeScope,
	AgentSessionOrigin,
	AgentSessionSummary,
	ClosedAgentSessionSummary,
	AgentTranscriptReference,
	CheckpointRestoreRedoResult,
	AgentPlanUsage,
	ClaudeAccountSwitchOutcome,
	ChatGptSignInOutcome,
	ClaudeSignInOutcome,
	ClaudeCodeUpdateArgs,
	ClaudeCodeUpdateCheck,
	ModelProviderRecord,
	ProviderCapability,
	RestoreCheckpointResult,
	StagedAgentAttachment,
	StagedAgentAttachmentBytes,
	SandboxProblem,
	SandboxSetupArgs,
	SandboxSetupOutcome,
} from './agent';
import type { PermissionGrantRecord, RevokePermissionGrantArgs } from './approvals';
import type {
	AutofillAnswerArgs,
	AutofillDetailsArgs,
	AutofillOffer,
	AutofillOfferArgs,
	AutofillSettings,
	AutofillSiteArgs,
} from './autofill';
import type { WorkstreamReport } from './deliveries';
import type {
	BrowserNavigateArgs,
	BrowserPick,
	BrowserResizedArgs,
	BrowserPageColorsArgs,
	BrowserDarkPageArgs,
	BrowserSetDarkPageArgs,
	BrowserSetHidesPersonalDataArgs,
	BrowserSiteArgs,
	BrowserShowArgs,
	BrowserState,
	BrowserTabArgs,
} from './browser';
import type { DiagnosticEntry, RecentDiagnosticsArgs, ReportToastArgs } from './diagnostics';
import type { GithubReach } from './github-failure';
import type {
	MenuCommandChosen,
	NotificationTarget,
	UpdateStatus,
	WindowControlsState,
} from './events';
import type {
	AgentActionRecord,
	ChatTurnRecord,
	DecideArgs,
	AutomationDefinitionIdArgs,
	AutomationDefinitionRecord,
	AutomationExperimentIdArgs,
	AutomationExperimentRecord,
	AutomationExperimentsRecord,
	AutomationOutputRecord,
	AutomationOutputsArgs,
	AutomationRunIdArgs,
	AutomationRunRecord,
	AutomationSetupRecord,
	AcceptAutomationSuggestionArgs,
	AcceptedAutomationSuggestion,
	AutomationSuggestionIdArgs,
	AutomationSuggestionRecord,
	ListChatTurnsArgs,
	ListTimelineArgs,
	ReconcilerDecisionRecord,
	RunAutomationArgs,
	SaveAutomationDefinitionArgs,
	SaveAutomationExperimentArgs,
	TimelineRecord,
} from './automations';
import type {
	ReopenPullRequestArgs,
	ShipButtonArgs,
	ShipStateRecord,
	ShipWorkstreamArgs,
} from './pull-requests';
import type {
	McpAuthorization,
	McpServerArgs,
	McpServerList,
	McpServerNameArgs,
	SwitchMcpServerArgs,
	WatchMcpServersArgs,
} from './mcp-servers';
import type { ListSkillsArgs, SkillRecord, SkillUsageReport, SwitchSkillArgs } from './skills';
import type { RuntimeInfo } from './runtime';
import type { ContextMedia } from './workstream-images';
import type {
	ClaimHandleArgs,
	ClaimHandleResult,
	ExtensionDetail,
	ExtensionListing,
	ExtensionRefArgs,
	InstalledExtension,
	MarketplaceListings,
	PublishExtensionArgs,
	Publishing,
	SwitchExtensionArgs,
	UninstallExtensionArgs,
} from './marketplace';
import type {
	AddInitiativeDependencyArgs,
	CreateInitiativeArgs,
	Initiative,
	InitiativeIdArgs,
	LinkInitiativeWorkstreamArgs,
	PlanSync,
	PlanSyncArgs,
	SetPlanSyncArgs,
	ShareRequest,
	UpdateInitiativeArgs,
	UpdateInitiativeDependencyArgs,
} from './initiatives';
import type {
	PinPlanWidgetArgs,
	PlaceWidgetArgs,
	ResizeWidgetArgs,
	ShareWidgetArgs,
	WatchWidgetsArgs,
	WidgetArgs,
	WidgetBoard,
	WidgetBoardArgs,
} from './widgets';
import type { SaveScratchpadArgs, ScratchpadArgs } from './scratchpad';
import type {
	BrainCapture,
	BrainDocument,
	BrainEntry,
	BrainStatus,
	ReadBrainArgs,
	SetBrainSyncArgs,
	SetUpBrainArgs,
} from './brain';
import type {
	DeleteSecretArgs,
	DismissSecretRequestArgs,
	KeepSecretArgs,
	KeptSecret,
	ListSecretRequestsArgs,
	SavedSecret,
	SaveSecretsArgs,
	SecretRequest,
} from './secrets';
import type { RunShellCommandArgs, ShellInputArgs, ShellRun, ShellRunArgs } from './shell-runs';
import type { AddSoundArgs, CustomSound, PickedSound, SoundBytes, SoundIdArgs } from './sounds';
import type {
	ActivityStats,
	BestboyProjects,
	PickRepositoriesArgs,
	ProfileState,
	PublicRepository,
	PublishStatsArgs,
	PublishStatsResult,
	RecordFramesArgs,
	ResourceHistory,
	ResourceKindBreakdown,
	SetProjectArgs,
	ShareCard,
	RecentMoments,
	StopRunningArgs,
	TrimmedOutput,
	WorkstreamRunning,
} from './stats';
import type {
	AddressedReviewThreadsDto,
	ArchivedWorkstreamDto,
	AuthStatusDto,
	CheckoutHealth,
	CheckoutsFolder,
	GitSetupStatus,
	ConnectedRepositoryDto,
	CheckDiagnosticsDto,
	GitHubDeviceCodeDto,
	GitHubSignInOutcome,
	GithubRepositoryDto,
	ImportSource,
	RepositoryConnectionDto,
	OwnerAvatar,
	OwnPullRequestDto,
	ProjectDto,
	PullRequestMetadataDto,
	PullRequestStatusDto,
	ReviewFeedbackDto,
	WorkstreamBaseSyncOutcome,
	WorkstreamRetirementReceipt,
	WorkstreamDto,
	WorkstreamFileEntry,
	WorkstreamImageRead,
	WorkstreamSnapshot,
	WorktreeChangeTotals,
	WorktreeStatus,
} from './repositories';
import type {
	DesktopRuntimeIdentity,
	DockerOwnershipHandshake,
	ExtensionDevelopmentLog,
	ExtensionFileStat,
	ExtensionSourceSnapshot,
	FocusLeftWindow,
	FocusLossArgs,
	InstallOutcomeResult,
	LogicalViewport,
	NotificationPermissionResult,
	FiledProblem,
	OwnedContainer,
	ProblemReport,
	RendererErrorPayload,
	RendererErrorReceipt,
	ReportProblemArgs,
	ShutdownImpact,
	ShutdownOutcome,
	StartedContainerInput,
	UsageDataState,
	UsageStep,
} from './system';

export type WorkstreamIdArgs = Readonly<{ workstreamId: string }>;

export type RepositoryBaseFilesArgs = Readonly<{ repoPath: string; baseBranch: string }>;

export type SessionIdArgs = Readonly<{ sessionId: string }>;

export type CancelRunArgs = Readonly<{ sessionId: string; pendingRunId?: string | null }>;

export type ContinueRunArgs = Readonly<{ sessionId: string }>;

export type StopBackgroundTaskArgs = Readonly<{ sessionId: string; taskId: string }>;

export type ModelRefreshArgs = Readonly<{ refresh?: boolean }>;

export type ClaudeSignInArgs = Readonly<{ email?: string }>;

export type ClaudeAccountArgs = Readonly<{ email: string }>;

export type SecretKeyArgs = Readonly<{ service: string; key: string }>;

export type ExtensionFileArgs = Readonly<{
	extensionId: string;
	workstreamId: string;
	path: string;
}>;

export type StartAgentSessionArgs = Readonly<{
	workstreamId: string;
	model?: string;
	provider?: string;
	origin?: AgentSessionOrigin;
	displayName?: string;
}>;

export type ProviderKeyArgs = Readonly<{ providerId: string; apiKey: string }>;

export type ProviderIdArgs = Readonly<{ providerId: string }>;

export type StageForkTranscriptArgs = Readonly<{
	workstreamId: string;
	sessionId: string;
	atSeq: number;
}>;

export type SendAgentPromptArgs = Readonly<{
	sessionId: string;
	prompt: string;
	clientRequestId?: string;
	contextFiles?: readonly string[];
	attachmentIds?: readonly string[];
	transcriptReferences?: readonly AgentTranscriptReference[];
	elementReferences?: readonly AgentElementReference[];
	profile?: AgentRunProfile;
	automated?: boolean;
	steer?: boolean;
	from?: string;
	chainId?: string;
	causeEventId?: number;
	reports?: readonly WorkstreamReport[];
}>;

export type AnswerAgentQuestionArgs = Readonly<{
	sessionId: string;
	runId: string;
	questionId: string;
	answers: readonly AgentQuestionAnswer[];
}>;

export type DecideAgentApprovalArgs = Readonly<{
	sessionId: string;
	runId: string;
	approvalId: string;
	decision: AgentApprovalDecision;
	scope: AgentApprovalScope;
	permission?: unknown;
	alwaysAllow?: boolean;
	updatedInput?: Readonly<Record<string, unknown>>;
}>;

export type ListAgentEventsArgs = Readonly<{ sessionId: string; afterSeq: number }>;
export type ListAgentEventPageArgs = Readonly<{
	sessionId: string;
	afterSeq: number;
	beforeSeq: number | null;
	byteBudget: number;
}>;

export type AgentEventPage = Readonly<{
	envelopes: AgentEventEnvelope[];
	startSeq: number;
	complete: boolean;
	overBudget: boolean;
}>;

export type ToolOutputArgs = Readonly<{ sessionId: string; toolCallId: string }>;

export type SessionChangesArgs = AgentSessionChangeScope & Readonly<{ sessionId: string }>;

export type SessionChangePatchArgs = SessionChangesArgs & Readonly<{ path: string }>;

export type RunChangePatchArgs = SessionChangesArgs &
	Readonly<{ runId: string; path?: string | null }>;

export type RestoreCheckpointArgs = Readonly<{ workstreamId: string; checkpointId: string }>;

export type RedoCheckpointRestoreArgs = Readonly<{
	workstreamId: string;
	sessionId: string;
	restoreSeq: number;
}>;

export type CreateGithubRepositoryArgs = Readonly<{
	owner: string;
	name: string;
	private: boolean;
}>;

export type CreateProjectArgs = Readonly<{
	repoUrl: string;
	githubToken?: string | null;
}>;

export type ReadBaseBranchArgs = Readonly<{ projectRepoPath: string; projectId: string }>;

export type CreateWorkstreamArgs = Readonly<{
	projectRepoPath: string;
	workstreamId: string;
	baseBranch: string;
	projectId: string;
	name: string;
	githubToken?: string | null;
	baseRef?: string | null;
	startedBy?: string | null;
}>;

export type WorkstreamDiffArgs = Readonly<{
	workstreamId: string;
	path?: string | null;
	baseBranch?: string | null;
}>;

export type WorkstreamBaseBranchArgs = Readonly<{ workstreamId: string; baseBranch: string }>;

export type RenameWorkstreamArgs = Readonly<{ workstreamId: string; name: string }>;

export type CommitWorkstreamRun = Readonly<{ id: string; messageIfAlreadyCommitted: string }>;

export type CommitWorkstreamArgs = Readonly<{
	workstreamId: string;
	message: string;
	run?: CommitWorkstreamRun | null;
	signed?: boolean;
}>;

export type PushWorkstreamArgs = Readonly<{
	workstreamId: string;
	expectedRepositoryFullName: string;
	githubToken?: string | null;
}>;

export type PullWorkstreamArgs = Readonly<{
	workstreamId: string;
	baseBranch: string;
	githubToken?: string | null;
}>;

export type RestartWorkstreamOnBaseArgs = Readonly<{
	workstreamId: string;
	baseBranch: string;
	mergedHeadSha: string;
	expectedRepositoryFullName: string;
	githubToken?: string | null;
}>;

export type RepositoryIdArgs = Readonly<{ repoId: string }>;

export type SetRepositoryHiddenArgs = RepositoryIdArgs & Readonly<{ hidden: boolean }>;

export type ImportRepositoryArgs = Readonly<{ source: ImportSource }>;

export type OwnerAvatarArgs = Readonly<{ owner: string }>;

export type PullRequestWorkstreamArgs = Readonly<{ workstreamId?: string }>;

export type PullRequestStatusArgs = RepositoryIdArgs &
	PullRequestWorkstreamArgs &
	Readonly<{ head: string; base?: string | null; pullRequestNumber?: number | null }>;

export type CreatePullRequestArgs = RepositoryIdArgs &
	PullRequestWorkstreamArgs &
	Readonly<{
		head: string;
		base?: string | null;
		title: string;
		body?: string | null;
		draft?: boolean;
	}>;

export type PullRequestNumberArgs = RepositoryIdArgs &
	PullRequestWorkstreamArgs &
	Readonly<{ pullRequestNumber: number }>;

export type MergePullRequestArgs = PullRequestNumberArgs &
	Readonly<{
		expectedHeadSha: string;
		mergeMethod?: string | null;
		commitTitle?: string | null;
		commitMessage?: string | null;
	}>;

export type RerunFailedChecksArgs = RepositoryIdArgs &
	PullRequestWorkstreamArgs &
	Readonly<{ runIds: readonly string[] }>;

export type PullRequestTextUpdate = Readonly<{ expected: string; next: string }>;

export type UpdatePullRequestMetadataArgs = PullRequestNumberArgs &
	Readonly<{ title?: PullRequestTextUpdate; body?: PullRequestTextUpdate }>;

export type ResolveAddressedReviewThreadsArgs = Readonly<{ workstreamId: string; runId: string }>;

export type SetSettingArgs = Readonly<{ key: string; value: string }>;

export type ShareUsageDataArgs = Readonly<{ shared: boolean }>;

export type HoldLidArgs = Readonly<{ on: boolean }>;

export type LidHoldState = Readonly<{ on: boolean; available: boolean }>;

export type StageAttachmentBytesArgs = Readonly<{
	workstreamId: string;
	fileName: string;
	base64: string;
}>;

export type StagedAttachmentArgs = Readonly<{ workstreamId: string; attachmentId: string }>;

export type AdoptAttachmentsArgs = Readonly<{
	workstreamId: string;
	attachmentIds: readonly string[];
}>;

export type ClaimDockerServiceArgs = Readonly<{
	repository: string;
	scope: string;
	workstreamId: string;
	service: string;
	owner: string;
	composeProject?: string | null;
}>;

export type RecordOwnedContainersArgs = Readonly<{
	containers: readonly StartedContainerInput[];
}>;

export type ReleaseOwnedContainerArgs = Readonly<{ containerId: string }>;

export type AppendExtensionDevelopmentLogArgs = Readonly<{ log: ExtensionDevelopmentLog }>;

export type ListExtensionWorkstreamFilesArgs = Readonly<{
	extensionId: string;
	workstreamId: string;
	glob?: string | null;
}>;

export type WriteExtensionWorkstreamFileArgs = ExtensionFileArgs & Readonly<{ contents: string }>;

export type SetSecretArgs = SecretKeyArgs & Readonly<{ value: string }>;

export type OpenExternalUrlArgs = Readonly<{ url: string }>;

export type SetClipboardTextArgs = Readonly<{ text: string; html?: string }>;

export type SetClipboardImageArgs = Readonly<{ pngDataUrl: string }>;

export type AppendRendererErrorArgs = Readonly<{ payload: RendererErrorPayload }>;

export type SetInterfaceScaleArgs = Readonly<{ scale: number }>;

export type ThemeMode = 'system' | 'light' | 'dark';

export type SetThemeModeArgs = Readonly<{ mode: ThemeMode }>;

export type WindowControl = 'close' | 'minimize' | 'maximize' | 'restore';

export type PressWindowControlArgs = Readonly<{ control: WindowControl }>;

export type PopUpMenuArgs = Readonly<{ x: number; y: number }>;

export type CloseGuardArgs = Readonly<{ armed: boolean }>;

export type UnreadChatsArgs = Readonly<{ count: number; icon: Uint8Array | null }>;

export type NotifyArgs = Readonly<{
	options: Readonly<{ title: string; body: string; opens?: NotificationTarget }>;
}>;

export type ReadWorkstreamImageArgs = Readonly<{ workstreamId: string; path: string }>;

export interface ContractCommands {
	'browser.show': { args: BrowserShowArgs; result: void };
	'browser.hide': { args: BrowserTabArgs; result: void };
	'browser.cover': { args: BrowserShowArgs; result: string | null };
	'browser.navigate': { args: BrowserNavigateArgs; result: void };
	'browser.go-back': { args: BrowserTabArgs; result: void };
	'browser.go-forward': { args: BrowserTabArgs; result: void };
	'browser.reload': { args: BrowserTabArgs; result: void };
	'browser.open-externally': { args: BrowserTabArgs; result: void };
	'browser.state': { args: BrowserTabArgs; result: BrowserState };
	'browser.snapshot': { args: BrowserTabArgs; result: string | null };
	'browser.pick-element': { args: BrowserTabArgs; result: BrowserPick | null };
	'browser.cancel-pick': { args: BrowserTabArgs; result: void };
	'browser.close': { args: BrowserTabArgs; result: void };
	'browser.resized': { args: BrowserResizedArgs; result: void };
	'browser.page-colors': { args: BrowserPageColorsArgs; result: void };
	'browser.dark-page': { args: BrowserDarkPageArgs; result: boolean };
	'browser.set-dark-page': { args: BrowserSetDarkPageArgs; result: void };
	'browser.hides-personal-data': { args: BrowserSiteArgs; result: boolean };
	'browser.set-hides-personal-data': { args: BrowserSetHidesPersonalDataArgs; result: void };
	'browser.autofill-settings': { args: undefined; result: AutofillSettings };
	'browser.save-autofill-details': { args: AutofillDetailsArgs; result: void };
	'browser.allow-autofill-offers': { args: AutofillSiteArgs; result: void };
	'browser.autofill-offer': { args: AutofillOfferArgs; result: AutofillOffer | null };
	'browser.answer-autofill-offer': { args: AutofillAnswerArgs; result: void };
	'chat.activate-session': { args: SessionIdArgs; result: void };
	'chat.agent-health': { args: undefined; result: boolean };
	'providers.install-claude-code': { args: undefined; result: void };
	'providers.update-claude-code': {
		args: ClaudeCodeUpdateArgs | undefined;
		result: ClaudeCodeUpdateCheck;
	};
	'providers.sign-in-to-claude': { args: ClaudeSignInArgs; result: ClaudeSignInOutcome };
	'providers.switch-claude-account': {
		args: ClaudeAccountArgs;
		result: ClaudeAccountSwitchOutcome;
	};
	'providers.cancel-claude-sign-in': { args: undefined; result: void };
	'providers.sign-in-to-chatgpt': { args: undefined; result: ChatGptSignInOutcome };
	'providers.cancel-chatgpt-sign-in': { args: undefined; result: void };
	'providers.sign-out-of-chatgpt': { args: undefined; result: void };
	'providers.sandbox-problem': { args: undefined; result: SandboxProblem | null };
	'providers.set-up-sandbox': { args: SandboxSetupArgs; result: SandboxSetupOutcome };
	'providers.remove-sandbox': { args: undefined; result: SandboxSetupOutcome };
	'providers.list': { args: undefined; result: ModelProviderRecord[] };
	'providers.refresh-models': { args: undefined; result: ModelProviderRecord[] };
	'providers.save-key': { args: ProviderKeyArgs; result: void };
	'providers.check-plan': { args: ProviderIdArgs; result: void };
	'providers.load-opencode-usage': { args: undefined; result: AgentPlanUsage | null };
	'providers.delete-key': { args: ProviderIdArgs; result: void };
	'chat.agent-capabilities': { args: ModelRefreshArgs; result: ProviderCapability[] };
	'chat.workstream-has-open-run': { args: WorkstreamIdArgs; result: boolean };
	'chat.workstream-has-working-run': { args: WorkstreamIdArgs; result: boolean };
	'chat.answer-question': { args: AnswerAgentQuestionArgs; result: void };
	'extensions.append-development-log': {
		args: AppendExtensionDevelopmentLogArgs;
		result: void;
	};
	'app.report-renderer-error': { args: AppendRendererErrorArgs; result: RendererErrorReceipt };
	'app.report-toast': { args: ReportToastArgs; result: RendererErrorReceipt };
	'app.recent-diagnostics': { args: RecentDiagnosticsArgs; result: DiagnosticEntry[] };
	'repositories.abort-workstream-operation': { args: WorkstreamIdArgs; result: void };
	'chat.archive-session': { args: SessionIdArgs; result: void };
	'chat.reopen-session': { args: SessionIdArgs; result: void };
	'repositories.archive-workstream': {
		args: WorkstreamIdArgs;
		result: WorkstreamRetirementReceipt;
	};
	'repositories.save-workstream-for-later': {
		args: WorkstreamIdArgs;
		result: WorkstreamRetirementReceipt;
	};
	'chat.cancel-run': { args: CancelRunArgs; result: void };
	'chat.continue-run': { args: ContinueRunArgs; result: void };
	'repositories.claim-docker-service': {
		args: ClaimDockerServiceArgs;
		result: DockerOwnershipHandshake;
	};
	'repositories.commit-workstream': { args: CommitWorkstreamArgs; result: string };
	'repositories.create-repository': { args: CreateProjectArgs; result: string };
	'repositories.create-workstream': { args: CreateWorkstreamArgs; result: string };
	'repositories.read-base-branch': { args: ReadBaseBranchArgs; result: string };
	'chat.decide-approval': {
		args: DecideAgentApprovalArgs;
		result: AgentApprovalDecisionResult;
	};
	'chat.list-permission-grants': { args: undefined; result: PermissionGrantRecord[] };
	'chat.revoke-permission-grant': { args: RevokePermissionGrantArgs; result: void };
	'repositories.delete-workstream': {
		args: WorkstreamIdArgs;
		result: WorkstreamRetirementReceipt;
	};
	'extensions.recovery-mode-enabled': { args: undefined; result: boolean };
	'chat.run-change-patch': { args: RunChangePatchArgs; result: AgentRunChangePatch };
	'chat.session-change-patch': {
		args: SessionChangePatchArgs;
		result: AgentSessionChangePatch;
	};
	'chat.session-changes': { args: SessionChangesArgs; result: AgentSessionChanges };
	'chat.known-session-changes': { args: SessionChangesArgs; result: AgentSessionChanges };
	'app.list-settings': { args: undefined; result: Record<string, string> };
	'app.usage-data': { args: undefined; result: UsageDataState };
	'app.share-usage-data': { args: ShareUsageDataArgs; result: void };
	'app.lid-hold': { args: undefined; result: LidHoldState };
	'app.count-usage-step': { args: UsageStep; result: void };
	'app.report-focus-loss': { args: FocusLossArgs; result: FocusLeftWindow | null };
	'app.hold-lid': { args: HoldLidArgs; result: boolean };
	'chat.get-or-create-session': { args: StartAgentSessionArgs; result: string };
	'repositories.workstream-change-totals': {
		args: WorkstreamBaseBranchArgs;
		result: WorktreeChangeTotals;
	};
	'repositories.workstream-diff': { args: WorkstreamDiffArgs; result: string };
	'repositories.workstream-snapshot': {
		args: WorkstreamBaseBranchArgs;
		result: WorkstreamSnapshot;
	};
	'repositories.workstream-status': { args: WorkstreamIdArgs; result: WorktreeStatus };
	'repositories.github-auth-status': { args: undefined; result: AuthStatusDto };
	'repositories.install-github-cli': { args: undefined; result: void };
	'repositories.git-setup-status': { args: undefined; result: GitSetupStatus };
	'repositories.install-git': { args: undefined; result: void };
	'repositories.github-reach': { args: undefined; result: GithubReach };
	'repositories.start-github-sign-in': { args: undefined; result: GitHubDeviceCodeDto };
	'repositories.start-github-workflow-access': { args: undefined; result: GitHubDeviceCodeDto };
	'repositories.finish-github-sign-in': { args: undefined; result: GitHubSignInOutcome };
	'repositories.cancel-github-sign-in': { args: undefined; result: void };
	'pull-requests.create': { args: CreatePullRequestArgs; result: PullRequestStatusDto };
	'repositories.connect': { args: ImportRepositoryArgs; result: RepositoryConnectionDto };
	'repositories.list-clones': { args: undefined; result: ConnectedRepositoryDto[] };
	'repositories.list-github-repositories': { args: undefined; result: GithubRepositoryDto[] };
	'repositories.list-github-organizations': { args: undefined; result: string[] };
	'repositories.create-github-repository': {
		args: CreateGithubRepositoryArgs;
		result: GithubRepositoryDto;
	};
	'pull-requests.mark-ready': {
		args: PullRequestNumberArgs;
		result: PullRequestStatusDto;
	};
	'pull-requests.reopen': { args: ReopenPullRequestArgs; result: PullRequestStatusDto };
	'pull-requests.merge': { args: MergePullRequestArgs; result: PullRequestStatusDto };
	'pull-requests.update-metadata': {
		args: UpdatePullRequestMetadataArgs;
		result: PullRequestMetadataDto;
	};
	'repositories.owner-avatar': { args: OwnerAvatarArgs; result: OwnerAvatar | null };
	'pull-requests.check-diagnostics': {
		args: PullRequestNumberArgs;
		result: CheckDiagnosticsDto;
	};
	'pull-requests.rerun-failed-checks': { args: RerunFailedChecksArgs; result: void };
	'pull-requests.review-feedback': {
		args: PullRequestNumberArgs;
		result: ReviewFeedbackDto;
	};
	'pull-requests.resolve-addressed-review-threads': {
		args: ResolveAddressedReviewThreadsArgs;
		result: AddressedReviewThreadsDto;
	};
	'pull-requests.status': { args: PullRequestStatusArgs; result: PullRequestStatusDto };
	'pull-requests.open-draft': { args: ShipWorkstreamArgs; result: ShipStateRecord };
	'pull-requests.queue-merge': { args: ShipWorkstreamArgs; result: ShipStateRecord };
	'pull-requests.button-clicked': { args: ShipButtonArgs; result: ShipStateRecord | null };
	'pull-requests.ship-states': { args: undefined; result: ShipStateRecord[] };
	'pull-requests.workstream-opened': { args: ShipWorkstreamArgs; result: null };
	'automations.list-definitions': { args: undefined; result: AutomationDefinitionRecord[] };
	'automations.save-definition': {
		args: SaveAutomationDefinitionArgs;
		result: AutomationDefinitionRecord;
	};
	'automations.delete-definition': { args: AutomationDefinitionIdArgs; result: null };
	'automations.reset-definition': {
		args: AutomationDefinitionIdArgs;
		result: AutomationDefinitionRecord;
	};
	'automations.list-runs': { args: undefined; result: AutomationRunRecord[] };
	'automations.workstream-has-running-run': { args: WorkstreamIdArgs; result: boolean };
	'automations.run': { args: RunAutomationArgs; result: AutomationRunRecord };
	'automations.confirm-run': { args: AutomationRunIdArgs; result: AutomationRunRecord };
	'automations.cancel-run': { args: AutomationRunIdArgs; result: AutomationRunRecord };
	'automations.list-suggestions': { args: undefined; result: AutomationSuggestionRecord[] };
	'automations.accept-suggestion': {
		args: AcceptAutomationSuggestionArgs;
		result: AcceptedAutomationSuggestion;
	};
	'automations.dismiss-suggestion': {
		args: AutomationSuggestionIdArgs;
		result: AutomationSuggestionRecord;
	};
	'automations.list-outputs': { args: AutomationOutputsArgs; result: AutomationOutputRecord[] };
	'automations.list-setups': { args: AutomationDefinitionIdArgs; result: AutomationSetupRecord[] };
	'automations.open-experiments': {
		args: AutomationDefinitionIdArgs;
		result: AutomationExperimentsRecord;
	};
	'automations.save-experiment': {
		args: SaveAutomationExperimentArgs;
		result: AutomationExperimentRecord;
	};
	'automations.delete-experiment': { args: AutomationExperimentIdArgs; result: null };
	'automations.run-experiment': {
		args: AutomationExperimentIdArgs;
		result: AutomationExperimentRecord;
	};
	'automations.list-agent-actions': { args: undefined; result: AgentActionRecord[] };
	'automations.list-chat-turns': { args: ListChatTurnsArgs; result: ChatTurnRecord[] };
	'automations.use-experiment': {
		args: AutomationExperimentIdArgs;
		result: AutomationDefinitionRecord;
	};
	'automations.list-decisions': { args: undefined; result: ReconcilerDecisionRecord[] };
	'automations.decide': { args: DecideArgs; result: ReconcilerDecisionRecord };
	'automations.list-timeline': { args: ListTimelineArgs; result: TimelineRecord };
	'skills.list': { args: ListSkillsArgs; result: SkillRecord[] };
	'skills.usage': { args: undefined; result: SkillUsageReport };
	'skills.switch': { args: SwitchSkillArgs; result: SkillUsageReport };
	'scratchpad.load': { args: ScratchpadArgs; result: string | null };
	'scratchpad.save': { args: SaveScratchpadArgs; result: void };
	'initiatives.list': { args: undefined; result: Initiative[] };
	'initiatives.create': { args: CreateInitiativeArgs; result: Initiative[] };
	'initiatives.update': { args: UpdateInitiativeArgs; result: Initiative[] };
	'initiatives.delete': { args: InitiativeIdArgs; result: Initiative[] };
	'initiatives.add-dependency': { args: AddInitiativeDependencyArgs; result: Initiative[] };
	'initiatives.update-dependency': { args: UpdateInitiativeDependencyArgs; result: Initiative[] };
	'initiatives.delete-dependency': { args: InitiativeIdArgs; result: Initiative[] };
	'initiatives.link-workstream': { args: LinkInitiativeWorkstreamArgs; result: Initiative[] };
	'initiatives.sync-state': { args: PlanSyncArgs; result: PlanSync };
	'initiatives.set-sync': { args: SetPlanSyncArgs; result: PlanSync };
	'initiatives.sync': { args: PlanSyncArgs; result: Initiative[] };
	'initiatives.share-requests': { args: undefined; result: ShareRequest[] };
	'initiatives.dismiss-share-request': { args: PlanSyncArgs; result: void };
	'widgets.board': { args: WidgetBoardArgs; result: WidgetBoard };
	'widgets.place': { args: PlaceWidgetArgs; result: WidgetBoard };
	'widgets.resize': { args: ResizeWidgetArgs; result: WidgetBoard };
	'widgets.remove': { args: WidgetArgs; result: WidgetBoard };
	'widgets.share': { args: ShareWidgetArgs; result: void };
	'widgets.watch': { args: WatchWidgetsArgs; result: void };
	'widgets.pin-plan': { args: PinPlanWidgetArgs; result: void };
	'widgets.connect': { args: WidgetArgs; result: void };
	'widgets.cancel-connect': { args: undefined; result: void };
	'brain.status': { args: undefined; result: BrainStatus };
	'brain.set-up': { args: SetUpBrainArgs; result: BrainStatus };
	'brain.set-sync': { args: SetBrainSyncArgs; result: BrainStatus };
	'brain.list': { args: undefined; result: BrainEntry[] };
	'brain.read': { args: ReadBrainArgs; result: BrainDocument };
	'brain.capture': { args: undefined; result: BrainCapture };
	'secrets.list-requests': { args: ListSecretRequestsArgs; result: SecretRequest[] };
	'secrets.save': { args: SaveSecretsArgs; result: void };
	'secrets.dismiss-request': { args: DismissSecretRequestArgs; result: void };
	'secrets.list': { args: undefined; result: SavedSecret[] };
	'secrets.delete': { args: DeleteSecretArgs; result: void };
	'secrets.keep': { args: KeepSecretArgs; result: KeptSecret };
	'extensions.list-listings': { args: undefined; result: MarketplaceListings };
	'extensions.get-listing': { args: ExtensionRefArgs; result: ExtensionDetail };
	'extensions.list-installed': { args: undefined; result: InstalledExtension[] };
	'extensions.install': { args: ExtensionRefArgs; result: InstalledExtension };
	'extensions.uninstall': { args: UninstallExtensionArgs; result: void };
	'extensions.switch': { args: SwitchExtensionArgs; result: InstalledExtension };
	'extensions.publishing': { args: undefined; result: Publishing };
	'extensions.publish': { args: PublishExtensionArgs; result: ExtensionListing };
	'extensions.claim-handle': { args: ClaimHandleArgs; result: ClaimHandleResult };
	'repositories.list-hidden': { args: undefined; result: string[] };
	'repositories.set-hidden': { args: SetRepositoryHiddenArgs; result: void };
	'chat.list-events': { args: ListAgentEventsArgs; result: AgentEventEnvelope[] };
	'chat.list-event-page': { args: ListAgentEventPageArgs; result: AgentEventPage };
	'chat.list-claude-plan-usage': { args: undefined; result: Record<string, unknown>[] };
	'chat.tool-output': { args: ToolOutputArgs; result: string | null };
	'chat.list-sessions': { args: WorkstreamIdArgs; result: AgentSessionSummary[] };
	'chat.list-closed-sessions': { args: WorkstreamIdArgs; result: ClosedAgentSessionSummary[] };
	'extensions.list-sources': { args: undefined; result: ExtensionSourceSnapshot[] };
	'extensions.list-workstream-files': {
		args: ListExtensionWorkstreamFilesArgs;
		result: string[];
	};
	'repositories.list-owned-docker-containers': { args: undefined; result: OwnedContainer[] };
	'repositories.list-repositories': { args: undefined; result: ProjectDto[] };
	'repositories.workstream-files': { args: WorkstreamIdArgs; result: WorkstreamFileEntry[] };
	'repositories.checkout-health': { args: WorkstreamIdArgs; result: CheckoutHealth };
	'repositories.repair-checkout': { args: WorkstreamIdArgs; result: CheckoutHealth };
	'repositories.workstream-context-media': { args: WorkstreamIdArgs; result: ContextMedia[] };
	'repositories.base-files': { args: RepositoryBaseFilesArgs; result: string[] };
	'repositories.list-workstreams': { args: undefined; result: WorkstreamDto[] };
	'repositories.list-archived-workstreams': {
		args: undefined;
		result: ArchivedWorkstreamDto[];
	};
	'repositories.open-workstream-in-editor': { args: WorkstreamIdArgs; result: void };
	'app.shutdown-impact': { args: undefined; result: ShutdownImpact };
	'chat.pick-and-stage-attachments': {
		args: WorkstreamIdArgs;
		result: StagedAgentAttachment[];
	};
	'repositories.pick-folder': { args: undefined; result: string | null };
	'repositories.checkouts-folder': { args: undefined; result: CheckoutsFolder };
	'repositories.choose-checkouts-folder': { args: undefined; result: CheckoutsFolder };
	'repositories.keep-checkouts-folder': { args: undefined; result: CheckoutsFolder };
	'repositories.provision-dependencies': {
		args: WorkstreamIdArgs;
		result: InstallOutcomeResult;
	};
	'repositories.pull-workstream': { args: PullWorkstreamArgs; result: string };
	'repositories.count-behind-base': { args: PullWorkstreamArgs; result: number };
	'repositories.push-workstream': { args: PushWorkstreamArgs; result: string };
	'repositories.restart-workstream-on-base': { args: RestartWorkstreamOnBaseArgs; result: string };
	'extensions.read-repository-file': { args: ExtensionFileArgs; result: string };
	'extensions.read-workstream-file': { args: ExtensionFileArgs; result: string };
	'chat.read-staged-attachment': {
		args: StagedAttachmentArgs;
		result: StagedAgentAttachmentBytes;
	};
	'repositories.read-workstream-image': {
		args: ReadWorkstreamImageArgs;
		result: WorkstreamImageRead;
	};
	'repositories.record-owned-docker-containers': { args: RecordOwnedContainersArgs; result: void };
	'chat.redo-checkpoint-restore': {
		args: RedoCheckpointRestoreArgs;
		result: CheckpointRestoreRedoResult;
	};
	'chat.refresh-session-status': { args: SessionIdArgs; result: void };
	'chat.authorize-mcp-server': { args: McpServerArgs; result: McpAuthorization };
	'chat.reconnect-mcp-server': { args: McpServerArgs; result: void };
	'chat.watch-mcp-servers': { args: WatchMcpServersArgs; result: McpServerList };
	'chat.turned-off-mcp-servers': { args: undefined; result: readonly string[] };
	'chat.switch-mcp-server': { args: SwitchMcpServerArgs; result: readonly string[] };
	'chat.cancel-mcp-sign-in': { args: McpServerNameArgs; result: void };
	'repositories.release-owned-docker-container': { args: ReleaseOwnedContainerArgs; result: void };
	'repositories.remove': { args: RepositoryIdArgs; result: void };
	'chat.remove-staged-attachment': { args: StagedAttachmentArgs; result: void };
	'chat.reset-workstream-runs': { args: WorkstreamIdArgs; result: number };
	'chat.restart-agent': { args: undefined; result: void };
	'chat.restore-checkpoint': {
		args: RestoreCheckpointArgs;
		result: RestoreCheckpointResult;
	};
	'repositories.restore-workstream': { args: WorkstreamIdArgs; result: void };
	'repositories.reveal-workstream': { args: WorkstreamIdArgs; result: void };
	'repositories.rename-workstream': { args: RenameWorkstreamArgs; result: void };
	'repositories.sync-workstream-base': {
		args: WorkstreamIdArgs;
		result: WorkstreamBaseSyncOutcome;
	};
	'repositories.list-own-pull-requests': { args: RepositoryIdArgs; result: OwnPullRequestDto[] };
	'repositories.continue-own-pull-request': {
		args: RepositoryIdArgs & Readonly<{ head: string }>;
		result: string;
	};
	'chat.send-prompt': { args: SendAgentPromptArgs; result: string };
	'app.set-setting': { args: SetSettingArgs; result: void };
	'app.shutdown-gracefully': { args: undefined; result: ShutdownOutcome };
	'chat.stage-attachment-bytes': {
		args: StageAttachmentBytesArgs;
		result: StagedAgentAttachment;
	};
	'chat.adopt-attachments': {
		args: AdoptAttachmentsArgs;
		result: AdoptedAgentAttachment[];
	};
	'chat.renew-staged-attachments': { args: AdoptAttachmentsArgs; result: void };
	'chat.stage-fork-transcript': {
		args: StageForkTranscriptArgs;
		result: StagedAgentAttachment;
	};
	'chat.stop-background-task': { args: StopBackgroundTaskArgs; result: void };
	'chat.run-shell-command': { args: RunShellCommandArgs; result: ShellRun };
	'chat.shell-runs': { args: undefined; result: ShellRun[] };
	'chat.write-shell-input': { args: ShellInputArgs; result: void };
	'chat.stop-shell-run': { args: ShellRunArgs; result: void };
	'chat.dismiss-shell-run': { args: ShellRunArgs; result: void };
	'chat.start-session': { args: StartAgentSessionArgs; result: string };
	'extensions.stat-workstream-file': {
		args: ExtensionFileArgs;
		result: ExtensionFileStat | null;
	};
	'extensions.write-workstream-file': {
		args: WriteExtensionWorkstreamFileArgs;
		result: void;
	};
	'app.copy-text': { args: SetClipboardTextArgs; result: void };
	'app.copy-image': { args: SetClipboardImageArgs; result: void };
	'app.focus-window': { args: undefined; result: void };
	'app.runtime-identity': { args: undefined; result: DesktopRuntimeIdentity };
	'app.delete-secret': { args: SecretKeyArgs; result: void };
	'app.get-secret': { args: SecretKeyArgs; result: string | null };
	'app.set-secret': { args: SetSecretArgs; result: void };
	'app.open-external-url': { args: OpenExternalUrlArgs; result: void };
	'app.problem-report': { args: undefined; result: ProblemReport };
	'app.report-problem': { args: ReportProblemArgs; result: FiledProblem };
	'app.notification-permission-granted': { args: undefined; result: boolean | null };
	'app.notify': { args: NotifyArgs; result: void };
	'app.take-notification-target': { args: undefined; result: NotificationTarget | null };
	'app.take-menu-command': {
		args: undefined;
		result: MenuCommandChosen | null;
	};
	'app.request-notification-permission': {
		args: undefined;
		result: NotificationPermissionResult;
	};
	'app.close-guard': { args: CloseGuardArgs; result: void };
	'app.unread-chats': { args: UnreadChatsArgs; result: void };
	'app.destroy-window': { args: undefined; result: void };
	'app.logical-viewport': { args: undefined; result: LogicalViewport };
	'app.full-screen': { args: undefined; result: boolean };
	'app.interface-scale': { args: SetInterfaceScaleArgs; result: void };
	'app.theme-mode': { args: SetThemeModeArgs; result: void };
	'app.window-controls': { args: undefined; result: WindowControlsState };
	'app.press-window-control': { args: PressWindowControlArgs; result: void };
	'app.pop-up-menu': { args: PopUpMenuArgs; result: void };
	'app.runtime-info': { args: undefined; result: RuntimeInfo };
	'app.streaming': { args: undefined; result: boolean };
	'app.update-status': { args: undefined; result: UpdateStatus };
	'app.check-for-updates': { args: undefined; result: void };
	'app.restart-to-update': { args: undefined; result: void };
	'app.relaunch': { args: undefined; result: void };
	'stats.activity': { args: undefined; result: ActivityStats };
	'stats.trimmed-output': { args: undefined; result: TrimmedOutput | null };
	'stats.resources': { args: undefined; result: ResourceHistory };
	'stats.resource-breakdown': { args: undefined; result: readonly ResourceKindBreakdown[] };
	'stats.workstream-running': { args: undefined; result: readonly WorkstreamRunning[] };
	'stats.stop-running': { args: StopRunningArgs; result: void };
	'stats.share-card': { args: undefined; result: ShareCard };
	'stats.moments': { args: undefined; result: RecentMoments | null };
	'stats.profile': { args: undefined; result: ProfileState };
	'stats.sign-in': { args: undefined; result: ProfileState };
	'stats.cancel-sign-in': { args: undefined; result: ProfileState };
	'stats.publish': { args: PublishStatsArgs; result: PublishStatsResult };
	'stats.unpublish': { args: undefined; result: ProfileState };
	'stats.sign-out': { args: undefined; result: ProfileState };
	'stats.pick-repositories': { args: PickRepositoriesArgs; result: ProfileState };
	'stats.public-repositories': { args: undefined; result: readonly PublicRepository[] };
	'stats.projects': { args: undefined; result: BestboyProjects };
	'stats.set-project': { args: SetProjectArgs; result: BestboyProjects };
	'stats.record-frames': { args: RecordFramesArgs; result: void };
	'sounds.list': { args: undefined; result: CustomSound[] };
	'sounds.read': { args: SoundIdArgs; result: SoundBytes };
	'sounds.add': { args: AddSoundArgs; result: CustomSound };
	'sounds.remove': { args: SoundIdArgs; result: void };
	'sounds.pick-file': { args: undefined; result: PickedSound | null };
	'sounds.ask-microphone': { args: undefined; result: boolean };
	'sounds.open-microphone-settings': { args: undefined; result: void };
}

export type CommandName = keyof ContractCommands;

export type CommandArgs<Name extends CommandName> = ContractCommands[Name]['args'];

export type CommandResult<Name extends CommandName> = ContractCommands[Name]['result'];

export const COMMAND_NAMES: readonly CommandName[] = [
	'browser.show',
	'browser.hide',
	'browser.cover',
	'browser.navigate',
	'browser.go-back',
	'browser.go-forward',
	'browser.reload',
	'browser.open-externally',
	'browser.state',
	'browser.snapshot',
	'browser.pick-element',
	'browser.cancel-pick',
	'browser.close',
	'browser.resized',
	'browser.page-colors',
	'browser.dark-page',
	'browser.set-dark-page',
	'browser.hides-personal-data',
	'browser.set-hides-personal-data',
	'browser.autofill-settings',
	'browser.save-autofill-details',
	'browser.allow-autofill-offers',
	'browser.autofill-offer',
	'browser.answer-autofill-offer',
	'app.copy-text',
	'app.copy-image',
	'chat.activate-session',
	'chat.adopt-attachments',
	'chat.agent-health',
	'providers.install-claude-code',
	'providers.update-claude-code',
	'providers.sign-in-to-claude',
	'providers.switch-claude-account',
	'providers.cancel-claude-sign-in',
	'providers.sign-in-to-chatgpt',
	'providers.cancel-chatgpt-sign-in',
	'providers.sign-out-of-chatgpt',
	'providers.sandbox-problem',
	'providers.set-up-sandbox',
	'providers.remove-sandbox',
	'providers.list',
	'providers.refresh-models',
	'providers.save-key',
	'providers.check-plan',
	'providers.load-opencode-usage',
	'providers.delete-key',
	'chat.agent-capabilities',
	'chat.workstream-has-open-run',
	'chat.workstream-has-working-run',
	'chat.answer-question',
	'extensions.append-development-log',
	'app.report-renderer-error',
	'app.report-toast',
	'app.recent-diagnostics',
	'repositories.abort-workstream-operation',
	'chat.archive-session',
	'chat.reopen-session',
	'repositories.archive-workstream',
	'repositories.save-workstream-for-later',
	'chat.cancel-run',
	'chat.continue-run',
	'repositories.claim-docker-service',
	'repositories.commit-workstream',
	'repositories.create-repository',
	'repositories.create-workstream',
	'repositories.read-base-branch',
	'chat.decide-approval',
	'chat.list-permission-grants',
	'chat.revoke-permission-grant',
	'repositories.delete-workstream',
	'extensions.recovery-mode-enabled',
	'chat.run-change-patch',
	'chat.session-change-patch',
	'chat.session-changes',
	'chat.known-session-changes',
	'app.list-settings',
	'app.usage-data',
	'app.share-usage-data',
	'app.lid-hold',
	'app.count-usage-step',
	'app.report-focus-loss',
	'app.hold-lid',
	'chat.get-or-create-session',
	'repositories.workstream-change-totals',
	'repositories.workstream-diff',
	'repositories.workstream-snapshot',
	'repositories.workstream-status',
	'repositories.github-auth-status',
	'repositories.install-github-cli',
	'repositories.git-setup-status',
	'repositories.install-git',
	'repositories.github-reach',
	'repositories.start-github-sign-in',
	'repositories.start-github-workflow-access',
	'repositories.finish-github-sign-in',
	'repositories.cancel-github-sign-in',
	'pull-requests.create',
	'repositories.connect',
	'repositories.list-clones',
	'repositories.list-github-repositories',
	'repositories.list-github-organizations',
	'repositories.create-github-repository',
	'pull-requests.mark-ready',
	'pull-requests.reopen',
	'pull-requests.merge',
	'pull-requests.update-metadata',
	'repositories.owner-avatar',
	'pull-requests.check-diagnostics',
	'pull-requests.rerun-failed-checks',
	'pull-requests.review-feedback',
	'pull-requests.resolve-addressed-review-threads',
	'pull-requests.status',
	'pull-requests.open-draft',
	'pull-requests.queue-merge',
	'pull-requests.button-clicked',
	'pull-requests.ship-states',
	'pull-requests.workstream-opened',
	'automations.list-definitions',
	'automations.save-definition',
	'automations.delete-definition',
	'automations.reset-definition',
	'automations.list-runs',
	'automations.workstream-has-running-run',
	'automations.run',
	'automations.confirm-run',
	'automations.cancel-run',
	'automations.list-suggestions',
	'automations.accept-suggestion',
	'automations.dismiss-suggestion',
	'automations.list-outputs',
	'automations.list-setups',
	'automations.open-experiments',
	'automations.save-experiment',
	'automations.delete-experiment',
	'automations.run-experiment',
	'automations.use-experiment',
	'automations.list-agent-actions',
	'automations.list-chat-turns',
	'automations.list-decisions',
	'automations.decide',
	'automations.list-timeline',
	'skills.list',
	'skills.usage',
	'skills.switch',
	'scratchpad.load',
	'scratchpad.save',
	'initiatives.list',
	'initiatives.create',
	'initiatives.update',
	'initiatives.delete',
	'initiatives.add-dependency',
	'initiatives.update-dependency',
	'initiatives.delete-dependency',
	'initiatives.link-workstream',
	'initiatives.sync-state',
	'initiatives.set-sync',
	'initiatives.sync',
	'initiatives.share-requests',
	'initiatives.dismiss-share-request',
	'widgets.board',
	'widgets.place',
	'widgets.resize',
	'widgets.remove',
	'widgets.share',
	'widgets.watch',
	'widgets.pin-plan',
	'widgets.connect',
	'widgets.cancel-connect',
	'brain.status',
	'brain.set-up',
	'brain.set-sync',
	'brain.list',
	'brain.read',
	'brain.capture',
	'secrets.list-requests',
	'secrets.save',
	'secrets.dismiss-request',
	'secrets.list',
	'secrets.delete',
	'secrets.keep',
	'extensions.list-listings',
	'extensions.get-listing',
	'extensions.list-installed',
	'extensions.install',
	'extensions.uninstall',
	'extensions.switch',
	'extensions.publishing',
	'extensions.publish',
	'extensions.claim-handle',
	'repositories.list-hidden',
	'repositories.set-hidden',
	'chat.list-events',
	'chat.list-event-page',
	'chat.list-claude-plan-usage',
	'chat.tool-output',
	'chat.list-sessions',
	'chat.list-closed-sessions',
	'extensions.list-sources',
	'extensions.list-workstream-files',
	'repositories.list-owned-docker-containers',
	'repositories.list-repositories',
	'repositories.workstream-files',
	'repositories.checkout-health',
	'repositories.repair-checkout',
	'repositories.workstream-context-media',
	'repositories.base-files',
	'repositories.list-workstreams',
	'repositories.list-archived-workstreams',
	'repositories.open-workstream-in-editor',
	'app.shutdown-impact',
	'chat.pick-and-stage-attachments',
	'repositories.pick-folder',
	'repositories.checkouts-folder',
	'repositories.choose-checkouts-folder',
	'repositories.keep-checkouts-folder',
	'repositories.provision-dependencies',
	'repositories.pull-workstream',
	'repositories.count-behind-base',
	'repositories.push-workstream',
	'repositories.restart-workstream-on-base',
	'extensions.read-repository-file',
	'extensions.read-workstream-file',
	'chat.read-staged-attachment',
	'repositories.read-workstream-image',
	'repositories.record-owned-docker-containers',
	'chat.redo-checkpoint-restore',
	'chat.refresh-session-status',
	'chat.authorize-mcp-server',
	'chat.reconnect-mcp-server',
	'chat.watch-mcp-servers',
	'chat.turned-off-mcp-servers',
	'chat.switch-mcp-server',
	'chat.cancel-mcp-sign-in',
	'repositories.release-owned-docker-container',
	'repositories.remove',
	'chat.remove-staged-attachment',
	'chat.renew-staged-attachments',
	'chat.reset-workstream-runs',
	'chat.restart-agent',
	'chat.restore-checkpoint',
	'repositories.restore-workstream',
	'repositories.reveal-workstream',
	'repositories.rename-workstream',
	'repositories.sync-workstream-base',
	'repositories.list-own-pull-requests',
	'repositories.continue-own-pull-request',
	'chat.send-prompt',
	'app.set-setting',
	'app.shutdown-gracefully',
	'chat.stage-attachment-bytes',
	'chat.stage-fork-transcript',
	'chat.start-session',
	'chat.stop-background-task',
	'chat.run-shell-command',
	'chat.shell-runs',
	'chat.write-shell-input',
	'chat.stop-shell-run',
	'chat.dismiss-shell-run',
	'extensions.stat-workstream-file',
	'extensions.write-workstream-file',
	'app.focus-window',
	'app.runtime-identity',
	'app.delete-secret',
	'app.get-secret',
	'app.set-secret',
	'app.open-external-url',
	'app.problem-report',
	'app.report-problem',
	'app.notification-permission-granted',
	'app.notify',
	'app.take-notification-target',
	'app.take-menu-command',
	'app.request-notification-permission',
	'app.close-guard',
	'app.unread-chats',
	'app.destroy-window',
	'app.logical-viewport',
	'app.full-screen',
	'app.interface-scale',
	'app.theme-mode',
	'app.window-controls',
	'app.press-window-control',
	'app.pop-up-menu',
	'app.runtime-info',
	'app.streaming',
	'app.update-status',
	'app.check-for-updates',
	'app.restart-to-update',
	'app.relaunch',
	'stats.activity',
	'stats.trimmed-output',
	'stats.resources',
	'stats.resource-breakdown',
	'stats.workstream-running',
	'stats.stop-running',
	'stats.share-card',
	'stats.moments',
	'stats.profile',
	'stats.sign-in',
	'stats.cancel-sign-in',
	'stats.publish',
	'stats.unpublish',
	'stats.sign-out',
	'stats.pick-repositories',
	'stats.public-repositories',
	'stats.projects',
	'stats.set-project',
	'stats.record-frames',
	'sounds.list',
	'sounds.read',
	'sounds.add',
	'sounds.remove',
	'sounds.pick-file',
	'sounds.ask-microphone',
	'sounds.open-microphone-settings',
];
