export {
	UNOBSERVED_WORKSTREAM_CHECKOUT,
	isWorkstreamCheckoutUsable,
	type ArchivedWorkstream,
	type CreatedWorkstream,
	type MergedHead,
	type MergedPullRequest,
	type Workstream,
	type WorkstreamChangeTarget,
	type WorkstreamCheckoutState,
	type WorkstreamId,
	type WorkstreamStatus,
} from './domain/workstream';

export {
	githubRepositoryName,
	type GithubRepository,
	type NewGithubRepository,
	type Project,
	type ProjectId,
	type Repository,
	type RepositoryId,
} from './domain/repository';

export {
	githubRepositoryState,
	isCloneUrl,
	repositoryConnectionFor,
	type GithubRepositoryState,
	type RepositoryConnectOptions,
} from './domain/repository-connection';

export {
	nextWorkstreamId,
	projectIdentityCandidatesForRepoUrl,
	projectIdentityForRepoUrl,
	workstreamBranch,
	type ProjectIdentity,
} from './domain/project-identity';

export {
	GITHUB_AUTH_REQUIRED_MESSAGE,
	GitHubAuthRequiredError,
	githubSetupStatus,
	isGitHubAuthRequiredError,
	type GitHubAuthStatus,
	type GitHubSetupStatus,
	type RepositoryImportSource,
} from './domain/github-auth';
export { gitHoldsPrompts, type GitSetup } from './domain/git-setup';

export {
	connectedRepositoryContexts,
	githubOwnerFromFullName,
	isGithubRemoteUrl,
	localRepositoriesFromProjects,
	mergeRepositories,
	projectFullName,
	projectIdentityIdsForRepository,
	repositoryCloneSource,
	repositoryContextForWorkstream,
	repositoryFullNameFromRemoteUrl,
	repositoryIdentityForImportSource,
	repositoryInitial,
	repositoryName,
	repositoryOwner,
	repositoryWebUrl,
	supportsRemotePullRequests,
	type ConnectedRepositoryContext,
} from './domain/repository-context';

export {
	displayWorkstreamName,
	isPlaceholderWorkstreamName,
	MAX_WORKSTREAM_NAME_CHARS,
} from './domain/workstream-names';

export {
	inSidebarOrder,
	readIds,
	type SidebarMove,
	type SidebarOrder,
	type SidebarPlacement,
} from './domain/sidebar-order';

export { type WorkstreamCreationContext } from './domain/workstream-creation-context';

export { type ConnectionProblem } from './domain/connection';

export { type PullRequestActivity } from './domain/workstream-freshness';

export {
	type WorkstreamChangeTotals,
	type WorkstreamSnapshot,
	type WorkstreamSnapshotReader,
	type WorkstreamSnapshotTarget,
} from './domain/workstream-snapshot';

export {
	NO_LINE_CHANGE_LABEL,
	extractChangedFiles,
	parseUnifiedDiff,
	summarizeAdditionsDeletions,
	type ChangedFile,
	type ChangedFileStatus,
	type DiffFile,
	type DiffFileNoLineChange,
	type DiffHunk,
	type DiffLine,
	type DiffLineKind,
} from './domain/diff';

export {
	AUTOMATION_INPUT_STRING_LIMIT,
	automatedPullRequestMetadata,
	type PullRequestAutomationContext,
	type PullRequestAutomationEvent,
} from './domain/pull-request-metadata';

export {
	WORKSTREAM_INSTALL_STATUS_EVENT,
	WORKSTREAM_PROVISIONING_PHASES,
	planWorkstreamProvisioning,
	provisioningClonePercent,
	visibleInstallStatus,
	type WorkstreamInstallRecord,
	type WorkstreamInstallStatus,
	type WorkstreamInstallStatusEvent,
	type WorkstreamProvisioningPhase,
	type WorkstreamProvisioningPlan,
	type WorkstreamProvisioningRecord,
	type WorkstreamSetupOutcome,
} from './domain/provisioning';

export {
	type AgentRunChangePatch,
	type AgentRunChangeSummary,
	type AgentRunChangedFile,
	type AgentSessionChangePatch,
	type AgentSessionChangeScope,
	type AgentSessionChangedFile,
	type AgentSessionChanges,
} from './domain/run-changes';

