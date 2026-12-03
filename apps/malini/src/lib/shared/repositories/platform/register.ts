import { canSandbox } from '@malini/agent-bridge/sandbox';
import { app, net, type BrowserWindow } from 'electron';
import type { CommitWorkstreamRun, ReadWorkstreamImageArgs } from '$contract/commands';
import {
	REPOSITORIES_CHANGED_CHANNEL,
	REPOSITORIES_GITHUB_CLI_INSTALL_PROGRESS_CHANNEL,
	REPOSITORIES_GITHUB_REACH_CHANGED_CHANNEL,
	REPOSITORIES_WORKSTREAM_CHECKOUT_HEALTH_CHANNEL,
	REPOSITORIES_WORKSTREAM_REMOVED_CHANNEL,
	REPOSITORIES_WORKSTREAM_RENAMED_CHANNEL,
} from '$contract/events';
import { isVideoPath, videoChaptersPath } from '$contract/workstream-images';
import type { StartedContainerInput } from '$contract/system';
import { listWorkstreamSnapshotRefs } from '$lib/chat/chat.platform';
import type { MainContext } from '$main/context';
import type { MaliniDatabase } from '$main/db/driver';
import { DEVELOPMENT_BUNDLE_IDENTIFIER, PRODUCTION_BUNDLE_IDENTIFIER } from '$main/docker/labels';
import { DockerOwnership } from '$main/docker/ownership';
import {
	DockerCliReaper,
	STARTUP_RECLAIM_BUDGET_MS,
	reclaimContainers,
	reclaimIsClean,
	recordUnfinishedTeardown,
	type ContainerReaper,
	type ContainerReclaim,
} from '$main/docker/reclaim';
import { describeError, failureOutput } from '$main/errors';
import { noPromptCredentialEnv, type GitCredentialEnv } from '$main/git/credentials';
import {
	validateBaseBranch,
	validateWorkstreamId,
	workstreamBranchName,
	workstreamPath,
} from '$main/git/paths';
import { ghVendor } from '$main/process/gh';
import type { Fetch } from '$main/fs/download';
import { installGh } from '$main/process/gh-install';
import {
	diffAll,
	listWorkstreamFiles,
	workstreamChangeTotals,
	workstreamDiff,
	workstreamSnapshot,
} from '$main/git/diff';
import {
	abortWorkstreamOperation,
	commitWorkstreamBranch,
	countCommitsBehindBase,
	fastForwardCheckout,
	fetchRemoteStart,
	pullWorkstreamBaseBranch,
	pushWorkstreamBranch,
	restartWorkstreamOnBase,
} from '$main/git/remote';
import { runGit } from '$main/git/run';
import { statusCollector } from '$main/git/status';
import { createNodeProcessRunner, processIsAlive, type ProcessRunner } from '$main/process/runner';
import { isRetiredChat } from '../domain/retired-chats';
import { MAX_WORKSTREAM_NAME_CHARS, typedWorkstreamName } from '../domain/workstream-names';
import type { RepositoriesPlatform } from '../repositories.platform';
import {
	field,
	optionalString,
	requireBoolean,
	requireNonEmptyString,
	requireString,
} from './args';
import { createAvatarStore, validateOwner, type AvatarStoreOptions } from './avatars.service';
import { listBaseFiles } from './base-files.service';
import { BASE_FETCH_EVERY_MS, BASE_QUIET_MS, BaseOverlapWatch } from './base-overlap.service';
import { WorkstreamBaseSync, type CheckoutMoveGuard } from './base-sync.service';
import { examineCheckout, repairCheckout, type CheckoutCase } from './checkout-doctor';
import { fixCheckout } from './checkout-fixes';
import { CheckoutHealthGuard } from './checkout-health';
import {
	createCheckoutResolver,
	recordedBaseRepository,
	recordedCheckoutPath,
	UNKNOWN_WORKSTREAM,
	WorkstreamError,
} from './checkout-resolver';
import { defaultCheckoutShell, type CheckoutShell } from './checkout-shell.service';
import { checkoutsFolder, chooseCheckoutsFolder, keepCheckoutsFolder } from './checkouts-home';
import { commitRunConsumed, commitRunSha, recordCommitRun } from './commit-runs.repository';
import { listConnectedRepositories } from './connected-repositories.repository';
import { listHiddenRepositoryIds, setRepositoryHidden } from './hidden-repositories.repository';
import {
	connectRepository,
	createGithubRepository,
	defaultGhRunner,
	githubAuthStatus,
	githubRepositorySize,
	listClones,
	listGithubOrganizations,
	listGithubRepositories,
	parseCreateGithubRepositoryArgs,
	parseImportSource,
	type GhRunner,
} from './github.service';
import { GitHubSignIn } from './github-sign-in.service';
import { GithubReachWatch } from './github-reach';
import { listContextMedia } from './context-media';
import { workstreamMedia } from './image-protocol';
import { readImageAt, parseWorkstreamId } from './images';
import { readVideoChapters } from './video-chapters';
import { listProjects } from './projects.repository';
import { continueOwnPullRequest, listOwnPullRequests } from './own-pull-requests.service';
import {
	prepareSeedFolder,
	githubFullNameFromRemote,
	managedProjectIdForRepository,
	resolveConnectedRepository,
} from './repository.service';
import { hiddenFromInstalls, InstallRegistry, installDependencies } from './provisioning.service';
import {
	WorkstreamRetiredError,
	WorkstreamTeardowns,
	sweepArchivedLeftovers,
	type TeardownGuard,
} from './teardown.service';
import { createWorkstreamWatchers } from './watcher';
import {
	getWorkstream,
	listWorkstreams,
	recordMergedPullRequest,
	renameWorkstreamByUser,
	workstreamActiveTimes,
	type Workstream,
} from './workstreams.repository';
import { projectDto, workstreamDto } from './workstream-dto';
import {
	archiveRetiredChats,
	archiveWorkstream,
	createRepository,
	createWorkstream,
	listArchived,
	readBaseBranch,
	removeRepository,
	restoreWorkstream,
	retargetRenamedBase,
	retireWorkstream,
} from './workstreams.service';

