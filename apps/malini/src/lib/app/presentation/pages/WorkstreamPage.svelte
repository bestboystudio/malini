<script lang="ts">
	import type { ExtensionWorkstream } from '@malini/extension-api';
	import type { WidgetSize } from '$contract/widgets';
	import { worktreePageUrl } from '$contract/browser';
	import { workstreamLiveAutomationsQuery } from '$lib/automations/application/queries/workstream-live-automations.query.svelte';
	import { AutomationGutterRows } from '$lib/automations/automations.api';
	import { loadBrowserTabsCommand } from '$lib/browser/application/commands/load-browser-tabs.command';
	import { openBrowserTabCommand } from '$lib/browser/application/commands/open-browser-tab.command';
	import { openBrowserUrlCommand } from '$lib/browser/application/commands/open-browser-url.command';
	import { browserTabsQuery } from '$lib/browser/application/queries/browser-tabs.query.svelte';
	import { browserTabActions, browserTabPanels } from '$lib/browser/browser.api';
	import { reportCheckoutProblemCommand } from '$lib/app/application/commands/report-checkout-problem.command';
	import { makeWidgetDefaultCommand } from '$lib/app/application/commands/make-widget-default.command';
	import { startDependencyWorkstreamCommand } from '$lib/app/application/commands/start-dependency-workstream.command';
	import { workstreamStandingQuery } from '$lib/app/application/queries/workstream-standing.query.svelte';
	import { autofixCommand } from '$lib/chat/application/commands/autofix.command';
	import { shipPromptCommand } from '$lib/chat/application/commands/ship-prompt.command';
	import { autofixTurnQuery } from '$lib/chat/application/queries/autofix-turn.query.svelte';
	import { offeredVariantsQuery } from '$lib/chat/application/queries/offered-variants.query.svelte';
	import { activeSessionQuery } from '$lib/chat/application/queries/active-session.query.svelte';
	import { keepContextMediaFreshHook } from '$lib/chat/application/hooks/keep-context-media-fresh.hook';
	import { contextMediaCountQuery } from '$lib/chat/application/queries/context-media-count.query.svelte';
	import { MediaGallery, WorkstreamChatBridge } from '$lib/chat/chat.api';
	import { announceWorkstreamLifecycleCommand } from '$lib/extensions/application/commands/announce-workstream-lifecycle.command';
	import { retryExtensionRuntimeCommand } from '$lib/extensions/application/commands/retry-extension-runtime.command';
	import { extensionActivationGenerationQuery } from '$lib/extensions/application/queries/extension-activation-generation.query.svelte';
	import { extensionRuntimeReadyQuery } from '$lib/extensions/application/queries/extension-runtime-ready.query.svelte';
	import { extensionWorkstreamQuery } from '$lib/extensions/application/queries/extension-workstream.query.svelte';
	import { inspectorPanelsQuery } from '$lib/extensions/application/queries/inspector-panels.query.svelte';
	import { WorkstreamInspector } from '$lib/extensions/extensions.api';
	import { PlanSyncSwitch, PlanWidget } from '$lib/initiatives/initiatives.api';
	import { WorkstreamTopBarStatus } from '$lib/pull-requests/pull-requests.api';
	import { WidgetBoard } from '$lib/widgets/widgets.api';
	import {
		archiveWorkstreamCommand,
		changeTotalsQuery,
		checkoutHealthQuery,
		consumeWorkstreamCreationCommand,
		loadWorkstreamGitStatusCommand,
		provisioningRecordQuery,
		provisioningRetryingQuery,
		dismissDependencyInstallCommand,
		provisioningTopBarStatus,
		runCheckoutActionCommand,
		setupStepTopBarStatus,
		workstreamSetupStepsQuery,
		refreshRepositoriesCommand,
		refreshWorkstreamsCommand,
		repositoryContextQuery,
		WorkstreamPathContextMenu,
		retryProvisioningCommand,
		supportsRemotePullRequests,
		workstreamByIdQuery,
		workstreamCreationContextQuery,
		workstreamCreationPendingQuery,
		workstreamProjectQuery,
		workstreamsLoadedQuery,
		worktreePendingQuery,
	} from '$shared/repositories/repositories.api';
	import { goto } from '$shared/router/navigation';
	import { repositoryHref } from '$shared/router/routes-hrefs';
	import { page } from '$shared/router/state';

	const workstreamId = $derived(page.params.workstreamId ?? '');
	const browserTabs = $derived(browserTabsQuery.data(workstreamId));
	const builtInPanels = $derived(browserTabPanels(workstreamId, browserTabs, offeredVariantsQuery));
	let mediaOpen = $state(false);
	const panelActions = $derived([
		{
			id: 'media',
			label: 'Media',
			icon: 'media',
			count: contextMediaCountQuery.data(workstreamId),
			run: (): void => {
				mediaOpen = true;
			},
		},
		{
			id: 'new-browser-tab',
			label: 'Browser',
			icon: 'browser',
			run: (): void => openBrowserTabCommand(workstreamId),
		},
	]);

	const automations = $derived(
		workstreamLiveAutomationsQuery.data(workstreamId, activeSessionQuery.data),
	);

	$effect.pre(() => loadBrowserTabsCommand(workstreamId));
	const agentSessionId = $derived(page.url.searchParams.get('agent'));
	const repositoryScopeReady = $derived(workstreamsLoadedQuery.data);
	const workstream = $derived(workstreamByIdQuery.data(workstreamId));
	const project = $derived(workstreamProjectQuery.data(workstreamId));
	const repositoryContext = $derived(repositoryContextQuery.data(workstreamId));
	const worktreePending = $derived(worktreePendingQuery.data(workstreamId));
	const checkoutHealthy = $derived(checkoutHealthQuery.data(workstreamId).state === 'healthy');
	const checkoutReady = $derived(repositoryScopeReady && !worktreePending && checkoutHealthy);
	const mediaReady = $derived(checkoutReady && workstream !== null);
	const changeTotals = $derived(changeTotalsQuery.data[workstreamId] ?? null);
	const provisioning = $derived(provisioningRecordQuery.data(workstreamId));
	const provisioningRetrying = $derived(provisioningRetryingQuery.data(workstreamId));
	const creationPending = $derived(workstreamCreationPendingQuery.data);
	const creationContext = $derived(workstreamCreationContextQuery.data);
	const extensionWorkstream = $derived(extensionWorkstreamQuery.data);
	const extensionGeneration = $derived(extensionActivationGenerationQuery.data);
	const extensionReady = $derived(extensionRuntimeReadyQuery.data(workstreamId));
	const repositoryExtensionRegistered = $derived(
		inspectorPanelsQuery.data.some(({ id }) => id === 'malini.repository.files-panel'),
	);
	const remotePullRequestsSupported = $derived(
		repositoryContext !== null && supportsRemotePullRequests(repositoryContext.repo),
	);
	const provisioningStatus = $derived(
		provisioningTopBarStatus(provisioning, provisioningRetrying, () =>
			retryProvisioningCommand(workstreamId),
		),
	);
	const setupStatus = $derived(
		provisioningStatus ??
			setupStepTopBarStatus(
				workstreamSetupStepsQuery.data(workstreamId, {
					checkout: autofixTurnQuery.data(workstreamId, 'checkout'),
					install: autofixTurnQuery.data(workstreamId, 'install'),
				}),
				workstream?.branch ?? null,
				{
					onCheckoutAction: (kind) =>
						runCheckoutActionCommand(workstreamId, kind, {
							onAutofix: () => autofixCommand(workstreamId, { subject: 'checkout' }),
							onReport: () =>
								reportCheckoutProblemCommand(
									workstreamId,
									checkoutHealthQuery.data(workstreamId).said,
								),
						}),
					onAutofixInstall: () => autofixCommand(workstreamId, { subject: 'install' }),
					onDismissInstall: () => dismissDependencyInstallCommand(workstreamId),
				},
			),
	);
	const inspectedWorkstream = $derived<ExtensionWorkstream | null>(
		workstream
			? {
					id: workstream.id,
					path: workstream.path,
					repositoryPath: workstream.path,
					...(project?.repoPath ? { repositoryRootPath: project.repoPath } : {}),
					...(repositoryContext?.repo.fullName
						? { repositoryFullName: repositoryContext.repo.fullName }
						: {}),
					branch: workstream.branch,
					baseBranch: workstream.baseBranch,
				}
			: null,
	);

	$effect(() => (mediaReady ? keepContextMediaFreshHook(workstreamId) : undefined));

	function archiveWorkstream(): void {
		if (workstream) archiveWorkstreamCommand(workstream, announceWorkstreamLifecycleCommand);
	}

	function autofixInspector(id: string, said: string): void {
		autofixCommand(id, {
			subject: 'inspector',
			said,
			then: () => {
				retryExtensionRuntimeCommand(id);
				refreshWorkstreamsCommand();
				refreshRepositoriesCommand();
			},
		});
	}
