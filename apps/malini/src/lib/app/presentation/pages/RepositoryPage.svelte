<script lang="ts">
	import { Button } from '$hyper-ui/components/button';
	import { ScrollableDiv } from '$hyper-ui/components/scrollable-div';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { Icon } from '$hyper-ui/icons';
	import { startWorkstreamFromNoteCommand } from '$lib/app/application/commands/start-workstream-from-note.command';
	import { keepScratchpadSyncedHook } from '$lib/scratchpad/application/hooks/keep-scratchpad-synced.hook';
	import { Scratchpad, ScratchpadSyncSwitch } from '$lib/scratchpad/scratchpad.api';
	import StateBlock from '$shared/errors/StateBlock.svelte';
	import {
		RepositoryAvatar,
		connectedRepositoriesQuery,
		repositoriesScopeLoadedQuery,
		repositoryName,
		repositoryOwner,
		repositoryWebUrl,
	} from '$shared/repositories/repositories.api';
	import { page } from '$shared/router/state';
	import { inGlobalTopBarBand } from '$shared/shell/global-topbar-actions.svelte';
	import OwnPullRequests from '../OwnPullRequests.svelte';
	import SavedForLater from '../SavedForLater.svelte';

	const repositoryId = $derived(page.params.repositoryId ?? '');
	const repositories = $derived(connectedRepositoriesQuery.data);
	const scopeLoaded = $derived(repositoriesScopeLoadedQuery.data);
	const repository = $derived(repositories.find(({ id }) => id === repositoryId) ?? null);
	const title = $derived(repository ? repositoryName(repository.fullName) : 'Repository');

	$effect(() => {
		const fullName = repository?.fullName;
		if (fullName === undefined) return;
		return keepScratchpadSyncedHook(fullName);
	});
</script>

<svelte:head>
	<title>Malini · {title}</title>
</svelte:head>

<div class="flex h-full w-full min-w-0 flex-col" data-testid="repository-page">
	{#if repository}
		{@const repo = repository}
		{@const owner = repositoryOwner(repo.fullName)}
		{@const webUrl = repositoryWebUrl(repo.remoteUrl)}
		<div class="contents">
			<header
				class="flex h-10 min-w-0 flex-1 items-center gap-2 pl-2"
				data-native-drag-region
				data-testid="repository-bar"
				{@attach inGlobalTopBarBand}
			>
				<RepositoryAvatar fullName={repo.fullName} size={16} />
				<h1 class="text-fg-default flex min-w-0 items-center gap-1 text-sm font-medium">
					{#if owner}<span class="text-fg-tertiary shrink-0 font-normal">{owner} /</span>{/if}
					{#if webUrl}
						<Tooltip content="Open on GitHub" placement="bottom">
							<Button
								bare
								href={webUrl}
								class="group/name flex min-w-0 items-center gap-1 rounded-sm outline-none"
							>
								<span
									class="truncate underline-offset-4 group-hover/name:underline group-focus-visible/name:underline"
								>
									{title}
								</span>
								<Icon
									name="external-link"
									size={12}
									class="text-fg-tertiary group-hover/name:text-fg-default shrink-0"
								/>
							</Button>
						</Tooltip>
					{:else}
						<span class="truncate">{title}</span>
					{/if}
				</h1>
				<div class="ml-auto flex shrink-0 items-center gap-1">
					<SavedForLater repositoryId={repo.id} />
					{#if owner}
						<OwnPullRequests repositoryId={repo.id} />
					{/if}
					{#if webUrl}
						<div
							class="text-fg-secondary text-2xs flex h-6 min-w-0 items-center gap-1.5 pr-2.5 pl-2"
						>
							<Icon name="users" size={14} class="shrink-0" />
							<ScratchpadSyncSwitch repositoryFullName={repo.fullName} />
						</div>
					{/if}
				</div>
			</header>
		</div>
		<main class="min-h-0 flex-1" aria-label={`${title} scratchpad`}>
			<ScrollableDiv class="h-full">
				<div class="mx-auto w-full max-w-[760px] px-8 pt-11 pb-8">
					{#key repo.fullName}
						<Scratchpad
							repositoryFullName={repo.fullName}
							onstartworkstream={(start) => startWorkstreamFromNoteCommand(repo, start)}
						/>
					{/key}
				</div>
			</ScrollableDiv>
		</main>
	{:else if scopeLoaded}
		<div class="native-page-drag-strip" data-native-drag-region></div>
		<main class="mx-auto w-full max-w-[760px] px-16 pt-10">
			<StateBlock
				heading="Repository not found"
				detail="It was removed from Malini, or this link points somewhere else."
				remedy="Pick a repository in the sidebar."
				testId="repository-page-missing"
			>
				{#snippet icon()}
					<Icon name="folder-search" size={20} />
				{/snippet}
			</StateBlock>
		</main>
	{/if}
</div>
