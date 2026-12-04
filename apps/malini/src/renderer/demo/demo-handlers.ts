import type {
	AgentReasoningEffort,
	AgentSessionChanges,
	ProviderCapability,
} from '$contract/agent';
import type { ExtensionListing, InstalledExtension } from '$contract/marketplace';
import type { ScratchpadSync } from '$contract/scratchpad';
import type { VideoChapter } from '$contract/workstream-images';
import type {
	CheckoutHealth,
	ConnectedRepositoryDto,
	GithubRepositoryDto,
	ImportSource,
	OwnerAvatar,
	ProjectDto,
	PullRequestStatusDto,
	RepositoryConnectionDto,
	WorkstreamImageRead,
} from '$contract/repositories';
import { DEMO_REFUSAL, type DemoEmit, type DemoHandlers } from './demo-bridge';
import { browserHandlers } from './demo-browser';
import { widgetHandlers } from './demo-widgets';
import { demoMediaUrl } from './demo-media';
import { DEMO_PLAY } from './demo-play';
import { DEMO_DAY, filesOf, OWNER, PROJECTS } from './demo-data';
import {
	archivedWorkstreams,
	archiveWorkstream,
	cancelRun,
	clickShipButton,
	createWorkstream,
	mergedPullRequest,
	playDocsScenes,
	pullRequestUrl,
	rename as renameWorkstream,
	sendPrompt,
	sessionSummaries,
	shipOf,
	startSession,
	shipStates,
	transcript,
	workstreamOf,
	workstreams,
} from './demo-live';

const NOW = `${DEMO_DAY}T10:45:00.000Z`;
const VIDEO_CHAPTERS: Readonly<Record<string, readonly VideoChapter[]>> = {
	'grip-captions.mp4': [
		{ start: 0, title: 'Launch day' },
		{ start: 2, title: 'Changelog' },
		{ start: 4, title: 'Demo video' },
		{ start: 7, title: 'Pricing page' },
		{ start: 9.5, title: 'Go live' },
	],
};
const HEALTHY_CHECKOUT: CheckoutHealth = {
	state: 'healthy',
	finding: null,
	repairable: false,
	said: null,
	restored: null,
};

const DEMO_EXTENSIONS: readonly ExtensionListing[] = [
	{
		publisher: 'acme',
		name: 'postgres',
		displayName: 'Postgres',
		description: 'Agents read your schema and run read-only queries.',
		version: '1.2.0',
		publishedOn: DEMO_DAY,
		repository: null,
		mcpServers: [{ name: 'postgres', url: 'https://mcp.acme.dev/postgres' }],
		skills: ['query-plans'],
	},
	{
		publisher: 'acme',
		name: 'release-notes',
		displayName: 'Release notes',
		description: 'Writes release notes from the pull requests a merge brings in.',
		version: '0.4.1',
		publishedOn: DEMO_DAY,
		repository: null,
		mcpServers: [],
		skills: ['release-notes'],
	},
];

function demoExtension(publisher: string, name: string): ExtensionListing {
	const listing = DEMO_EXTENSIONS.find(
		(extension) => extension.publisher === publisher && extension.name === name,
	);
	if (!listing) throw new Error(`${publisher}/${name} is not in the marketplace.`);
	return listing;
}

function installedDemoExtension(listing: ExtensionListing): InstalledExtension {
	const { publishedOn: _publishedOn, ...installed } = listing;
	return { ...installed, enabled: true, withdrawn: false, installedAt: NOW };
}

async function readImage(path: string): Promise<WorkstreamImageRead> {
	const url = demoMediaUrl(path);
	if (!url) return { status: 'missing' };
	const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
	return {
		status: 'ready',
		bytes: { mediaType: path.endsWith('.mp4') ? 'video/mp4' : 'image/webp', data },
	};
}

async function ownerAvatar(): Promise<OwnerAvatar | null> {
	const url = demoMediaUrl(`${OWNER}.webp`);
	if (!url) return null;
	const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
	return { mediaType: 'image/webp', base64: btoa(String.fromCharCode(...bytes)) };
}

const GITHUB_REPOSITORIES: GithubRepositoryDto[] = PROJECTS.map((project) => ({
	fullName: `${OWNER}/${project.name}`,
	description: null,
	cloneUrl: project.remoteUrl ?? '',
	private: false,
	pushedAt: null,
}));