export interface FolderPicker {
	pick(window: BrowserWindow | null): Promise<string | null>;
}

export interface RepositoriesDeps {
	getMainWindow?: () => BrowserWindow | null;
	readonly credentials?: GitCredentialEnv;
	readonly shell?: CheckoutShell;
	readonly ghRunner?: GhRunner;
	readonly downloadGh?: Fetch;
	readonly isOnline?: () => boolean;
	readonly githubSignIn?: GitHubSignIn;
	readonly folderPicker?: FolderPicker;
	readonly avatars?: AvatarStoreOptions;
	readonly runner?: ProcessRunner;
	readonly reaper?: ContainerReaper;
	readonly bundleIdentifier?: string;
	readonly startupReclaim?: boolean;
	readonly guardRunLease?: TeardownGuard;
	readonly guardCheckoutMove?: CheckoutMoveGuard;
	readonly guardBranchUpdate?: CheckoutMoveGuard;
	readonly nameWorkstream?: (task: string) => Promise<string>;
	readonly log?: (line: string) => void;
}

export function registerRepositories(
	context: MainContext,
	deps: RepositoriesDeps = {},
): RepositoriesPlatform {
	const { commands, db, events, appDataRoot, checkoutsRoot } = context;
	const credentials = deps.credentials ?? noPromptCredentialEnv;
	const shell = deps.shell ?? defaultCheckoutShell;
	const githubReach = new GithubReachWatch({
		run: deps.ghRunner ?? defaultGhRunner,
		isOnline: deps.isOnline ?? (() => net.isOnline()),
		changed: (reach) => events.emit(REPOSITORIES_GITHUB_REACH_CHANGED_CHANNEL, { reach }),
	});
	const gh = githubReach.run;
	const githubSignIn = deps.githubSignIn ?? new GitHubSignIn();
	const picker = deps.folderPicker ?? defaultFolderPicker;
	const getMainWindow = deps.getMainWindow ?? (() => null);
	const avatars = createAvatarStore({ appDataRoot }, deps.avatars);
	const runner = deps.runner ?? createNodeProcessRunner();
	const reaper = deps.reaper ?? new DockerCliReaper(runner);
	const bundleIdentifier =
		deps.bundleIdentifier ??
		(context.isDev ? DEVELOPMENT_BUNDLE_IDENTIFIER : PRODUCTION_BUNDLE_IDENTIFIER);
	const ownership = new DockerOwnership({ db, runner, appDataRoot, bundleIdentifier });
	const installs = new InstallRegistry(runner);
	const checkouts = createCheckoutResolver({ db, checkoutsRoot });
	const media = workstreamMedia(context, checkouts);
	const recordedBranch = (workstreamId: string): string =>
		getWorkstream(db, workstreamId)?.branch ?? workstreamBranchName(workstreamId);
	const guardCheckoutMove: CheckoutMoveGuard =
		deps.guardCheckoutMove ?? ((_workstreamId, move) => move());
	const guardBranchUpdate = deps.guardBranchUpdate ?? guardCheckoutMove;
	const baseSync = new WorkstreamBaseSync({ db, credentials, checkouts, guardCheckoutMove });

	const watchers = createWorkstreamWatchers({
		db,
		events,
		resolveWorktree: (workstreamId) => checkouts.resolveCheckout(workstreamId),
		...(deps.log ? { log: deps.log } : {}),
	});
	void watchers.start();
	const baseFetchMs = context.isDev ? Number(process.env['MALINI_BASE_FETCH_MS']) : Number.NaN;
	const baseQuietMs = context.isDev ? Number(process.env['MALINI_BASE_QUIET_MS']) : Number.NaN;
	const overlaps = new BaseOverlapWatch({
		db,
		events,
		checkouts,
		fetchBase: (repoPath, baseBranch) => baseSync.fetchBase(repoPath, baseBranch),
		retargetRenamedBase: (base) => retargetRenamedBase({ db, events, credentials }, base),
		busy: async (workstreamId) =>
			(await commands.call('chat.workstream-has-open-run', { workstreamId })) ||
			commands.call('automations.workstream-has-running-run', { workstreamId }),
		fastForward: (workstreamId, checkout, baseRef) =>
			guardCheckoutMove(workstreamId, () => fastForwardCheckout(checkout, baseRef)),
		merging: async (workstreamId) =>
			(await commands.call('pull-requests.ship-states', undefined)).some(
				(ship) =>
					ship.workstreamId === workstreamId &&
					(ship.phase === 'queued' || ship.phase === 'needs-you'),
			),
		pullRequestEnded: async (workstream) => {
			const repository = await resolveConnectedRepository(db, workstream.projectId);
			if (githubFullNameFromRemote(repository?.remoteUrl ?? '') === null) return false;
			const { state } = await commands.call('pull-requests.status', {
				repoId: workstream.projectId,
				workstreamId: workstream.id,
				head: workstream.branch,
				base: workstream.baseBranch,
			});
			return state === 'merged' || state === 'closed';
		},
		fetchEveryMs: baseFetchMs > 0 ? baseFetchMs : BASE_FETCH_EVERY_MS,
		quietMs: baseQuietMs >= 0 ? baseQuietMs : BASE_QUIET_MS,
		log: deps.log ?? ((line) => console.error(line)),
	});

	const guardRunLease = deps.guardRunLease;
	const teardowns = new WorkstreamTeardowns();
	const cloneOrigin = (projectId: string): string | null => {
		const connected = listConnectedRepositories(db).find(
			(repository) => managedProjectIdForRepository(repository) === projectId,
		);
		return connected?.remoteUrl ?? connected?.localPath ?? null;
	};
	const reclone = async (origin: string): Promise<string> => {
		const seedFolder = await prepareSeedFolder(db, origin);
		return createRepository(workstreams, {
			repoUrl: origin,
			githubToken: null,
			seedFolder,
			sizeBytes: seedFolder === null ? await githubRepositorySize(gh, origin) : null,
		});
	};
	const checkoutCase = (workstreamId: string): CheckoutCase => {
		const { baseBranch, projectId } = knownWorkstream(workstreamId);
		const refs = listWorkstreamSnapshotRefs(db, workstreamId);
		return {
			checkout: expectedCheckout(workstreamId),
			checkoutsRoot,
			repository: recordedBaseRepository(db, checkoutsRoot, workstreamId),
			origin: cloneOrigin(projectId),
			branch: recordedBranch(workstreamId),
			snapshotRefs: [...refs.checkpointRefs, ...refs.runChangeRefs, ...refs.userBaselineRefs],
			baseStart: async (repository) => (await baseSync.startRef(repository, baseBranch, null)).ref,
			reclone,
			runner,
		};
	};
	const checkoutHealth = new CheckoutHealthGuard({
		diagnose: (workstreamId) => examineCheckout(checkoutCase(workstreamId)),
		repair: (workstreamId) => repairCheckout(checkoutCase(workstreamId)),
		fix: (workstreamId, finding) => fixCheckout(finding, checkoutCase(workstreamId)),
		live: (workstreamId) =>
			getWorkstream(db, workstreamId)?.status === 'active' && !teardowns.watch(workstreamId)(),
		changed: (payload) => events.emit(REPOSITORIES_WORKSTREAM_CHECKOUT_HEALTH_CHANNEL, payload),
		listen: (probeBroken, forget) => {
			app.on('browser-window-focus', probeBroken);
			const unsubscribe = events.subscribe(
				REPOSITORIES_WORKSTREAM_REMOVED_CHANNEL,
				({ workstreamId }) => forget(workstreamId),
			);
			return () => {
				app.off('browser-window-focus', probeBroken);
				unsubscribe();
			};
		},
	});
	const guardTeardown: TeardownGuard = async (workstreamId, teardown) => {
		const finished = teardowns.start(workstreamId);
		watchers.unwatch(workstreamId);
		try {
			await installs.abortAndWait(workstreamId);
			return await baseSync.whileTearingDown(workstreamId, () =>
				guardRunLease ? guardRunLease(workstreamId, teardown) : teardown(),
			);
		} catch (error) {
			void watchers.watch(workstreamId);
			throw error;
		} finally {
			finished();
		}
	};
	const workstreams = {
		db,
		events,
		appDataRoot,
		checkoutsRoot,
		credentials,
		baseSync,
		guardTeardown,
	};
	const onLiveBase = async <T>(
		workstreamId: string,
		baseBranch: string,
		use: (baseBranch: string) => Promise<T>,
	): Promise<T> => {
		try {
			return await use(baseBranch);
		} catch (error) {
			const projectId = getWorkstream(db, workstreamId)?.projectId;
			const renamed = projectId
				? await retargetRenamedBase(workstreams, { projectId, baseBranch })
				: null;
			if (renamed === null) throw error;
			return use(renamed);
		}
	};

	commands.define('repositories.list-workstreams', () => {
		const activeAt = workstreamActiveTimes(db);
		return listWorkstreams(db)
			.filter((row) => !isRetiredChat(row))
			.map((row) => workstreamDto(checkoutsRoot, row, activeAt.get(row.id) ?? row.createdAt));
	});

	commands.define('repositories.list-archived-workstreams', () => listArchived(workstreams));

	commands.define('repositories.list-repositories', () =>
		Promise.all(listProjects(db).map(projectDto)),
	);

	const repositoriesChanged = (): void => events.emit(REPOSITORIES_CHANGED_CHANNEL, {});

	commands.define('repositories.create-repository', async (args: unknown) => {
		const repoUrl = requireString(args, 'repoUrl');
		const seedFolder = await prepareSeedFolder(db, repoUrl);
		const repoPath = await createRepository(workstreams, {
			repoUrl,
			githubToken: optionalString(args, 'githubToken'),
			seedFolder,
			sizeBytes: seedFolder === null ? await githubRepositorySize(gh, repoUrl) : null,
		});
		repositoriesChanged();
		return repoPath;
	});

	commands.define('repositories.read-base-branch', (args: unknown) =>
		readBaseBranch(workstreams, {
			projectRepoPath: requireString(args, 'projectRepoPath'),
			projectId: requireString(args, 'projectId'),
		}),
	);

	commands.define('repositories.create-workstream', async (args: unknown) => {
		const projectRepoPath = requireString(args, 'projectRepoPath');
		const githubToken = optionalString(args, 'githubToken');
		const baseRef = optionalString(args, 'baseRef');
		return createWorkstream(workstreams, {
			projectRepoPath,
			workstreamId: requireString(args, 'workstreamId'),
			baseBranch: requireString(args, 'baseBranch'),
			projectId: requireString(args, 'projectId'),
			name: requireString(args, 'name'),
			githubToken,
			startedBy: optionalString(args, 'startedBy'),
			...(baseRef === null
				? {}
				: { startRef: await fetchRemoteStart(projectRepoPath, baseRef, githubToken, credentials) }),
		});
	});

	commands.define('repositories.sync-workstream-base', (args: unknown) => {
		const workstreamId = checkedWorkstreamId(args);
		const sync = () => baseSync.sync(workstreamId);
		const baseBranch = getWorkstream(db, workstreamId)?.baseBranch;
		return baseBranch ? onLiveBase(workstreamId, baseBranch, sync) : sync();
	});

	const ownPullRequests = {
		workstreams,
		gh,
		checkouts,
		guardCheckoutMove,
		...(deps.nameWorkstream ? { nameWorkstream: deps.nameWorkstream } : {}),
	};
	commands.define('repositories.list-own-pull-requests', (args: unknown) =>
		listOwnPullRequests(ownPullRequests, requireString(args, 'repoId')),
	);
	commands.define('repositories.continue-own-pull-request', (args: unknown) =>
		continueOwnPullRequest(
			ownPullRequests,
			requireString(args, 'repoId'),
			requireString(args, 'head'),
		),
	);

	commands.define('repositories.delete-workstream', (args: unknown) =>
		retireWorkstream(workstreams, requireString(args, 'workstreamId'), 'deleted'),
	);

	commands.define('repositories.archive-workstream', (args: unknown) =>
		archiveWorkstream(workstreams, requireString(args, 'workstreamId'), 'archived'),
	);

	commands.define('repositories.save-workstream-for-later', (args: unknown) =>
		archiveWorkstream(workstreams, checkedWorkstreamId(args), 'saved-for-later'),
	);

	commands.define('repositories.restore-workstream', (args: unknown) =>
		restoreWorkstream(workstreams, checkedWorkstreamId(args)),
	);

	commands.define('repositories.workstream-diff', (args: unknown) => {
		optionalString(args, 'path');
		const baseBranch = optionalString(args, 'baseBranch');
		return readCheckout(args, (worktree) =>
			baseBranch === null ? diffAll(worktree) : workstreamDiff(worktree, baseBranch),
		);
	});

	commands.define('repositories.workstream-files', (args: unknown) =>
		readCheckout(args, listWorkstreamFiles),
	);

	commands.define('repositories.workstream-context-media', (args: unknown) =>
		readCheckout(args, listContextMedia),
	);

	commands.define('repositories.base-files', async (args: unknown) => {
		const repoPath = requireNonEmptyString(args, 'repoPath');
		const baseBranch = requireNonEmptyString(args, 'baseBranch');
		validateBaseBranch(baseBranch);
		if (!listProjects(db).some((project) => project.repoPath === repoPath)) {
			throw new WorkstreamError('unknown', `Unknown repository: ${repoPath}`);
		}
		return listBaseFiles(repoPath, baseBranch);
	});

	commands.define('repositories.workstream-status', (args: unknown) =>
		readCheckout(args, statusCollector),
	);

	commands.define('repositories.workstream-change-totals', (args: unknown) => {
		const baseBranch = requireString(args, 'baseBranch');
		validateBaseBranch(baseBranch);
		return readCheckout(args, (worktree) => workstreamChangeTotals(worktree, baseBranch));
	});

	commands.define('repositories.workstream-snapshot', (args: unknown) => {
		const baseBranch = requireString(args, 'baseBranch');
		validateBaseBranch(baseBranch);
		return readCheckout(args, (worktree) => workstreamSnapshot(worktree, baseBranch));
	});

	commands.define('repositories.reveal-workstream', async (args: unknown) => {
		await shell.reveal(await checkout(args));
	});

	commands.define('repositories.rename-workstream', (args: unknown) => {
		const workstreamId = knownWorkstreamId(args);
		const name = typedWorkstreamName(requireString(args, 'name'));
		if (name === null) {
			throw new WorkstreamError(
				'invalid-argument',
				`invalid args: \`name\` must be 1-${MAX_WORKSTREAM_NAME_CHARS} characters`,
			);
		}
		const named = renameWorkstreamByUser(db, workstreamId, name);
		if (named !== null)
			events.emit(REPOSITORIES_WORKSTREAM_RENAMED_CHANNEL, { workstreamId, name: named });
	});

	commands.define('repositories.open-workstream-in-editor', async (args: unknown) => {
		await shell.openInEditor(await checkout(args));
	});

	commands.define('repositories.commit-workstream', async (args: unknown) => {
		const workstreamId = requireString(args, 'workstreamId');
		const requested = requireString(args, 'message');
		const run = commitRunArg(args);
		const worktree = await checkout(args);
		const merging = (await readMergeHead(worktree)) !== null;
		const used =
			run !== null &&
			!merging &&
			(await runLineCommitted(db, worktree, workstreamId, run.id, requested));
		const message = run && used ? run.messageIfAlreadyCommitted : requested;
		const commitMessage = message.trim().length === 0 ? 'Agent changes' : message;
		try {
			const sha = await commitWorkstreamBranch(
				worktree,
				recordedBranch(workstreamId),
				commitMessage,
				field(args, 'signed') === true,
			);
			if (run && !used && !(merging && commitRunConsumed(db, workstreamId, run.id))) {
				recordCommitRun(db, workstreamId, run.id, sha);
			}
			await watchers.refresh(workstreamId);
			return sha;
		} catch (error) {
			const text = failureOutput(error);
			if (text.includes('nothing to commit') || text.includes('no changes added')) {
				throw new WorkstreamError(
					'nothing-to-commit',
					'Nothing to commit - no repository changes.',
				);
			}
			throw error;
		}
	});

	commands.define('repositories.push-workstream', async (args: unknown) => {
		const workstreamId = requireString(args, 'workstreamId');
		const expectedRepositoryFullName = requireString(args, 'expectedRepositoryFullName');
		const githubToken = optionalString(args, 'githubToken');
		const pushed = await pushWorkstreamBranch(
			await checkout(args),
			recordedBranch(workstreamId),
			expectedRepositoryFullName,
			githubToken,
			credentials,
		);
		await watchers.refresh(workstreamId);
		return pushed;
	});

	commands.define('repositories.pull-workstream', async (args: unknown) => {
		const workstreamId = requireString(args, 'workstreamId');
		const githubToken = optionalString(args, 'githubToken');
		const worktree = await checkout(args);
		return watchers.whilePulling(workstreamId, () =>
			onLiveBase(workstreamId, requireString(args, 'baseBranch'), async (baseBranch) => {
				const head = await pullWorkstreamBaseBranch(
					worktree,
					recordedBranch(workstreamId),
					baseBranch,
					githubToken,
					credentials,
					(move) => guardBranchUpdate(workstreamId, move),
				);
				await watchers.refresh(workstreamId);
				const { operationInProgress, conflictedPaths } = await statusCollector(worktree);
				const mergeHead =
					operationInProgress === 'merge' && conflictedPaths.length > 0
						? await readMergeHead(worktree)
						: null;
				if (mergeHead !== null) {
					watchers.reportMergeConflict({ workstreamId, baseBranch, conflictedPaths, mergeHead });
				}
				return head;
			}),
		);
	});

	commands.define('repositories.count-behind-base', async (args: unknown) => {
		const workstreamId = requireString(args, 'workstreamId');
		const githubToken = optionalString(args, 'githubToken');
		const worktree = await checkout(args);
		return onLiveBase(workstreamId, requireString(args, 'baseBranch'), (baseBranch) =>
			countCommitsBehindBase(
				worktree,
				recordedBranch(workstreamId),
				baseBranch,
				githubToken,
				credentials,
			),
		);
	});

	commands.define('repositories.restart-workstream-on-base', async (args: unknown) => {
		const workstreamId = requireString(args, 'workstreamId');
		const worktree = await checkout(args);
		const restartedSha = await onLiveBase(
			workstreamId,
			requireString(args, 'baseBranch'),
			(baseBranch) =>
				restartWorkstreamOnBase(
					worktree,
					recordedBranch(workstreamId),
					baseBranch,
					requireString(args, 'mergedHeadSha'),
					requireString(args, 'expectedRepositoryFullName'),
					optionalString(args, 'githubToken'),
					credentials,
					(move) => guardCheckoutMove(workstreamId, move),
				),
		);
		recordMergedPullRequest(db, workstreamId, null);
		return restartedSha;
	});

	commands.define('repositories.abort-workstream-operation', async (args: unknown) =>
		abortWorkstreamOperation(await checkout(args), recordedBranch(checkedWorkstreamId(args))),
	);

	commands.define('repositories.read-workstream-image', async (args: ReadWorkstreamImageArgs) => {
		const workstreamId = parseWorkstreamId(args?.workstreamId);
		if (typeof args?.path !== 'string') {
			throw new WorkstreamError('invalid-argument', 'image path must be a string');
		}
		return readImageAt(await media(workstreamId, args.path));
	});

	commands.define('repositories.read-video-chapters', async (args: ReadWorkstreamImageArgs) => {
		const workstreamId = parseWorkstreamId(args?.workstreamId);
		if (typeof args?.path !== 'string' || !isVideoPath(args.path)) {
			throw new WorkstreamError('invalid-argument', 'chapters belong to a video path');
		}
		return readVideoChapters(await media(workstreamId, videoChaptersPath(args.path)));
	});

	commands.define('repositories.pick-folder', () => picker.pick(getMainWindow()));
	commands.define('repositories.checkouts-folder', () =>
		checkoutsFolder(db, appDataRoot, checkoutsRoot),
	);
	commands.define('repositories.choose-checkouts-folder', async () => {
		const picked = await picker.pick(getMainWindow());
		return picked === null
			? checkoutsFolder(db, appDataRoot, checkoutsRoot)
			: chooseCheckoutsFolder(db, appDataRoot, checkoutsRoot, picked);
	});
	commands.define('repositories.keep-checkouts-folder', () =>
		keepCheckoutsFolder(db, appDataRoot, checkoutsRoot),
	);

	commands.define('repositories.github-auth-status', () => githubAuthStatus(gh));
	let ghInstall: Promise<void> | null = null;
	commands.define('repositories.install-github-cli', () => {
		ghInstall ??= installGh(
			ghVendor(appDataRoot),
			deps.downloadGh ?? ((url, init) => net.fetch(url, init)),
			{
				onProgress: (progress) =>
					events.emit(REPOSITORIES_GITHUB_CLI_INSTALL_PROGRESS_CHANNEL, progress),
			},
		).finally(() => {
			ghInstall = null;
		});
		return ghInstall;
	});
	commands.define('repositories.github-reach', () => githubReach.reach);

	commands.define('repositories.start-github-sign-in', () => githubSignIn.start());

	commands.define('repositories.start-github-workflow-access', () =>
		githubSignIn.start('workflow-access'),
	);

	commands.define('repositories.finish-github-sign-in', () => githubSignIn.finish());

	commands.define('repositories.cancel-github-sign-in', () => githubSignIn.cancel());

	commands.define('repositories.list-clones', () => listClones(db));

	commands.define('repositories.list-github-repositories', () => listGithubRepositories(gh));

	commands.define('repositories.list-github-organizations', () => listGithubOrganizations(gh));

	commands.define('repositories.create-github-repository', (args: unknown) =>
		createGithubRepository(gh, parseCreateGithubRepositoryArgs(args)),
	);

	commands.define('repositories.connect', async (args: unknown) => {
		const connection = await connectRepository(db, gh, parseImportSource(field(args, 'source')));
		repositoriesChanged();
		return connection;
	});

	commands.define('repositories.owner-avatar', (args: unknown) =>
		avatars.get(validateOwner(field(args, 'owner'))),
	);

	commands.define('repositories.list-hidden', () => listHiddenRepositoryIds(db));

	commands.define('repositories.set-hidden', (args: unknown) => {
		setRepositoryHidden(db, requireNonEmptyString(args, 'repoId'), requireBoolean(args, 'hidden'));
		repositoriesChanged();
	});

	commands.define('repositories.remove', (args: unknown) =>
		removeRepository(workstreams, requireNonEmptyString(args, 'repoId')),
	);

	commands.define('repositories.claim-docker-service', (args: unknown) =>
		ownership.claimService({
			repository: requireString(args, 'repository'),
			scope: requireString(args, 'scope'),
			workstreamId: requireString(args, 'workstreamId'),
			service: requireString(args, 'service'),
			owner: requireString(args, 'owner'),
			composeProject: optionalString(args, 'composeProject'),
		}),
	);

	commands.define('repositories.record-owned-docker-containers', (args: unknown) => {
		ownership.recordContainers(parseStartedContainers(field(args, 'containers')));
	});

	commands.define('repositories.release-owned-docker-container', (args: unknown) => {
		ownership.releaseContainer(requireString(args, 'containerId'));
	});

	commands.define('repositories.list-owned-docker-containers', () => ownership.reconcile());

	commands.define('repositories.checkout-health', (args: unknown) =>
		checkoutHealth.health(knownWorkstreamId(args)),
	);

	commands.define('repositories.repair-checkout', (args: unknown) =>
		checkoutHealth.repair(knownWorkstreamId(args)),
	);

	commands.define('repositories.provision-dependencies', async (args: unknown) => {
		return provisionDependencies(requireString(args, 'workstreamId'));
	});

	async function checkout(args: unknown): Promise<string> {
		return checkouts.resolveCheckout(checkedWorkstreamId(args));
	}

	async function readCheckout<T>(
		args: unknown,
		read: (worktree: string) => Promise<T>,
	): Promise<T> {
		return readWorkstreamCheckout(checkedWorkstreamId(args), read);
	}

	async function readWorkstreamCheckout<T>(
		workstreamId: string,
		read: (worktree: string) => Promise<T>,
	): Promise<T> {
		const torndown = teardowns.watch(workstreamId);
		try {
			return await checkoutHealth.read(workstreamId, async () =>
				read(await checkouts.resolveCheckout(workstreamId)),
			);
		} catch (error) {
			if (!torndown() && !isArchived(workstreamId)) throw error;
			throw new WorkstreamRetiredError(workstreamId, error);
		}
	}

	function isArchived(workstreamId: string): boolean {
		return getWorkstream(db, workstreamId)?.status === 'archived';
	}

	function checkedWorkstreamId(args: unknown): string {
		const workstreamId = requireString(args, 'workstreamId');
		validateWorkstreamId(workstreamId);
		return workstreamId;
	}

	function knownWorkstreamId(args: unknown): string {
		return knownWorkstream(checkedWorkstreamId(args)).id;
	}

	function knownWorkstream(workstreamId: string): Workstream {
		const workstream = getWorkstream(db, workstreamId);
		if (workstream === null) {
			throw new WorkstreamError('unknown', `${UNKNOWN_WORKSTREAM}: ${workstreamId}`);
		}
		return workstream;
	}

	function expectedCheckout(workstreamId: string): string {
		try {
			return recordedCheckoutPath(db, checkoutsRoot, workstreamId);
		} catch {
			return workstreamPath(checkoutsRoot, workstreamId);
		}
	}

	async function provisionDependencies(workstreamId: string) {
		const worktree = await checkouts.resolveCheckout(workstreamId);
		return installDependencies(
			{
				runner,
				events,
				registry: installs,
				siblings: siblingCheckouts,
				...(canSandbox() ? { sandbox: { hidden: hiddenFromInstalls(appDataRoot) } } : {}),
			},
			workstreamId,
			worktree,
		);
	}

	function siblingCheckouts(workstreamId: string): string[] {
		const projectId = getWorkstream(db, workstreamId)?.projectId;
		return listWorkstreams(db).flatMap((row) => {
			if (row.status !== 'active' || row.id === workstreamId || row.projectId !== projectId) {
				return [];
			}
			try {
				return [recordedCheckoutPath(db, checkoutsRoot, row.id)];
			} catch {
				return [];
			}
		});
	}

	const platform: RepositoriesPlatform = {
		checkouts,
		media,
		ownership,
		installs,
		watchers,
		overlaps,
		checkoutHealth,
		bundleIdentifier,
		appInstanceId: ownership.appInstanceId,
		containerCount: () => ownership.ownedContainerCount(),
		listOwnedContainers: () => ownership.reconcile(),
		readCheckout: readWorkstreamCheckout,
		provisionDependencies,
		abortInstall: (workstreamId) => installs.abortAndWait(workstreamId),
		cancelGitHubSignIn: () => githubSignIn.cancel(),
		gh,
		archiveRetiredChats: () => archiveRetiredChats(workstreams),
		listLiveWorkstreamIds: () =>
			listWorkstreams(db)
				.filter((row) => row.status === 'active')
				.map((row) => row.id),
		async reclaimAbandonedContainers(budgetMs = STARTUP_RECLAIM_BUDGET_MS) {
			const reclaim = await reclaimContainers(
				db,
				ownership,
				'abandoned-by-a-previous-run',
				reaper,
				Date.now() + budgetMs,
				processIsAlive,
			);
			recordUnfinishedTeardown(db, 'boot', reclaim);
			return reclaim;
		},
	};

	if (deps.startupReclaim ?? true) void reportStartupReclaim(platform);
	void sweepArchivedLeftovers(db, checkoutsRoot);

	return platform;
}

