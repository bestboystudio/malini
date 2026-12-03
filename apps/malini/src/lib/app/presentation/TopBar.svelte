<script lang="ts">
	import { onMount } from 'svelte';
	import { cubicOut, quartOut } from 'svelte/easing';
	import type { TransitionConfig } from 'svelte/transition';
	import { navigating, page } from '$shared/router/state';
	import { AUTOMATIONS_HREF, TOOLS_HREF } from '$shared/router/routes-hrefs';
	import {
		historyIndexFromState,
		navigationHistoryTargetLedger,
	} from '$shared/router/history-ledger';
	import { BusyIcon, Icon } from '$hyper-ui/icons';
	import { Button } from '$hyper-ui/components/button';
	import { Popover } from '$hyper-ui/components/popover';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import ForegroundActivityIndicator from './ForegroundActivityIndicator.svelte';
	import { PROGRESS_DOT_CLASS } from './progress-dot-class';
	import { hydrateSidebarCommand } from '$lib/app/application/commands/hydrate-sidebar.command';
	import { openExternalUrlCommand } from '$lib/app/application/commands/open-external-url.command';
	import { toggleSidebarCommand } from '$lib/app/application/commands/toggle-sidebar.command';
	import { sidebarCollapsedQuery } from '$lib/app/application/queries/sidebar-collapsed.query.svelte';
	import { sidebarOverlayQuery } from '$lib/app/application/queries/sidebar-overlay.query.svelte';
	import { sidebarPresenceQuery } from '$lib/app/application/queries/sidebar-presence.query.svelte';
	import { sidebarWidthQuery } from '$lib/app/application/queries/sidebar-width.query.svelte';
	import { onboardingQuery } from '$lib/app/application/queries/onboarding.query.svelte';
	import {
		globalTopBarActionMatchesPathname,
		globalTopBarBandSlotHost,
		globalTopBarGithubStatus,
		type GlobalTopBarAction,
		type GlobalTopBarStatusAction,
		type GlobalTopBarStatusDetailAction,
		type GlobalTopBarStatusHeadline,
	} from '$shared/shell/global-topbar-actions.svelte';
	import { disarmOnDismiss } from '$shared/shell/armed-confirmation';
	import { GITHUB_STATUS_URL } from '$contract/github-failure';
	import {
		connectionProblemQuery,
		watchGithubReachHook,
	} from '$shared/repositories/repositories.api';
	import { inspectorDock } from '$shared/shell/inspector-dock.svelte';
	import { loadAutomationsCommand } from '$lib/automations/application/commands/load-automations.command';
	import { watchAutomationsHook } from '$lib/automations/application/hooks/watch-automations.hook';
	import { liveAutomationsStatus } from '$lib/automations/automations.api';

	interface Props {
		actions?: readonly GlobalTopBarAction[];
	}

	let { actions = [] }: Props = $props();

	onMount(() => {
		hydrateSidebarCommand();
		loadAutomationsCommand();
		const stopWatchingAutomations = watchAutomationsHook();
		const stopWatchingGithub = watchGithubReachHook();
		return () => {
			stopWatchingAutomations();
			stopWatchingGithub();
		};
	});

	const automations = $derived(liveAutomationsStatus());

	const targetPathname = $derived(navigating.to?.url?.pathname ?? page.url.pathname);
	const routeTransitionPending = $derived(navigating.to !== null);
	const sidebarCollapsed = $derived(sidebarCollapsedQuery.data);
	const sidebarShown = $derived(!sidebarCollapsed || sidebarOverlayQuery.data);
	const sidebarMounted = $derived(sidebarPresenceQuery.data);
	const chromeHidden = $derived(onboardingQuery.data.picking);
	const leftClusterTucked = $derived(sidebarCollapsed || !sidebarMounted);
	const canNavigateBack = $derived.by(() => {
		void page.url;
		const index = historyIndexFromState(history.state);
		return index !== null && index > 0;
	});
	const canNavigateForward = $derived.by(() => {
		void page.url;
		return navigationHistoryTargetLedger.adjacent('forward', history.state) !== null;
	});
	const visibleActions = $derived(
		actions.filter((action) => globalTopBarActionMatchesPathname(action, targetPathname)),
	);
	const dockWidth = $derived(inspectorDock.width);
	const githubStatus = $derived(globalTopBarGithubStatus.current);
	const githubOwner = $derived(globalTopBarGithubStatus.owner);
	const githubPanelHeadline = $derived(
		githubStatus?.title ??
			githubStatus?.branch ??
			(githubStatus?.reference ? 'Pull request' : 'No pull request'),
	);
	let githubZoneElement: HTMLDivElement | undefined = $state();
	let githubDisclosureElement: HTMLButtonElement | undefined = $state();
	let githubPopoverOpen = $state(false);
	let githubPopoverAnchor = $state({ x: 0, y: 0 });
	let armedDetailId = $state<string | null>(null);

	const PRIMARY_ARM_ID = 'github-primary';
	const GITHUB_STATUS_ACTION: GlobalTopBarStatusAction = {
		label: 'Status',
		ariaLabel: 'Open GitHub Status',
		tone: 'secondary',
		disabled: false,
		onInvoke: () => openExternalUrlCommand(GITHUB_STATUS_URL),
	};
	const SECONDARY_ARM_ID = 'github-secondary';
	const connection = $derived(connectionProblemQuery.data);
	const githubHeadline = $derived<GlobalTopBarStatusHeadline | null>(
		connection
			? { tone: 'needs-you', busy: false, label: connection.label, detail: null, tooltip: null }
			: (githubStatus?.headline ?? null),
	);
	const githubPrimary = $derived(connection ? null : (githubStatus?.action ?? null));
	const githubSecondary = $derived(
		connection
			? connection.github
				? GITHUB_STATUS_ACTION
				: null
			: (githubStatus?.secondaryAction ?? null),
	);
	const githubDetailActions = $derived(githubStatus?.detailActions ?? []);
	const githubRemoteFailure = $derived(githubStatus?.remoteFailure ?? null);
	const armableIds = $derived([
		...(githubPrimary?.confirmLabel ? [PRIMARY_ARM_ID] : []),
		...(githubSecondary?.confirmLabel ? [SECONDARY_ARM_ID] : []),
		...githubDetailActions.filter((detail) => detail.confirmLabel).map((detail) => detail.id),
	]);
	const githubDisclosureLabel = $derived(
		githubStatus?.reference ? `Pull request ${githubStatus.reference} detail` : 'Repository detail',
	);

	$effect(() => {
		if (!githubStatus) githubPopoverOpen = false;
	});

	$effect(() => {
		if (armedDetailId && armableIds.includes(armedDetailId)) return;
		disarmDetail();
	});

	function disarmDetail(): void {
		armedDetailId = null;
	}

	$effect(() => {
		if (!armedDetailId) return;
		return disarmOnDismiss(disarmDetail);
	});

	$effect(() => {
		if (routeTransitionPending) githubPopoverOpen = false;
	});

	function toggleGithubPopover(): void {
		if (githubPopoverOpen) {
			closeGithubPopover();
			return;
		}
		const rect = githubZoneElement?.getBoundingClientRect();
		if (rect) githubPopoverAnchor = { x: rect.right - 300, y: rect.bottom + 6 };
		githubPopoverOpen = true;
	}

	function closeGithubPopover(): void {
		githubPopoverOpen = false;
	}

	const prefersReducedMotion = (): boolean =>
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	function fadeOnly(duration: number): TransitionConfig {
		return { duration, css: (t) => `opacity: ${t};` };
	}

	const textOutDuration = (): number => (prefersReducedMotion() ? 120 : 140);

	function textIn(_node: Element): TransitionConfig {
		if (document.hidden) return {};
		const delay = textOutDuration();
		if (prefersReducedMotion()) return { ...fadeOnly(160), delay };
		return {
			delay,
			duration: 220,
			easing: quartOut,
			css: (t, u) => `opacity: ${t}; translate: 0 ${u * 5}px;`,
		};
	}

	function textOut(_node: Element): TransitionConfig {
		if (document.hidden) return {};
		if (prefersReducedMotion()) return fadeOnly(textOutDuration());
		return {
			duration: textOutDuration(),
			easing: cubicOut,
			css: (t, u) => `opacity: ${t}; translate: 0 ${u * -5}px;`,
		};
	}

	function actionIn(_node: Element): TransitionConfig {
		if (document.hidden) return {};
		if (prefersReducedMotion()) return fadeOnly(160);
		return {
			duration: 220,
			easing: quartOut,
			css: (t, u) => `opacity: ${t}; scale: ${1 - u * 0.06};`,
		};
	}

	function actionOut(_node: Element): TransitionConfig {
		if (document.hidden) return {};
		if (prefersReducedMotion()) return fadeOnly(120);
		return {
			duration: 140,
			easing: cubicOut,
			css: (t, u) => `opacity: ${t}; scale: ${1 - u * 0.06};`,
		};
	}

	function statusText(headline: GlobalTopBarStatusHeadline): string {
		return headline.detail ? `${headline.label} · ${headline.detail}` : headline.label;
	}

	function onStatusActionClicked(action: GlobalTopBarStatusAction, armId: string): void {
		if (action.disabled) return;
		if (action.confirmLabel && armedDetailId !== armId) {
			armedDetailId = armId;
			return;
		}
		disarmDetail();
		closeGithubPopover();
		void action.onInvoke();
	}

	function onBarActionClicked(action: GlobalTopBarAction): void {
		if (action.disabled || action.busy) return;
		closeGithubPopover();
		void action.onInvoke();
	}

	function openPullRequestUrl(url: string): void {
		closeGithubPopover();
		openExternalUrlCommand(url);
	}

	function onDetailActionClicked(detail: GlobalTopBarStatusDetailAction): void {
		if (detail.disabled) return;
		if (detail.confirmLabel && armedDetailId !== detail.id) {
			armedDetailId = detail.id;
			return;
		}
		disarmDetail();
		closeGithubPopover();
		void detail.onInvoke();
	}
