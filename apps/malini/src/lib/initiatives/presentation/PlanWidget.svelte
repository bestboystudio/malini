<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { BusyIcon } from '$hyper-ui/icons';
	import { loadInitiativesCommand } from '$lib/initiatives/application/commands/load-initiatives.command';
	import { keepPlanSyncedHook } from '$lib/initiatives/application/hooks/keep-plan-synced.hook';
	import { initiativesQuery } from '$lib/initiatives/application/queries/initiatives.query.svelte';
	import type {
		Initiative,
		InitiativeDependency,
		StandingOf,
	} from '$lib/initiatives/domain/initiative';
	import { repositoryWebUrl, type Repository } from '$shared/repositories/repositories.api';
	import Checklist from './Checklist.svelte';

	interface Props {
		repository: Repository;
		standingOf: StandingOf;
		onstart: (initiative: Initiative, dependency: InitiativeDependency) => void;
	}

	let { repository, standingOf, onstart }: Props = $props();

	const initiatives = $derived(initiativesQuery.inRepository(repository.fullName));
	const loaded = $derived(initiativesQuery.loaded);
	const error = $derived(initiativesQuery.error);
	const onGithub = $derived(repositoryWebUrl(repository.remoteUrl) !== null);

	onMount(() => loadInitiativesCommand());

	$effect(() => (onGithub ? keepPlanSyncedHook(repository.fullName) : undefined));
</script>

<div class="flex h-full min-h-0 flex-col">
	{#if error !== null}
		<div class="text-2xs text-fg-tertiary flex h-full flex-col justify-end gap-2">
			<span>Plan not loaded</span>
			<Button variant="secondary" size="xs" class="self-start" onclick={loadInitiativesCommand}>
				Retry
			</Button>
		</div>
	{:else if !loaded}
		<div class="text-fg-tertiary flex h-full items-end">
			<BusyIcon size={14} ariaLabel="Loading the plan" />
		</div>
	{:else}
		{#key repository.fullName}
			<Checklist
				repositoryFullName={repository.fullName}
				{initiatives}
				{standingOf}
				dense
				class="-mx-2 min-h-0 flex-1"
				{onstart}
			/>
		{/key}
	{/if}
</div>