export { type WorkstreamGitStatus } from './domain/workstream-git-status';

export { type WorkstreamDiff } from './domain/workstream-diff';

export { workstreamCount } from './domain/workstream-retirement';

export { workstreamsForRepository } from './domain/repository-connection';

export { allowGithubWorkflowChangesCommand } from './application/commands/allow-github-workflow-changes.command';
export { archiveSavedWorkstreamCommand } from './application/commands/archive-saved-workstream.command';
export { archiveWorkstreamCommand } from './application/commands/archive-workstream.command';
export { cancelGithubSignInCommand } from './application/commands/cancel-github-sign-in.command';
export { clearRepositoryConnectErrorCommand } from './application/commands/clear-repository-connect-error.command';
export { answerRepositoryFolderRequestCommand } from './application/commands/answer-repository-folder-request.command';
export { connectRepositoryCommand } from './application/commands/connect-repository.command';
export { createGithubRepositoryCommand } from './application/commands/create-github-repository.command';
export { loadGithubOrganizationsCommand } from './application/commands/load-github-organizations.command';
export { loadGithubRepositoriesCommand } from './application/commands/load-github-repositories.command';
export { consumeWorkstreamCreationCommand } from './application/commands/consume-workstream-creation.command';
export { createWorkstreamForRepositoryCommand } from './application/commands/create-workstream-for-repository.command';
export { createWorkstreamHereCommand } from './application/commands/create-workstream-here.command';
export { deleteWorkstreamCommand } from './application/commands/delete-workstream.command';
export { installGithubCliCommand } from './application/commands/install-github-cli.command';
export { installGitCommand } from './application/commands/install-git.command';
export { loadGitSetupCommand } from './application/commands/load-git-setup.command';
export { dismissDependencyInstallCommand } from './application/commands/dismiss-dependency-install.command';
export { ensureWorkstreamChangeTotalsCommand } from './application/commands/ensure-workstream-change-totals.command';
export { loadGithubAuthCommand } from './application/commands/load-github-auth.command';
export { loadGithubUserAvatarCommand } from './application/commands/load-github-user-avatar.command';
export { loadRepositoryAvatarCommand } from './application/commands/load-repository-avatar.command';
export { moveInSidebarCommand } from './application/commands/move-in-sidebar.command';
export { loadWorkstreamDiffCommand } from './application/commands/load-workstream-diff.command';
export { loadWorkstreamGitStatusCommand } from './application/commands/load-workstream-git-status.command';
export { noteMergedHeadCommand } from './application/commands/note-merged-head.command';
export { openRepositoryFolderCommand } from './application/commands/open-repository-folder.command';
export { openWorkstreamInEditorCommand } from './application/commands/open-workstream-in-editor.command';
export { loadRepositoriesScopeCommand } from './application/commands/load-repositories-scope.command';
export { refreshActivePullRequestCommand } from './application/commands/refresh-active-pull-request.command';
export { refreshRepositoriesCommand } from './application/commands/refresh-repositories.command';
export { refreshWorkstreamAfterChangeCommand } from './application/commands/refresh-workstream-after-change.command';
export { refreshWorkstreamChangeTotalsCommand } from './application/commands/refresh-workstream-change-totals.command';
export { refreshWorkstreamsCommand } from './application/commands/refresh-workstreams.command';
export { pickGithubRepositoryCommand } from './application/commands/pick-github-repository.command';
export { removeRepositoryCommand } from './application/commands/remove-repository.command';
export { requestRepositoryFolderCommand } from './application/commands/request-repository-folder.command';
export { restoreWorkstreamCommand } from './application/commands/restore-workstream.command';
export { continueOwnPullRequestCommand } from './application/commands/continue-own-pull-request.command';
export { loadOwnPullRequestsCommand } from './application/commands/load-own-pull-requests.command';
export { ownPullRequestsQuery } from './application/queries/own-pull-requests.query.svelte';
export type { OwnPullRequest } from './domain/own-pull-requests';
export { setRepositoryHiddenCommand } from './application/commands/set-repository-hidden.command';
export { signInToGithubCommand } from './application/commands/sign-in-to-github.command';
export { restartWorkstreamOnBaseCommand } from './application/commands/restart-workstream-on-base.command';
export { retryProvisioningCommand } from './application/commands/retry-provisioning.command';
export { retryRepositoriesScopeCommand } from './application/commands/retry-repositories-scope.command';
export { renameWorkstreamCommand } from './application/commands/rename-workstream.command';
export { revealWorkstreamInFinderCommand } from './application/commands/reveal-workstream-in-finder.command';
export { trackWorkstreamChangeTotalsCommand } from './application/commands/track-workstream-change-totals.command';