</script>

<WorkstreamChatBridge {workstreamId}>
	{#snippet children(chat)}
		<WorkstreamTopBarStatus
			{workstreamId}
			{agentSessionId}
			{extensionWorkstream}
			{extensionGeneration}
			{extensionReady}
			{repositoryScopeReady}
			{remotePullRequestsSupported}
			{repositoryExtensionRegistered}
			agentStatus={chat.agentStatus}
			overrideStatus={setupStatus}
			ongitstatusstale={() => loadWorkstreamGitStatusCommand(workstreamId)}
			onarchive={archiveWorkstream}
		/>
	{/snippet}
</WorkstreamChatBridge>

<WorkstreamInspector
	{workstreamId}
	workstream={inspectedWorkstream}
	activationReady={checkoutReady}
	{changeTotals}
	creationContext={(id) => (creationPending(id) ? (creationContext(id) ?? {}) : null)}
	oncreationannounced={consumeWorkstreamCreationCommand}
	autofixing={autofixTurnQuery.data(workstreamId, 'inspector')}
	onautofix={autofixInspector}
	{builtInPanels}
	{panelActions}
	tabActions={(panelId, shownPanelId) => browserTabActions(workstreamId, panelId, shownPanelId)}
	belowGutter={automations.length > 0 ? automationsHere : undefined}
	board={checkoutReady ? widgetsHere : undefined}
/>

{#snippet automationsHere()}
	<AutomationGutterRows entries={automations} {workstreamId} />
{/snippet}

{#snippet widgetsHere()}
	<WidgetBoard
		{workstreamId}
		onopen={(url) => openBrowserUrlCommand(workstreamId, url)}
		onnew={(prompt, inNewChat) =>
			shipPromptCommand({ workstreamId, prompt, subject: 'Widget', inNewChat })}
		onshare={remotePullRequestsSupported
			? (widget, inNewChat) => makeWidgetDefaultCommand(workstreamId, widget, inNewChat)
			: undefined}
		plan={repositoryContext ? planHere : undefined}
		planHeader={repositoryContext ? planSyncHere : undefined}
		planHref={repositoryContext ? repositoryHref(repositoryContext.repo.id) : undefined}
	/>
{/snippet}

{#snippet planSyncHere()}
	{#if repositoryContext}
		<PlanSyncSwitch repositoryFullName={repositoryContext.repo.fullName} withPeople={false} />
	{/if}
{/snippet}

{#snippet planHere(size: WidgetSize)}
	{#if repositoryContext}
		{@const repository = repositoryContext.repo}
		<PlanWidget
			{repository}
			standingOf={workstreamStandingQuery.of}
			{size}
			currentWorkstreamId={workstreamId}
			onstart={(initiative, dependency) =>
				startDependencyWorkstreamCommand(initiative, dependency, repository)}
			onopen={() => goto(repositoryHref(repository.id))}
		/>
	{/if}
{/snippet}

<WorkstreamPathContextMenu {workstreamId} />

{#if mediaOpen}
	<MediaGallery
		{workstreamId}
		onclose={() => (mediaOpen = false)}
		onopenfile={(path) => openBrowserUrlCommand(workstreamId, worktreePageUrl(workstreamId, path))}
	/>
{/if}