async function reportStartupReclaim(platform: RepositoriesPlatform): Promise<void> {
	let reclaim: ContainerReclaim;
	try {
		reclaim = await platform.reclaimAbandonedContainers();
	} catch (error) {
		console.warn(`repositories: startup container reclaim skipped: ${describeError(error)}`);
		return;
	}
	if (reclaim.removed.length === 0 && reclaimIsClean(reclaim)) return;
	console.error(
		`repositories: startup reclaimed ${reclaim.removed.length} abandoned container(s), ${reclaim.unfinished.length} left behind`,
	);
}

const defaultFolderPicker: FolderPicker = {
	async pick(window) {
		const { dialog } = await import('electron');
		const result = window
			? await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] })
			: await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
		if (result.canceled) return null;
		return result.filePaths[0] ?? null;
	},
};

function parseStartedContainers(value: unknown): StartedContainerInput[] {
	if (!Array.isArray(value)) {
		throw new WorkstreamError('invalid-argument', 'invalid args: `containers` must be an array');
	}
	return value.map((entry: unknown) => ({
		containerId: requireString(entry, 'containerId'),
		containerName: requireString(entry, 'containerName'),
		workstreamId: optionalString(entry, 'workstreamId'),
		composeProject: requireString(entry, 'composeProject'),
		service: requireString(entry, 'service'),
		owner: requireString(entry, 'owner'),
		cwd: requireString(entry, 'cwd'),
	}));
}

function commitRunArg(args: unknown): CommitWorkstreamRun | null {
	const value = field(args, 'run');
	if (value === undefined || value === null) return null;
	return {
		id: requireNonEmptyString(value, 'id'),
		messageIfAlreadyCommitted: requireString(value, 'messageIfAlreadyCommitted'),
	};
}

async function runLineCommitted(
	db: MaliniDatabase,
	worktree: string,
	workstreamId: string,
	runId: string,
	line: string,
): Promise<boolean> {
	const sha = commitRunSha(db, workstreamId, runId);
	if (sha === null) return false;
	try {
		const [parents = '', subject = ''] = (
			await runGit(['-C', worktree, 'log', '-1', '--format=%P%n%s', sha])
		).split('\n');
		return parents.trim().includes(' ') || subject.trim() === line.trim();
	} catch {
		return true;
	}
}

async function readMergeHead(worktree: string): Promise<string | null> {
	try {
		return (await runGit(['-C', worktree, 'rev-parse', '--verify', 'MERGE_HEAD'])).trim() || null;
	} catch {
		return null;
	}
}