const EFFORTS: AgentReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

const CLAUDE: ProviderCapability = {
	state: 'ready',
	installed: true,
	authenticated: true,
	version: '2.4.0',
	account: { plan: 'Max' },
	models: [
		{ id: 'opus', label: 'Opus 5.5', description: '', efforts: EFFORTS },
		{ id: 'fable', label: 'Fable 5.2', description: '', efforts: EFFORTS },
		{ id: 'sonnet', label: 'Sonnet 5.5', description: '', efforts: EFFORTS },
		{ id: 'haiku', label: 'Haiku 5.5', description: '', efforts: EFFORTS },
	],
	defaultModel: 'opus',
	message: '',
};

const CLAUDE_MISSING: ProviderCapability = {
	...CLAUDE,
	state: 'missing',
	installed: false,
	authenticated: null,
	version: null,
	account: null,
};

const CLAUDE_CODE_BYTES = 320_000_000;
const CLAUDE_CODE_INSTALL_MS = 40_000;
const CLAUDE_CODE_INSTALL_TICKS = 80;
const GITHUB_SIGN_IN_MS = 3_000;

type FirstRunState = {
	claudeCodeInstalled: boolean;
	signedIn: boolean;
	signInAttempt: number;
	connected: ProjectDto[];
	settings: Record<string, string>;
};

const firstRun: FirstRunState = {
	claudeCodeInstalled: false,
	signedIn: false,
	signInAttempt: 0,
	connected: [],
	settings: {},
};

function installClaudeCode(emit: DemoEmit): Promise<void> {
	return new Promise((resolve) => {
		let tick = 0;
		const timer = setInterval(() => {
			tick += 1;
			emit('providers:claude-code-install-progress', {
				received: Math.round((CLAUDE_CODE_BYTES * tick) / CLAUDE_CODE_INSTALL_TICKS),
				total: CLAUDE_CODE_BYTES,
			});
			if (tick < CLAUDE_CODE_INSTALL_TICKS) return;
			clearInterval(timer);
			firstRun.claudeCodeInstalled = true;
			resolve();
		}, CLAUDE_CODE_INSTALL_MS / CLAUDE_CODE_INSTALL_TICKS);
	});
}

async function finishGithubSignIn(): Promise<'signed-in' | 'cancelled'> {
	const attempt = firstRun.signInAttempt;
	await new Promise((resolve) => setTimeout(resolve, GITHUB_SIGN_IN_MS));
	if (attempt !== firstRun.signInAttempt) return 'cancelled';
	firstRun.signedIn = true;
	return 'signed-in';
}

function connectedRepository(project: ProjectDto): ConnectedRepositoryDto {
	return {
		id: `repo-${project.name}`,
		fullName: `${OWNER}/${project.name}`,
		defaultBranch: project.defaultBranch,
		localPath: null,
		remoteUrl: project.remoteUrl ?? null,
		createdAt: project.createdAt,
	};
}

function connect(source: ImportSource): RepositoryConnectionDto {
	const project = PROJECTS.find((candidate) => candidate.remoteUrl === source.url);
	if (!project) throw new Error(DEMO_REFUSAL);
	if (!firstRun.connected.includes(project)) firstRun.connected.push(project);
	return { repository: connectedRepository(project), created: false };
}

const firstRunHandlers = (emit: DemoEmit): DemoHandlers => ({
	'app.list-settings': () => ({ ...firstRun.settings }),
	'app.set-setting': ({ key, value }) => {
		firstRun.settings[key] = value;
	},
	'app.usage-data': () => ({ doNotTrack: false, report: null }),
	'app.count-usage-step': () => undefined,
	'app.report-focus-loss': () => null,
	'app.copy-text': () => undefined,
	'app.open-external-url': () => undefined,
	'chat.agent-capabilities': () => [firstRun.claudeCodeInstalled ? CLAUDE : CLAUDE_MISSING],
	'providers.install-claude-code': () => installClaudeCode(emit),
	'repositories.github-auth-status': () => ({
		authenticated: firstRun.signedIn,
		installed: true,
		login: firstRun.signedIn ? 'you' : null,
		host: 'github.com',
		message: null,
	}),
	'repositories.start-github-sign-in': () => ({
		userCode: 'B0E5-7A11',
		verificationUri: 'https://github.com/login/device',
	}),
	'repositories.finish-github-sign-in': finishGithubSignIn,
	'repositories.cancel-github-sign-in': () => {
		firstRun.signInAttempt += 1;
	},
	'repositories.list-repositories': () => firstRun.connected,
	'repositories.list-clones': () => firstRun.connected.map(connectedRepository),
	'repositories.connect': ({ source }) => connect(source),
	'repositories.list-archived-workstreams': () => archivedWorkstreams(),
	'repositories.archive-workstream': ({ workstreamId }) => {
		archiveWorkstream(emit, workstreamId);
		return { savedWork: null };
	},
});