export { bindExtensionNavigationHook } from './application/hooks/bind-extension-navigation.hook';
export { bindExtensionRepositoryHook } from './application/hooks/bind-extension-repository.hook';
export { followActiveWorkstreamHook } from './application/hooks/follow-active-workstream.hook';
export { followWorkstreamSetupHook } from './application/hooks/follow-workstream-setup.hook';
export { keepActiveWorkstreamFreshHook } from './application/hooks/keep-active-workstream-fresh.hook';
export { reloadGithubRepositoriesOnSignInHook } from './application/hooks/reload-github-repositories-on-sign-in.hook';
export { resumeProvisioningOnGithubCredentialHook } from './application/hooks/resume-provisioning-on-github-credential.hook';
export { syncWorkstreamsHook } from './application/hooks/sync-workstreams.hook';
export { trackWorkstreamChangeTotalsHook } from './application/hooks/track-workstream-change-totals.hook';
export { watchGithubAuthHook } from './application/hooks/watch-github-auth.hook';
export { watchGithubReachHook } from './application/hooks/watch-github-reach.hook';
export { watchCheckoutHealthHook } from './application/hooks/watch-checkout-health.hook';
export { watchWorkstreamFilesChangedHook } from './application/hooks/watch-workstream-files-changed.hook';
export { workstreamSnapshotsHook } from './application/hooks/workstream-snapshots.hook';

export { activeWorkstreamFreshnessPhaseQuery } from './application/queries/active-workstream-freshness-phase.query.svelte';
export { activeWorkstreamsQuery } from './application/queries/active-workstreams.query.svelte';
export {
	archivedWorkstreamsQuery,
	type ArchivedWorkstreamListing,
} from './application/queries/archived-workstreams.query.svelte';
export { changeTotalsQuery } from './application/queries/change-totals.query.svelte';
export { connectedRepositoriesQuery } from './application/queries/connected-repositories.query.svelte';
export { dependencyInstallQuery } from './application/queries/dependency-install.query.svelte';
export { hiddenRepositoriesQuery } from './application/queries/hidden-repositories.query.svelte';
export { mergedHeadQuery } from './application/queries/merged-head.query.svelte';
export { githubCliInstallQuery } from './application/queries/github-cli-install.query.svelte';
export { gitSetupQuery } from './application/queries/git-setup.query.svelte';
export { githubAuthErrorQuery } from './application/queries/github-auth-error.query.svelte';
export { githubAuthQuery } from './application/queries/github-auth.query.svelte';
export { githubSignInQuery } from './application/queries/github-sign-in.query.svelte';
export { connectionProblemQuery } from './application/queries/connection-problem.query.svelte';
export { projectsQuery } from './application/queries/projects.query.svelte';
export { provisioningRecordQuery } from './application/queries/provisioning-record.query.svelte';
export { workstreamSettingUpQuery } from './application/queries/workstream-setting-up.query.svelte';
export { provisioningRetryingQuery } from './application/queries/provisioning-retrying.query.svelte';
export { repositoriesScopeErrorQuery } from './application/queries/repositories-scope-error.query.svelte';
export { repositoriesScopeLoadedQuery } from './application/queries/repositories-scope-loaded.query.svelte';
export { repositoriesScopeReadyQuery } from './application/queries/repositories-scope-ready.query.svelte';
export { repositoriesScopeRetryingQuery } from './application/queries/repositories-scope-retrying.query.svelte';
export { githubUserAvatarQuery } from './application/queries/github-user-avatar.query.svelte';
export { repositoryAvatarQuery } from './application/queries/repository-avatar.query.svelte';
export { repositoryConnectErrorQuery } from './application/queries/repository-connect-error.query.svelte';
export { repositoryConnectingQuery } from './application/queries/repository-connecting.query.svelte';
export { repositoryConnectingKeyQuery } from './application/queries/repository-connecting-key.query.svelte';
export { githubOrganizationsQuery } from './application/queries/github-organizations.query.svelte';
export { githubRepositoriesQuery } from './application/queries/github-repositories.query.svelte';
export { repositoryFolderRequestedQuery } from './application/queries/repository-folder-requested.query.svelte';
export { sidebarOrderQuery } from './application/queries/sidebar-order.query.svelte';
export { repositoryContextQuery } from './application/queries/repository-context.query.svelte';
export { workstreamBusyActionQuery } from './application/queries/workstream-busy-action.query.svelte';
export { workstreamByIdQuery } from './application/queries/workstream-by-id.query.svelte';
export { leaveMissingWorkstreamCommand } from './application/commands/leave-missing-workstream.command';
export { workstreamNameQuery } from './application/queries/workstream-name.query.svelte';
export { namedWorkstreamsQuery } from './application/queries/named-workstreams.query.svelte';
export { workstreamCreationContextQuery } from './application/queries/workstream-creation-context.query.svelte';
export { workstreamCreationPendingQuery } from './application/queries/workstream-creation-pending.query.svelte';
export { workstreamDiffQuery } from './application/queries/workstream-diff.query.svelte';
export { workstreamNativeExistenceQuery } from './application/queries/workstream-native-existence.query.svelte';
export { workstreamProjectQuery } from './application/queries/workstream-project.query.svelte';
export { workstreamsLoadedQuery } from './application/queries/workstreams-loaded.query.svelte';
export { worktreePendingQuery } from './application/queries/worktree-pending.query.svelte';
export { checkedOutWorkstreamsQuery } from './application/queries/checked-out-workstreams.query.svelte';
export { workstreamCheckedOutQuery } from './application/queries/workstream-checked-out.query.svelte';
export { workstreamReadyForPromptsQuery } from './application/queries/workstream-ready-for-prompts.query.svelte';
export { checkoutHealthQuery } from './application/queries/checkout-health.query.svelte';