</script>

{#snippet statusAction(action: GlobalTopBarStatusAction, armId: string, testId: string)}
	{@const armed = armedDetailId === armId}
	<Tooltip content={action.tooltip ?? ''} placement="bottom" suppressed={!action.tooltip}>
		<Button
			variant={action.tone}
			size="sm"
			radius="md"
			bordered={action.tone === 'secondary'}
			class="topbar-git__action"
			data-tone={action.tone}
			data-armed={armed ? 'true' : undefined}
			disabled={action.disabled || routeTransitionPending}
			ariaLabel={armed && action.confirmLabel ? action.confirmLabel : action.ariaLabel}
			data-testid={testId}
			onclick={() => onStatusActionClicked(action, armId)}
		>
			{armed && action.confirmLabel ? action.confirmLabel : action.label}
		</Button>
	</Tooltip>
{/snippet}

{#snippet githubDisclosure(label: string)}
	<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-git__disclosure` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
	<button
		bind:this={githubDisclosureElement}
		type="button"
		class="topbar-git__disclosure"
		data-stale={githubRemoteFailure ? '' : undefined}
		data-testid="global-topbar-github-status"
		aria-label={[
			label === githubStatus?.reference ? null : label,
			githubDisclosureLabel,
			githubRemoteFailure ? 'remote status is stale' : null,
		]
			.filter(Boolean)
			.join(', ')}
		aria-haspopup="dialog"
		aria-expanded={githubPopoverOpen}
		onclick={toggleGithubPopover}
	>
		<span class="topbar-git__label">{label}</span>
	</button>
{/snippet}

{#snippet githubReference(reference: string, url: string | null)}
	{#if url}
		<a
			href={url}
			class="topbar-git__reference"
			aria-label={`Open pull request ${reference} on GitHub`}
			data-testid="global-topbar-github-reference"
			onclick={closeGithubPopover}
		>
			{reference}
		</a>
	{:else}
		<span class="topbar-git__reference">{reference}</span>
	{/if}
{/snippet}

<nav
	class="global-topbar"
	aria-label="Global actions"
	data-native-drag-region
	data-testid="global-topbar"
	data-sidebar-collapsed={sidebarCollapsed ? '' : undefined}
	data-sidebar-docked={leftClusterTucked ? undefined : ''}
	style:--shell-sidebar-width="{sidebarWidthQuery.data}px"
>
	<div
		class="topbar-left"
		class:topbar-left--collapsed={leftClusterTucked}
		data-testid="global-topbar-left"
	>
		{#if sidebarMounted}
			<Tooltip content={sidebarShown ? 'Hide sidebar' : 'Show sidebar'} placement="bottom">
				<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-chrome` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
				<button
					type="button"
					class="topbar-chrome"
					aria-label={sidebarShown ? 'Hide sidebar' : 'Show sidebar'}
					aria-expanded={sidebarShown}
					data-testid="global-topbar-sidebar-toggle"
					data-sidebar-toggle
					onclick={toggleSidebarCommand}
				>
					<Icon name="sidebar" />
				</button>
			</Tooltip>
			<Tooltip content={automations.label} placement="bottom">
				<a
					href={AUTOMATIONS_HREF}
					class="topbar-chrome relative"
					aria-label={automations.label}
					data-testid="global-topbar-automations"
				>
					<Icon name="workflow" />
					{#if automations.dot}
						<span
							class={[
								'absolute top-[5px] right-[5px] h-1.5 w-1.5 rounded-full',
								PROGRESS_DOT_CLASS[automations.dot],
							]}
							aria-hidden="true"
						></span>
					{/if}
				</a>
			</Tooltip>
			<Tooltip content="Tools" placement="bottom">
				<a
					href={TOOLS_HREF}
					class="topbar-chrome"
					aria-label="Tools"
					data-testid="global-topbar-tools"
				>
					<Icon name="puzzle" />
				</a>
			</Tooltip>
		{/if}
		{#if !chromeHidden}
			<div class="topbar-history">
				<Tooltip content="Go back" placement="bottom">
					<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-chrome` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
					<button
						type="button"
						class="topbar-chrome"
						disabled={!canNavigateBack}
						aria-label="Go back"
						data-testid="global-topbar-history-back"
						onclick={() => history.back()}
					>
						<Icon name="chevron-left" />
					</button>
				</Tooltip>
				<Tooltip content="Go forward" placement="bottom">
					<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-chrome` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
					<button
						type="button"
						class="topbar-chrome"
						disabled={!canNavigateForward}
						aria-label="Go forward"
						data-testid="global-topbar-history-forward"
						onclick={() => history.forward()}
					>
						<Icon name="chevron-right" />
					</button>
				</Tooltip>
			</div>
		{/if}
	</div>
	<div
		class="topbar-band-slot"
		data-testid="global-topbar-band-slot"
		use:globalTopBarBandSlotHost
	></div>
	<div
		class="topbar-right"
		data-docked={dockWidth === null ? undefined : ''}
		data-inspector-dock
		style={dockWidth === null ? undefined : `--dock-width: ${dockWidth}px;`}
		data-testid="global-topbar-right"
	>
		{#each visibleActions as action (action.id)}
			<Tooltip content={action.tooltip} placement="bottom">
				<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-action` and `github-panel__link` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
				<button
					type="button"
					class="topbar-action"
					data-tone={action.tone ?? 'secondary'}
					disabled={action.disabled || action.busy || routeTransitionPending}
					aria-label={action.ariaLabel}
					aria-busy={action.busy || undefined}
					data-testid={action.testId ?? `global-topbar-action-${action.id}`}
					onclick={() => onBarActionClicked(action)}
				>
					{#if action.busy}
						<BusyIcon size={12} />
					{/if}
					<span>{action.label}</span>
				</button>
			</Tooltip>
		{/each}
		{#if githubHeadline || githubStatus?.reference || githubPrimary || githubSecondary}
			<div
				bind:this={githubZoneElement}
				class="topbar-git"
				data-zone={githubHeadline?.tone ?? 'idle'}
				data-testid="global-topbar-github"
			>
				{#key githubOwner}
					{#if githubHeadline}
						{@const text = statusText(githubHeadline)}
						{@const reference = githubStatus?.reference ?? null}
						<Tooltip
							content={githubRemoteFailure ?? githubHeadline.tooltip ?? text}
							placement="bottom"
							onlyWhenTruncated={!githubRemoteFailure && !githubHeadline.tooltip}
							class="min-w-0 flex-1"
						>
							<span
								class="topbar-git__status"
								role="status"
								aria-label={text}
								data-tone={githubHeadline.tone}
								data-testid="global-topbar-github-headline"
							>
								{#key `${githubHeadline.busy} ${githubHeadline.label}`}
									<span class="topbar-git__line" in:textIn out:textOut>
										<span class="topbar-git__text">
											<span class="topbar-git__head">
												{#if githubHeadline.busy}
													<BusyIcon size={12} />
												{/if}
												{#if reference}
													{@render githubDisclosure(githubHeadline.label)}
												{:else}
													<span class="topbar-git__label">{githubHeadline.label}</span>
												{/if}
											</span>
											{#if reference || githubHeadline.detail}
												<span class="topbar-git__meta">
													{#if reference}
														{@render githubReference(reference, githubStatus?.url ?? null)}
													{/if}
													{#if reference && githubHeadline.detail}
														<span aria-hidden="true">·</span>
													{/if}
													{#if githubHeadline.detail}
														<span class="topbar-git__detail">
															{#key githubHeadline.detail}
																<span in:textIn out:textOut>{githubHeadline.detail}</span>
															{/key}
														</span>
													{/if}
												</span>
											{/if}
										</span>
									</span>
								{/key}
							</span>
						</Tooltip>
					{:else if githubStatus?.reference}
						<span class="topbar-git__line">
							{@render githubDisclosure(githubStatus.reference)}
						</span>
					{/if}
					{#if githubPrimary || githubSecondary}
						<span class="topbar-git__action-slot" in:actionIn out:actionOut>
							{#if githubSecondary}
								{@render statusAction(
									githubSecondary,
									SECONDARY_ARM_ID,
									'global-topbar-github-secondary-action',
								)}
							{/if}
							{#if githubPrimary}
								{@render statusAction(githubPrimary, PRIMARY_ARM_ID, 'global-topbar-github-action')}
							{/if}
						</span>
					{/if}
				{/key}
			</div>
		{/if}
		{#if githubStatus}
			<Popover
				open={githubPopoverOpen}
				x={githubPopoverAnchor.x}
				y={githubPopoverAnchor.y}
				anchor={githubDisclosureElement ?? null}
				onclose={closeGithubPopover}
				label={githubDisclosureLabel}
				panelClass="rounded-xl border-[0.5px] border-surface-elevated-border bg-surface-elevated"
				testId="global-topbar-github-popover"
				owner="global-topbar-github"
			>
				{#snippet children()}
					<div class="github-panel">
						<div class="github-panel__header">
							<div class="github-panel__identity">
								{#if githubStatus.reference}
									<span class="github-panel__reference">{githubStatus.reference}</span>
								{/if}
								<span class="github-panel__title">
									{githubPanelHeadline}
								</span>
							</div>
							{#if githubStatus.branch && githubStatus.branch !== githubPanelHeadline}
								<p class="github-panel__branch">{githubStatus.branch}</p>
							{/if}
						</div>

						{#if githubRemoteFailure}
							<div
								class="github-panel__stale"
								data-testid="global-topbar-github-remote-failure"
								role="status"
							>
								<span class="tone-dot" data-tone="warning" aria-hidden="true"></span>
								<span class="github-panel__stale-detail">{githubRemoteFailure}</span>
							</div>
						{/if}

						{#if githubStatus.checksSummary || githubStatus.checks.length > 0}
							<div class="github-panel__section">
								<div class="github-panel__section-head">
									<span>Checks</span>
									<span class="github-panel__section-meta">{githubStatus.checksSummary}</span>
								</div>
								{#if githubStatus.checks.length > 0}
									<ul class="github-panel__checks">
										{#each githubStatus.checks as check (check.id)}
											<li class="github-panel__check" data-blocking={check.blocking}>
												<span class="tone-dot" data-tone={check.tone} aria-hidden="true"></span>
												<span class="github-panel__check-name">{check.name}</span>
												<span class="github-panel__check-detail">{check.detail}</span>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
						{/if}

						{#if githubStatus.changes || githubStatus.review || githubStatus.todos}
							<ul class="github-panel__notes">
								{#if githubStatus.changes}
									<li class="github-panel__note">
										<span
											class="tone-dot"
											data-tone={githubStatus.changes.tone}
											aria-hidden="true"
										></span>
										<span>Changes</span>
										<span class="github-panel__note-value">{githubStatus.changes.label}</span>
									</li>
								{/if}
								{#if githubStatus.review}
									<li class="github-panel__note">
										<span
											class="tone-dot"
											data-tone={githubStatus.review.tone}
											aria-hidden="true"
										></span>
										<span>Review</span>
										<span class="github-panel__note-value">{githubStatus.review.label}</span>
									</li>
								{/if}
								{#if githubStatus.todos}
									<li class="github-panel__note">
										<span
											class="tone-dot"
											data-tone={githubStatus.todos.tone}
											aria-hidden="true"
										></span>
										<span>Todos</span>
										<span class="github-panel__note-value">{githubStatus.todos.label}</span>
									</li>
								{/if}
							</ul>
						{/if}

						<div class="github-panel__footer">
							{#if githubStatus.url}
								{@const url = githubStatus.url}
								<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-action` and `github-panel__link` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
								<button
									type="button"
									class="github-panel__link"
									data-testid="global-topbar-github-open"
									onclick={() => openPullRequestUrl(url)}
								>
									Open on GitHub
								</button>
							{/if}
							{#each githubDetailActions as detail (detail.id)}
								{@const armed = armedDetailId === detail.id}
								<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- the top bar draws `topbar-action` and `github-panel__link` from this component's own scoped style block, and Svelte scoping does not reach a child component's element, so a Button here would render unstyled. -->
								<button
									type="button"
									class="github-panel__link"
									disabled={detail.disabled || undefined}
									data-armed={armed || undefined}
									data-testid={`global-topbar-github-detail-${detail.id}`}
									onclick={() => onDetailActionClicked(detail)}
								>
									{armed ? detail.confirmLabel : detail.label}
								</button>
							{/each}
						</div>
					</div>
				{/snippet}
			</Popover>
		{/if}
		<ForegroundActivityIndicator />
	</div>
</nav>

<style>
	.global-topbar {
		--topbar-side-reserve: 0px;
		display: none;
	}

	:global(html[data-native-shell='true']) .global-topbar {
		--topbar-side-reserve: var(--native-traffic-light-clearance);
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		display: grid;
		grid-template-columns:
			var(--topbar-side-reserve)
			minmax(0, min(48vw, 680px))
			minmax(0, 1fr)
			auto;
		align-items: center;
		height: var(--native-titlebar-safe-area);
		z-index: 50;
		background: transparent;
		border-bottom: none;
		padding-right: 12px;

		pointer-events: none;
	}

	:global(html[data-native-shell='true']) .global-topbar > * {
		pointer-events: auto;
	}

	:global(html[data-native-shell='true']) .global-topbar[data-sidebar-docked] {
		grid-template-columns:
			0px
			minmax(0, var(--shell-sidebar-width))
			minmax(0, 1fr)
			auto;
	}

	:global(html[data-native-shell='true']) .global-topbar[data-sidebar-collapsed] {
		grid-template-columns:
			max-content
			0px
			minmax(0, 1fr)
			auto;
	}

	:global(html[data-native-shell='true']) .global-topbar .topbar-left {
		pointer-events: none;
	}

	.topbar-left {
		grid-column: 1 / 3;
		display: flex;
		min-width: 0;
		align-items: center;
		gap: calc(4px / var(--native-zoom, 1));
		padding-left: var(--native-traffic-light-clearance);
		padding-right: calc(6px / var(--native-zoom, 1));
	}

	.topbar-history {
		display: flex;
		align-items: center;
		gap: calc(2px / var(--native-zoom, 1));
		margin-left: auto;
	}

	.topbar-left--collapsed .topbar-history {
		margin-left: 0;
	}

	.topbar-chrome {
		display: inline-flex;
		height: calc(28px / var(--native-zoom, 1));
		width: calc(28px / var(--native-zoom, 1));
		flex-shrink: 0;
		cursor: pointer;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: calc(7px / var(--native-zoom, 1));
		background: transparent;
		padding: 0;
		color: var(--color-fg-secondary);
		pointer-events: auto;
		transition: color var(--default-transition-duration) ease;
	}

	.topbar-chrome :global(svg) {
		height: calc(16px / var(--native-zoom, 1));
		width: calc(16px / var(--native-zoom, 1));
	}

	.topbar-chrome:hover:not(:disabled) {
		background: var(--color-surface-150-hover);
		color: var(--color-fg-default);
	}

	.topbar-chrome:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--color-button-primary) 40%, transparent);
		outline-offset: 1px;
	}

	.topbar-chrome:disabled {
		cursor: default;
		color: var(--color-button-disabled-content);
	}

	.topbar-band-slot {
		grid-column: 3;
		display: flex;
		min-width: 0;
		align-items: center;
		overflow: hidden;
		padding-left: 12px;
	}

	:global(html[data-native-shell='true']) .global-topbar[data-sidebar-docked] .topbar-band-slot {
		padding-left: 4px;
	}

	.topbar-band-slot:empty {
		pointer-events: none;
	}

	.topbar-right {
		grid-column: 4;
		display: flex;
		width: max-content;
		max-width: min(400px, calc(50vw - 128px));
		min-width: 0;
		align-items: center;
		justify-self: end;
		gap: 4px;
	}

	.topbar-right[data-docked] {
		--dock-ink: var(--color-fg-secondary);
		--dock-tint: transparent;
		--dock-edge: color-mix(in srgb, var(--color-border-default) 60%, transparent);
		--dock-stripe: light-dark(var(--color-surface-root-selected), var(--color-surface-50-border));
		align-self: end;
		width: var(--dock-width);
		max-width: none;
		height: calc(var(--native-titlebar-safe-area) + 40px);
		margin-bottom: -52px;
		border: 0.5px solid var(--dock-edge);
		border-bottom: 0;
		border-radius: var(--radius-2xl) var(--radius-2xl) 0 0;
		background: linear-gradient(var(--dock-tint), var(--dock-tint)), var(--color-surface-root);
		padding: 0 16px 24px;
		position: relative;
		isolation: isolate;
	}

	.topbar-right[data-docked]::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		background: repeating-linear-gradient(225deg, var(--dock-stripe) 0 1px, transparent 0 50%) 0 0 /
			8px 8px;
		mask-image: linear-gradient(
			to bottom,
			black,
			color-mix(in srgb, black 35%, transparent) calc(100% - 24px)
		);
		pointer-events: none;
	}

	.topbar-git {
		animation: topbar-status-enter 240ms var(--ease-out);
	}

	@keyframes topbar-status-enter {
		from {
			opacity: 0;
			translate: 0 8px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		@keyframes topbar-status-enter {
			from {
				opacity: 0;
			}
		}
	}

	.topbar-right[data-docked]:has(.topbar-git[data-zone='ready']) {
		--dock-ink: var(--color-success-content);
		--dock-tint: var(--color-success);
	}

	.topbar-right[data-docked]:has(.topbar-git[data-zone='needs-you']) {
		--dock-ink: var(--color-warning-content);
		--dock-tint: var(--color-warning);
	}

	.topbar-right[data-docked]:has(.topbar-git[data-zone='queued']) {
		--dock-ink: var(--color-queued-content);
		--dock-tint: color-mix(in srgb, var(--color-queued-content) 12%, transparent);
	}

	.topbar-right[data-docked]:has(.topbar-git[data-zone='merged']) {
		--dock-ink: var(--color-merged-content);
		--dock-tint: color-mix(in srgb, var(--color-merged-content) 10%, transparent);
	}

	.topbar-right[data-docked]:has(.topbar-git:not([data-zone='idle'], [data-zone='asks'])) {
		--dock-edge: color-mix(in srgb, var(--dock-ink) 40%, transparent);
		--dock-stripe: color-mix(in srgb, var(--dock-ink) 16%, transparent);
	}

	.topbar-right[data-docked] .topbar-git {
		flex: 1 1 auto;
	}

	.topbar-right :global(.foreground-activity) {
		min-width: 0;
		flex: 1 1 auto;
	}

	.topbar-action {
		display: inline-flex;
		flex-shrink: 0;
		height: var(--topbar-control-height, 26px);
		cursor: pointer;
		align-items: center;
		gap: 6px;
		border: 0.5px solid var(--color-button-secondary-border);
		border-radius: var(--topbar-control-radius, 7px);
		background: color-mix(in srgb, var(--color-surface-150) 68%, transparent);
		padding: 0 10px;
		font-size: var(--text-2xs);
		font-weight: 500;
		color: var(--color-fg-secondary);
		transition:
			border-color var(--default-transition-duration) ease,
			color var(--default-transition-duration) ease;
	}

	.topbar-action[data-tone='primary'] {
		border-color: transparent;
		background: var(--color-button-primary);
		color: var(--color-button-primary-content);
	}

	.topbar-action:hover:not(:disabled) {
		background: var(--color-button-secondary-hover);
		color: var(--color-fg-default);
	}

	.topbar-action[data-tone='primary']:hover:not(:disabled) {
		background: var(--color-button-primary-hover);
		color: var(--color-button-primary-content);
	}

	.topbar-action:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--color-button-primary) 40%, transparent);
		outline-offset: 1px;
	}

	.topbar-action:disabled {
		cursor: not-allowed;
		border-color: transparent;
		background: var(--color-button-disabled);
		color: var(--color-button-disabled-content);
	}

	.topbar-action[aria-busy='true'] {
		cursor: progress;
		border-color: transparent;
		background: var(--color-button-secondary-busy);
		color: var(--color-fg-default);
	}

	.topbar-action[data-tone='primary'][aria-busy='true'] {
		background: var(--color-button-primary-busy);
		color: var(--color-button-primary-busy-content);
	}

	.tone-dot {
		display: inline-block;
		height: 6px;
		width: 6px;
		flex-shrink: 0;
		border-radius: 9999px;
		background: var(--color-fg-tertiary);
	}

	.tone-dot[data-tone='progress'] {
		background: var(--color-fg-tertiary);
	}

	.tone-dot[data-tone='success'] {
		background: var(--color-success-content);
	}

	.tone-dot[data-tone='warning'] {
		background: var(--color-warning-content);
	}

	.tone-dot[data-tone='danger'] {
		background: var(--color-error-content);
	}

	.topbar-git {
		--zone-ink: var(--color-fg-secondary);
		--zone-tint: transparent;
		--zone-edge: var(--color-button-secondary-border);
		--zone-hover: var(--color-button-secondary-hover);
		--zone-stripe: light-dark(var(--color-surface-root-selected), var(--color-surface-50-border));
		--topbar-control-height: 24px;
		--topbar-control-radius: var(--radius-md);
		display: flex;
		height: 32px;
		min-width: 0;
		align-items: center;
		gap: 10px;
	}

	.topbar-git[data-zone='ready'] {
		--zone-ink: var(--color-success-content);
		--zone-tint: var(--color-success);
	}

	.topbar-git[data-zone='needs-you'] {
		--zone-ink: var(--color-warning-content);
		--zone-tint: var(--color-warning);
	}

	.topbar-git[data-zone='queued'] {
		--zone-ink: var(--color-queued-content);
		--zone-tint: color-mix(in srgb, var(--color-queued-content) 12%, transparent);
	}

	.topbar-git[data-zone='merged'] {
		--zone-ink: var(--color-merged-content);
		--zone-tint: color-mix(in srgb, var(--color-merged-content) 10%, transparent);
	}

	.topbar-git:not([data-zone='idle'], [data-zone='asks']) {
		--zone-edge: color-mix(in srgb, var(--zone-ink) 30%, transparent);
		--zone-hover: color-mix(in srgb, var(--zone-ink) 10%, transparent);
		--zone-stripe: color-mix(in srgb, var(--zone-ink) 16%, transparent);
		--color-button-primary: var(--zone-ink);
		--color-button-primary-hover: color-mix(in srgb, var(--zone-ink) 88%, transparent);
	}

	.topbar-right:not([data-docked]) .topbar-git {
		height: 32px;
		border: 0.5px solid var(--zone-edge);
		border-radius: 8px;
		background:
			repeating-linear-gradient(225deg, var(--zone-stripe) 0 1px, transparent 0 50%) 0 0 / 8px 8px,
			linear-gradient(var(--zone-tint), var(--zone-tint)),
			color-mix(in srgb, var(--color-surface-150) 68%, transparent);
		padding: 0 4px 0 10px;
	}

	.topbar-right:not([data-docked])
		.topbar-git
		> :global(:last-child:not(.topbar-git__action-slot)) {
		margin-right: 6px;
	}

	.topbar-git__status,
	.topbar-git__detail {
		display: grid;
		min-width: 0;
		grid-template-columns: minmax(0, 1fr);
	}

	.topbar-git__status {
		flex: 1 1 auto;
		color: var(--zone-ink);
	}

	.topbar-git__status > *,
	.topbar-git__detail > * {
		grid-area: 1 / 1;
	}

	.topbar-git__status > :not(:first-child),
	.topbar-git__detail > :not(:first-child) {
		display: none;
	}

	.topbar-git__line {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
		font-size: var(--text-sm);
		line-height: 16px;
		white-space: nowrap;
	}

	.topbar-git__head {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
	}

	.topbar-git__text {
		display: flex;
		max-height: 32px;
		min-width: 0;
		flex: 1 1 auto;
		flex-wrap: wrap;
		align-content: flex-start;
		column-gap: 6px;
		overflow: clip;
		overflow-clip-margin: 4px;
	}

	.topbar-git__label,
	.topbar-git__detail > * {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.topbar-git__label {
		min-width: 0;
		font-weight: 500;
	}

	.topbar-git__disclosure {
		display: flex;
		min-width: 0;
		cursor: pointer;
		margin: -2px -4px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		padding: 2px 4px;
		text-align: left;
		color: inherit;
	}

	.topbar-git__disclosure:hover,
	.topbar-git__disclosure[aria-expanded='true'] {
		background: var(--zone-hover);
	}

	.topbar-git__disclosure:focus-visible,
	.topbar-git__reference:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--color-button-primary) 40%, transparent);
		outline-offset: -2px;
	}

	.topbar-git__reference:focus-visible {
		outline-offset: 1px;
	}

	.topbar-git__disclosure[data-stale] {
		padding-right: 10px;
	}

	.topbar-git .topbar-git__disclosure[data-stale]::after {
		top: 2px;
		right: 2px;
	}

	.topbar-git__meta {
		display: flex;
		min-width: 0;
		flex: 0 1 100%;
		gap: 4px;
		color: color-mix(in srgb, var(--zone-ink) 64%, transparent);
	}

	.topbar-git[data-zone='idle'] .topbar-git__meta {
		color: var(--color-fg-tertiary);
	}

	.topbar-git[data-zone='asks'] .topbar-git__meta {
		color: var(--color-brand-foreground);
	}

	.topbar-git__reference {
		flex-shrink: 0;
		border-radius: 2px;
		color: inherit;
		font-variant-numeric: tabular-nums;
		text-decoration: none;
		text-underline-offset: 2px;
	}

	a.topbar-git__reference:hover {
		color: var(--zone-ink);
		text-decoration: underline;
	}

	.topbar-git__action-slot {
		display: flex;
		flex-shrink: 0;
		gap: 4px;
		margin-left: auto;
		transform-origin: right center;
	}

	.topbar-git:not([data-zone='idle'], [data-zone='asks'])
		:global(.topbar-git__action[data-tone='secondary']:not(:disabled)) {
		border-color: var(--zone-edge);
		background: color-mix(in srgb, var(--zone-ink) 8%, transparent);
		color: var(--zone-ink);
	}

	.topbar-git:not([data-zone='idle'], [data-zone='asks'])
		:global(.topbar-git__action[data-tone='secondary']:hover:not(:disabled)) {
		background: var(--zone-hover);
	}

	.topbar-git :global(.topbar-git__action[data-armed]:not(:disabled)) {
		border-color: transparent;
		background: var(--color-error);
		color: var(--color-error-content);
	}

	.topbar-git [data-stale] {
		position: relative;
	}

	.topbar-git [data-stale]::after {
		content: '';
		position: absolute;
		top: 3px;
		right: 3px;
		height: 5px;
		width: 5px;
		border-radius: 9999px;
		background: var(--color-warning-content);
	}

	.github-panel {
		display: flex;
		width: 300px;
		flex-direction: column;
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-fg-secondary);
	}

	.github-panel__header {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 12px 10px;
	}

	.github-panel__identity {
		display: flex;
		align-items: baseline;
		gap: 6px;
		min-width: 0;
	}

	.github-panel__reference {
		flex-shrink: 0;
		color: var(--color-fg-tertiary);
		font-variant-numeric: tabular-nums;
	}

	.github-panel__title {
		overflow: hidden;
		color: var(--color-fg-default);
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.github-panel__branch {
		margin: 0;
		overflow: hidden;
		color: var(--color-fg-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.github-panel__stale {
		display: flex;
		align-items: center;
		gap: 8px;
		border-top: 0.5px solid var(--color-surface-elevated-border);
		background: color-mix(in srgb, var(--color-warning-content) 8%, transparent);
		padding: 8px 12px;
		min-width: 0;
	}

	.github-panel__stale-detail {
		min-width: 0;
		overflow: hidden;
		color: var(--color-fg-default);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.github-panel__section {
		display: flex;
		flex-direction: column;
		gap: 4px;
		border-top: 0.5px solid var(--color-surface-elevated-border);
		padding: 8px 12px;
	}

	.github-panel__section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		color: var(--color-fg-tertiary);
	}

	.github-panel__section-meta {
		flex-shrink: 0;
		font-variant-numeric: tabular-nums;
	}

	.github-panel__checks {
		display: flex;
		max-height: 168px;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
	}

	.github-panel__check,
	.github-panel__note {
		display: flex;
		min-height: 20px;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.github-panel__check-name {
		overflow: hidden;
		flex: 1 1 auto;
		color: var(--color-fg-default);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.github-panel__check[data-blocking='false'] .github-panel__check-name {
		color: var(--color-fg-secondary);
	}

	.github-panel__check-detail {
		flex-shrink: 0;
		color: var(--color-fg-tertiary);
	}

	.github-panel__notes {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		border-top: 0.5px solid var(--color-surface-elevated-border);
		padding: 8px 12px;
		list-style: none;
	}

	.github-panel__note-value {
		margin-left: auto;
		overflow: hidden;
		color: var(--color-fg-default);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.github-panel__footer {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		border-top: 0.5px solid var(--color-surface-elevated-border);
		padding: 6px 8px;
	}

	.github-panel__footer:empty {
		display: none;
	}

	.github-panel__link {
		display: inline-flex;
		height: 22px;
		flex-shrink: 0;
		cursor: pointer;
		align-items: center;
		border-radius: 6px;
		background: transparent;
		padding: 0 6px;
		font-size: var(--text-2xs);
		font-weight: 500;
		color: var(--color-fg-secondary);
		transition: color var(--default-transition-duration) ease;
	}

	.github-panel__link:hover:not(:disabled) {
		background: var(--color-surface-150-hover);
		color: var(--color-fg-default);
	}

	.github-panel__link:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--color-button-primary) 40%, transparent);
		outline-offset: 1px;
	}

	.github-panel__link[data-armed],
	.github-panel__link[data-armed]:hover:not(:disabled) {
		background: var(--color-error);
		color: var(--color-error-content);
	}

	.github-panel__link:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
</style>