function sessionChanges(workstreamId: string, id: string): AgentSessionChanges {
	const workstream = workstreamOf(workstreamId);
	const runIds = workstream?.runs.map((run) => run.id) ?? [];
	const files = (workstream?.files ?? []).map((file) => ({ ...file, isBinary: false }));
	return {
		sessionId: id,
		runs: (workstream?.runs ?? []).map((run) => ({
			runId: run.id,
			beforeCommit: 'base',
			afterCommit: 'head',
			files,
			capturedAt: NOW,
		})),
		files: files.map((file) => ({ ...file, runIds })),
		beforeCommit: 'base',
		afterCommit: 'head',
		capturedAt: NOW,
	};
}

function pullRequestStatus(workstreamId: string): PullRequestStatusDto {
	const workstream = workstreamOf(workstreamId);
	const ship = shipOf(workstreamId);
	const landed = mergedPullRequest(workstreamId);
	const number = landed ?? ship?.pullRequestNumber ?? null;
	return {
		state: landed !== null ? 'merged' : number === null ? 'not_open' : 'open',
		number,
		url: number === null ? null : pullRequestUrl(workstreamId, number),
		title: workstream?.name ?? null,
		draft: ship?.phase === 'draft',
		headRef: workstream?.branch ?? '',
		baseRef: 'main',
		headSha: null,
		includesLocalHead: true,
		mergeable: true,
		mergeableState: 'clean',
		behindBase: 0,
		checksState: ship?.phase === 'queued' ? 'pending' : 'success',
		checks: [],
		viewerCanMerge: true,
		allowedMergeMethods: ['squash'],
		defaultMergeMethod: 'squash',
		reviewDecision: null,
		unresolvedReviewThreadCount: 0,
		updatedAt: NOW,
	};
}

function scratchpadSync(repositoryFullName: string): ScratchpadSync {
	return {
		repositoryFullName,
		enabled: false,
		home: null,
		syncedAt: null,
		error: null,
		people: [],
		waitingFor: null,
		requestedBy: [],
	};
}

function totals(workstreamId: string): { additions: number; deletions: number; files: number } {
	const files = workstreamOf(workstreamId)?.files ?? [];
	return {
		additions: files.reduce((sum, file) => sum + file.additions, 0),
		deletions: files.reduce((sum, file) => sum + file.deletions, 0),
		files: files.length,
	};
}

export const demoHandlers = (emit: DemoEmit): DemoHandlers => {
	playDocsScenes(emit);
	return DEMO_PLAY === 'first-run'
		? { ...demoHandlersFor(emit), ...firstRunHandlers(emit) }
		: demoHandlersFor(emit);
};

