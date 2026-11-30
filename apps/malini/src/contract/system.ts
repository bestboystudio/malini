export interface DesktopRuntimeIdentity {
	productName: string;
	bundleIdentifier: string;
	version: string;
	buildProfile: 'debug' | 'release';
	pid: number;
	executablePath: string;
	executableFingerprint: string;
	appDataRoot: string;
}

export const RENDERER_ERROR_SOURCES = [
	'window-error',
	'unhandled-rejection',
	'console-error',
	'caught',
] as const;

export type RendererErrorSource = (typeof RENDERER_ERROR_SOURCES)[number];

export interface RendererErrorDetail {
	name: string;
	message: string;
	stack: string | null;
}

export interface RendererErrorPayload {
	schemaVersion: 1;
	occurredAt: string;
	source: RendererErrorSource;
	route: string;
	error: RendererErrorDetail;
}

export interface RendererErrorReceipt {
	path: string;
	persistedAt: string;
	sizeBytes: number;
	rotated: boolean;
}

export type NotificationPermissionResult = 'granted' | 'denied' | 'prompt';

export type UsageReportAge = 'day_1' | 'week_1' | 'month_1' | 'later';

export interface UsageReport {
	day: string;
	started: number;
	prompts: number;
	merged: number;
	archived: number;
	turns: number | null;
	minutes: number | null;
	age: UsageReportAge;
}

export interface UsageDataState {
	doNotTrack: boolean;
	report: UsageReport | null;
}

const GITHUB_VIEWS = [
	'list',
	'empty',
	'list_failed',
	'code',
	'sign_in',
	'install_failed',
	'unknown',
] as const;

export const USAGE_STEPS = {
	picked: ['github', 'folder', 'new', 'more'],
	github_view: GITHUB_VIEWS,
	github_back: ['loading', ...GITHUB_VIEWS],
	prompt_sent: [
		'none',
		'setup',
		'claude_code',
		'git',
		'claude_sign_in',
		'chatgpt_sign_in',
		'chatgpt_model',
		'key',
	],
	composer_focus_lost: [
		'moved_to_field',
		'moved_to_control',
		'moved_to_dialog',
		'moved_to_frame',
		'dropped_inert',
		'dropped_hidden',
		'dropped_read_only',
		'dropped_removed',
		'dropped',
	],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export const FOCUS_THIEVES = ['still', 'view', 'none', 'app'] as const;

export type FocusThief = (typeof FOCUS_THIEVES)[number];

export const VIEW_CHANGES = [
	'still_added',
	'still_shot',
	'still_removed',
	'view_front',
	'view_back',
	'view_shown',
	'view_hidden',
	'view_removed',
	'view_closed',
] as const;

export type ViewChange = (typeof VIEW_CHANGES)[number];

export type FocusLossArgs = Readonly<{ blurredAt: number; userMayHaveLeft: boolean }>;

export type FocusLeftWindow = Readonly<{
	cause: `window_to_${FocusThief}`;
	after: Readonly<{ change: ViewChange; ms: number }> | null;
}>;

export type UsageStepName = keyof typeof USAGE_STEPS;

export type UsageStepValue<Step extends UsageStepName> = (typeof USAGE_STEPS)[Step][number];

export type UsageStep = {
	[Step in UsageStepName]: Readonly<{ step: Step; value: UsageStepValue<Step> }>;
}[UsageStepName];

export interface ProblemReport {
	repository: string;
	system: string;
	journey: string;
	lastError: string | null;
}

export type ReportProblemArgs = Readonly<{ text: string; facts: readonly string[] }>;

export interface FiledProblem {
	number: number;
	url: string;
}

export interface LogicalViewport {
	width: number;
	height: number;
}

export type ContainerOwner = 'workstream' | 'shared' | 'extension';

export type OwnershipEvidence = 'label' | 'record' | 'label-and-record';

export interface ComposeLabelOverlay {
	path: string;
	labels: Record<string, string>;
}

export interface DockerOwnershipHandshake {
	bundleIdentifier: string;
	appInstanceId: string;
	composeProject: string;
	overlay: ComposeLabelOverlay;
	composeFiles: string[];
}

export interface StartedContainerInput {
	containerId: string;
	containerName: string;
	workstreamId?: string | null;
	composeProject: string;
	service: string;
	owner: string;
	cwd: string;
}

export interface OwnedContainer {
	containerId: string;
	containerName: string;
	state: string;
	bundleIdentifier: string;
	appInstanceId: string | null;
	workstreamId: string | null;
	composeProject: string | null;
	service: string | null;
	owner: ContainerOwner | null;
	cwd: string | null;
	startedAt: string | null;
	appPid: number | null;
	evidence: OwnershipEvidence;
	startedByThisInstance: boolean;
}

export type InstallSkipReason = 'already-installed' | 'no-manifest' | 'unrecognized-project';

export type InstallStatus = 'running' | 'succeeded' | 'failed' | 'skipped' | 'aborted';

export type InstallOutcomeStatus =
	'skipped' | 'already-running' | 'succeeded' | 'failed' | 'aborted';

export interface InstallOutcomeResult {
	status: InstallOutcomeStatus;
	command?: string;
	reason?: InstallSkipReason;
	detail?: string;
}

export interface ShutdownImpact {
	agentRuns: number;
	containers: number;
}

export interface ShutdownUnfinishedContainer {
	containerId: string;
	containerName: string;
	composeProject: string | null;
	reason: string;
}

export interface ShutdownOutcome {
	containersRemoved: string[];
	containersUnfinished: ShutdownUnfinishedContainer[];
	networksRemoved: string[];
	agentRunsClosed: number;
	timedOut: boolean;
	alreadyReclaimed: boolean;
	durationMs: number;
	errors: string[];
}

export type ExtensionFileKind = 'file' | 'directory';

export interface ExtensionFileStat {
	kind: ExtensionFileKind;
	size: number;
}

export interface ExtensionSourceSnapshot {
	id: string;
	sourceKind: 'local';
	sourcePath: string;
	enabled: boolean;
	watch: boolean;
	manifestJson: string;
	entrypointSource: string;
	fingerprint: string;
	reloadSequence: number;
	loadError: string | null;
}

export interface ExtensionDevelopmentLog {
	timestamp: string;
	level: string;
	extensionId: string | null;
	event: string;
	message: string;
}