export {
	default as ConnectRepositoryContextMenu,
	type ConnectRepositoryContextMenuTarget,
} from './presentation/ConnectRepositoryContextMenu.svelte';
export { default as GitHubDeviceCode } from './presentation/GitHubDeviceCode.svelte';
export { default as GitHubSetup } from './presentation/GitHubSetup.svelte';
export { default as GitInstallStatus } from './presentation/GitInstallStatus.svelte';
export { default as RemoveRepositoryButton } from './presentation/RemoveRepositoryButton.svelte';
export { default as GitHubUserAvatar } from './presentation/GitHubUserAvatar.svelte';
export { default as RepositoryAvatar } from './presentation/RepositoryAvatar.svelte';
export {
	default as RepositoryContextMenu,
	type RepositoryContextMenuTarget,
} from './presentation/RepositoryContextMenu.svelte';
export { default as RepositoryListSkeleton } from './presentation/RepositoryListSkeleton.svelte';
export { default as RepositorySidebarSkeleton } from './presentation/RepositorySidebarSkeleton.svelte';
export {
	default as WorkstreamContextMenu,
	type WorkstreamContextMenuTarget,
} from './presentation/WorkstreamContextMenu.svelte';
export { default as WorkstreamPathContextMenu } from './presentation/WorkstreamPathContextMenu.svelte';
export { default as WorkstreamSetupSteps } from './presentation/WorkstreamSetupSteps.svelte';
export { default as WorkstreamTitle } from './presentation/WorkstreamTitle.svelte';
export {
	provisioningTopBarStatus,
	setupStepTopBarStatus,
} from './presentation/provisioning-top-bar-status';
export { workstreamSetupStepsQuery } from './application/queries/workstream-setup-steps.query.svelte';
export { repairCheckoutCommand } from './application/commands/repair-checkout.command';
export { loadCheckoutHealthCommand } from './application/commands/load-checkout-health.command';
export { runCheckoutActionCommand } from './application/commands/run-checkout-action.command';
export { checkoutWaitQuery } from './application/queries/checkout-wait.query.svelte';
export { seedWorkstreamDependenciesCommand } from './application/commands/seed-workstream-dependencies.command';