const demoHandlersFor = (emit: DemoEmit): DemoHandlers => ({
	...browserHandlers(emit),
	...widgetHandlers(emit),
	'app.take-notification-target': () => null,
	'app.take-menu-command': () => null,
	'app.runtime-info': () => ({
		app: '0.116.0',
		electron: '',
		node: '',
		chrome: '',
		sqlite: '',
		dataDirectory: '',
	}),
	'app.theme-mode': () => undefined,
	'app.streaming': () => false,
	'app.full-screen': () => false,
	'app.update-status': () => ({ state: 'idle' }),
	'app.close-guard': () => undefined,
	'app.unread-chats': () => undefined,
	'app.report-toast': () => ({ path: '', persistedAt: NOW, sizeBytes: 0, rotated: false }),
	'app.report-renderer-error': () => ({
		path: '',
		persistedAt: NOW,
		sizeBytes: 0,
		rotated: false,
	}),
	'app.list-settings': () => ({
		'sounds.finished': 'none',
		'sounds.needs-you': 'none',
		'sounds.merged': 'none',
	}),
	'app.count-usage-step': () => undefined,
	'app.report-focus-loss': () => null,
	'app.set-setting': () => undefined,
	'app.problem-report': () => ({
		repository: 'bestboyhq/malini',
		system: 'Malini 1.0.0 · macOS 26.1 arm64',
		journey: '3 repositories · 41 prompts · 12 merges',
		lastError: null,
	}),
	'stats.record-frames': () => undefined,
	'repositories.github-reach': () => 'ok',
	'repositories.github-auth-status': () => ({
		authenticated: true,
		installed: true,
		login: 'you',
		host: 'github.com',
		message: null,
	}),
	'repositories.list-repositories': () => PROJECTS,
	'repositories.list-workstreams': () => workstreams(),
	'repositories.list-github-repositories': () => GITHUB_REPOSITORIES,
	'repositories.list-github-organizations': () => [OWNER],
	'repositories.create-repository': ({ repoUrl }) =>
		PROJECTS.find((project) => project.remoteUrl === repoUrl)?.id ?? '',
	'repositories.read-base-branch': () => 'main',
	'repositories.create-workstream': (args) => createWorkstream(args),
	'repositories.rename-workstream': ({ workstreamId, name }) =>
		renameWorkstream(emit, workstreamId, name),
	'repositories.sync-workstream-base': () => 'current',
	'repositories.provision-dependencies': () => ({ status: 'succeeded' }),
	'repositories.list-archived-workstreams': () => [],
	'repositories.list-hidden': () => [],
	'repositories.list-clones': () => [],
	'repositories.owner-avatar': ({ owner }) => (owner === OWNER ? ownerAvatar() : null),
	'repositories.workstream-files': ({ workstreamId }) => filesOf(workstreamOf(workstreamId)),
	'repositories.checkout-health': () => HEALTHY_CHECKOUT,
	'repositories.repair-checkout': () => HEALTHY_CHECKOUT,
	'repositories.workstream-context-media': () => [],
	'repositories.workstream-change-totals': ({ workstreamId }) => totals(workstreamId),
	'repositories.workstream-snapshot': ({ workstreamId }) => ({
		patch: '',
		totals: totals(workstreamId),
	}),
	'repositories.workstream-status': ({ workstreamId }) => ({
		branch: workstreamOf(workstreamId)?.branch ?? 'main',
		dirtyPaths: (workstreamOf(workstreamId)?.files ?? []).map((file) => file.path),
		conflictedPaths: [],
		conflictMarkerPaths: [],
		ahead: 0,
		behind: 0,
		hasUpstream: false,
		mergeInProgress: false,
		operationInProgress: null,
		headSha: null,
	}),
	'pull-requests.ship-states': () => shipStates(),
	'pull-requests.button-clicked': (args) =>
		'workstreamIds' in args ? null : clickShipButton(emit, args.workstreamId, args.button),
	'pull-requests.status': ({ workstreamId }) => pullRequestStatus(workstreamId ?? ''),
	'repositories.list-own-pull-requests': () => [],
	'repositories.read-workstream-image': ({ path }) => readImage(path),
	'repositories.read-video-chapters': ({ path }) =>
		VIDEO_CHAPTERS[path.split('/').pop() ?? ''] ?? [],
	'repositories.workstream-diff': () => '',
	'repositories.base-files': () => [],
	'scratchpad.load': () => null,
	'scratchpad.save': () => undefined,
	'scratchpad.sync-state': ({ repositoryFullName }) => scratchpadSync(repositoryFullName),
	'scratchpad.set-sync': ({ repositoryFullName }) => scratchpadSync(repositoryFullName),
	'scratchpad.sync': () => null,
	'scratchpad.share-requests': () => [],
	'scratchpad.dismiss-share-request': () => undefined,
	'chat.agent-capabilities': () => [CLAUDE],
	'chat.session-changes': ({ workstreamId, sessionId: id }) => sessionChanges(workstreamId, id),
	'chat.known-session-changes': ({ workstreamId, sessionId: id }) =>
		sessionChanges(workstreamId, id),
	'chat.tool-output': () => null,
	'extensions.stat-workstream-file': () => null,
	'extensions.list-workstream-files': ({ workstreamId }) =>
		filesOf(workstreamOf(workstreamId)).map((file) => file.path),
	'pull-requests.workstream-opened': () => null,
	'automations.list-definitions': () => [],
	'automations.list-runs': () => [],
	'automations.list-decisions': () => [],
	'automations.list-suggestions': () => [],
	'automations.list-agent-actions': () => [],
	'secrets.list-requests': () => [],
	'secrets.list': () => [],
	'providers.list': () => [],
	'providers.refresh-models': () => [],
	'providers.update-claude-code': () => ({ updated: false, failed: null }),
	'chat.list-sessions': ({ workstreamId }) => sessionSummaries(workstreamId),
	'chat.get-or-create-session': ({ workstreamId, model }) => startSession(workstreamId, model),
	'chat.start-session': ({ workstreamId, model }) => startSession(workstreamId, model),
	'chat.activate-session': () => undefined,
	'chat.send-prompt': ({ sessionId: id, prompt, clientRequestId, steer, elementReferences }) =>
		sendPrompt(emit, id, prompt, clientRequestId, steer, elementReferences),
	'chat.stage-attachment-bytes': ({ fileName, base64 }) => {
		const id = crypto.randomUUID();
		return {
			id,
			displayName: fileName,
			relativePath: `.malini/attachments/${id}/${fileName}`,
			mediaType: 'image/png',
			size: Math.floor((base64.length * 3) / 4),
			sha256: '',
		};
	},
	'chat.cancel-run': ({ sessionId: id }) => cancelRun(emit, id),
	'chat.list-events': ({ sessionId: id, afterSeq }) =>
		transcript(id).filter((envelope) => envelope.seq > afterSeq),
	'chat.list-event-page': ({ sessionId: id, afterSeq }) => {
		const envelopes = transcript(id).filter((envelope) => envelope.seq > afterSeq);
		return { envelopes, startSeq: afterSeq, complete: true, overBudget: false };
	},
	'chat.agent-health': () => true,
	'chat.workstream-has-open-run': () => false,
	'chat.workstream-has-working-run': () => false,
	'chat.shell-runs': () => [],
	'chat.turned-off-mcp-servers': () => [],
	'chat.watch-mcp-servers': () => ({ servers: [], settled: true, turnedOff: [] }),
	'chat.list-permission-grants': () => [],
	'skills.list': () => [],
	'skills.usage': () => ({ since: null, uses: [], turnedOff: [], plugins: [] }),
	'stats.workstream-running': () => [],
	'stats.moments': () => null,
	'stats.trimmed-output': () => null,
	'stats.activity': () => ({
		today: DEMO_DAY,
		runs: 0,
		automationRuns: 0,
		agentSeconds: 0,
		runningAgents: 0,
		days: [],
		repositories: [],
	}),
	'stats.resources': () => ({ machineMemoryBytes: 32 * 1024 ** 3, samples: [] }),
	'stats.profile': () => ({
		account: null,
		profile: null,
		unacceptedTerms: null,
		signingIn: false,
		signInNeeded: false,
		signInProblem: null,
		publishing: 'off',
		upload: { state: 'idle' },
		pickedRepositories: [],
		suggestedHandle: null,
	}),
	'stats.projects': () => ({ signedIn: false, projects: [], problem: null }),
	'sounds.list': () => [],
	'extensions.list-sources': () => [],
	'extensions.list-listings': () => ({ listings: DEMO_EXTENSIONS, unreachable: null }),
	'extensions.list-installed': () => [],
	'extensions.get-listing': ({ publisher, name }) => {
		const listing = demoExtension(publisher, name);
		return {
			listing,
			readme: null,
			versions: [{ version: listing.version, publishedOn: listing.publishedOn, yanked: false }],
		};
	},
	'extensions.install': ({ publisher, name }) =>
		installedDemoExtension(demoExtension(publisher, name)),
	'extensions.publishing': () => ({ signedIn: false, handle: null, extensions: [] }),
	'extensions.recovery-mode-enabled': () => false,
});
