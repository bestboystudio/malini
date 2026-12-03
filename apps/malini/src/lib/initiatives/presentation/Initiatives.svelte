<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { BusyIcon, Icon } from '$hyper-ui/icons';
	import { loadInitiativesCommand } from '$lib/initiatives/application/commands/load-initiatives.command';
	import { keepPlanSyncedHook } from '$lib/initiatives/application/hooks/keep-plan-synced.hook';
	import { initiativesQuery } from '$lib/initiatives/application/queries/initiatives.query.svelte';
	import type {
		Initiative,
		InitiativeDependency,
		StandingOf,
	} from '$lib/initiatives/domain/initiative';
	import StateBlock from '$shared/errors/StateBlock.svelte';
	import { describeFailure } from '$shared/errors/failure-copy';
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
	const failure = $derived(
		error === null ? null : describeFailure(error, { subject: 'Initiatives' }),
	);
	const linkedDots = $derived(
		loaded
			? initiatives
					.flatMap(({ dependencies }) => dependencies)
					.flatMap(({ workstreams }) => workstreams)
					.map(({ workstreamId }) => standingOf(workstreamId)?.dot ?? 'gone')
					.join(' ')
			: null,
	);

	let seenDots: string | null = null;

	onMount(() => loadInitiativesCommand());

	$effect(() => (onGithub ? keepPlanSyncedHook(repository.fullName) : undefined));

	$effect(() => {
		if (linkedDots === null) return;
		if (seenDots !== null && seenDots !== linkedDots) loadInitiativesCommand();
		seenDots = linkedDots;
	});
</script>

<section aria-label="Initiatives" class="h-full min-h-0">
	{#if failure}
		<div class="mx-auto w-full max-w-[760px] px-10 pt-6">
			<StateBlock
				live="alert"
				tone={failure.tone}
				heading="Could not open initiatives"
				detail={failure.detail}
				remedy={failure.remedy}
				technical={failure.technical}
			>
				{#snippet icon()}
					<Icon name="alert" size={18} />
				{/snippet}
				{#snippet action()}
					<Button
						variant="secondary"
						size="sm"
						ariaLabel="Retry opening initiatives"
						onclick={loadInitiativesCommand}
					>
						<Icon name="refresh" size={13} />
						Retry
					</Button>
				{/snippet}
			</StateBlock>
		</div>
	{:else if !loaded}
		<div class="mx-auto w-full max-w-[760px] px-10 pt-6">
			<StateBlock heading="Loading initiatives">
				{#snippet icon()}
					<BusyIcon size={18} />
				{/snippet}
			</StateBlock>
		</div>
	{:else}
		{#key repository.fullName}
			<Checklist
				repositoryFullName={repository.fullName}
				{initiatives}
				{standingOf}
				class="mx-auto w-full max-w-[760px] px-10"
				{onstart}
			/>
		{/key}
	{/if}
</section>
