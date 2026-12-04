<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate } from '$shared/router/navigation';
	import TopBar from './TopBar.svelte';
	import {
		exposeRuntimeDiagnostics,
		runtimeDiagnostics,
	} from '$shared/performance/runtime-diagnostics.svelte';
	import {
		globalTopBarBandSlot,
		provideGlobalTopBarActions,
	} from '$shared/shell/global-topbar-actions.svelte';
	import { sidebarCollapsedQuery } from '$lib/app/application/queries/sidebar-collapsed.query.svelte';
	import { sidebarPresenceQuery } from '$lib/app/application/queries/sidebar-presence.query.svelte';
	import { revealOpenedBrowserHook } from '$lib/browser/application/hooks/reveal-opened-browser.hook';
	import { removeClosedBrowserHook } from '$lib/browser/application/hooks/remove-closed-browser.hook';
	import { openRequestedFilesHook } from '$lib/extensions/application/hooks/open-requested-files.hook.svelte';
	import { followChosenVariantsHook } from '$lib/browser/application/hooks/follow-chosen-variants.hook';
	import { followAutofillOffersHook } from '$lib/browser/application/hooks/follow-autofill-offers.hook';
	import { followPageColorsHook } from '$lib/browser/application/hooks/follow-page-colors.hook';
	import { watchBrowserStateHook } from '$lib/browser/application/hooks/watch-browser-state.hook';
	import { watchBrowserTabDragsHook } from '$lib/browser/application/hooks/watch-browser-tab-drags.hook';
	import { forgetRemovedWorkstreamChatsHook } from '$lib/chat/application/hooks/forget-removed-workstream-chats.hook';
	import { forgetRemovedWorkstreamSurfacesHook } from '$lib/pull-requests/application/hooks/forget-removed-workstream-surfaces.hook';
	import { watchShipStatesHook } from '$lib/pull-requests/application/hooks/watch-ship-states.hook';
	import { watchShareRequestsHook } from '$lib/scratchpad/application/hooks/watch-share-requests.hook';
	import {
		connectedRepositoriesQuery,
		workstreamNameQuery,
	} from '$shared/repositories/repositories.api';
	import { goto } from '$shared/router/navigation';
	import { repositoryHref } from '$shared/router/routes-hrefs';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
	const globalTopBarActions = provideGlobalTopBarActions();
	const stagePaysBandReserve = $derived(
		sidebarCollapsedQuery.data && sidebarPresenceQuery.data && !globalTopBarBandSlot.adopted,
	);

	function openRepositoryPage(repositoryFullName: string): void {
		const repository = connectedRepositoriesQuery.data.find(
			({ fullName }) => fullName.toLowerCase() === repositoryFullName.toLowerCase(),
		);
		if (repository) void goto(repositoryHref(repository.id));
	}

	afterNavigate(({ to }) => {
		if (to?.url) runtimeDiagnostics.completeNavigation(`${to.url.pathname}${to.url.search}`);
	});

	onMount(() => {
		const stopRuntimeWatchdog = runtimeDiagnostics.installMainThreadWatchdog();
		const hideRuntimeDiagnostics = exposeRuntimeDiagnostics();
		const stopForgettingChats = forgetRemovedWorkstreamChatsHook();
		const stopForgettingSurfaces = forgetRemovedWorkstreamSurfacesHook();
		const stopWatchingShips = watchShipStatesHook((workstreamId) =>
			workstreamNameQuery.data(workstreamId),
		);
		const stopRevealingBrowsers = revealOpenedBrowserHook();
		const stopRemovingBrowsers = removeClosedBrowserHook();
		const stopWatchingBrowsers = watchBrowserStateHook();
		const stopWatchingBrowserDrags = watchBrowserTabDragsHook();
		const stopFollowingVariants = followChosenVariantsHook();
		const stopFollowingPageColors = followPageColorsHook();
		const stopFollowingAutofillOffers = followAutofillOffersHook();
		const stopOpeningRequestedFiles = openRequestedFilesHook();
		const stopAskingToShare = watchShareRequestsHook(openRepositoryPage);
		return () => {
			stopAskingToShare();
			stopOpeningRequestedFiles();
			stopFollowingAutofillOffers();
			stopFollowingPageColors();
			stopFollowingVariants();
			stopWatchingBrowserDrags();
			stopWatchingBrowsers();
			stopRemovingBrowsers();
			stopRevealingBrowsers();
			stopWatchingShips();
			stopForgettingSurfaces();
			stopForgettingChats();
			stopRuntimeWatchdog();
			hideRuntimeDiagnostics();
			runtimeDiagnostics.reset();
		};
	});
</script>

<div class="flex h-screen font-sans">
	<TopBar actions={globalTopBarActions.actions} />

	<div class="native-shell-safe-frame flex h-full w-full">
		<div class="relative flex min-w-0 flex-1">
			<div class="flex min-w-0 flex-1">
				<div class="styled-scrollbar relative flex h-full w-full overflow-auto sm:overflow-hidden">
					<div class="flex h-full w-full flex-col gap-1 sm:gap-3">
						<div
							class="bg-surface-root flex h-full w-full overflow-hidden"
							class:native-band-row-reserve={stagePaysBandReserve}
							data-testid="workstream-content-card"
						>
							<div class="relative min-h-0 flex-1 overflow-hidden" data-testid="workstream-pane">
								<div class="h-full w-full">
									{@render children()}
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
