<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { SensitiveText } from '$hyper-ui/components/sensitive';
	import { cancelPublishingCommand } from '$lib/stats/application/commands/cancel-publishing.command';
	import { loadProfileCommand } from '$lib/stats/application/commands/load-profile.command';
	import { signInToBestboyCommand } from '$lib/stats/application/commands/sign-in-to-bestboy.command';
	import { signOutOfBestboyCommand } from '$lib/stats/application/commands/sign-out-of-bestboy.command';
	import { watchProfileHook } from '$lib/stats/application/hooks/watch-profile.hook';
	import { profileStateQuery } from '$lib/stats/application/queries/profile-state.query.svelte';

	const profileState = $derived(profileStateQuery.data);

	onMount(() => {
		loadProfileCommand();
		return watchProfileHook();
	});
</script>

<div
	class="border-surface-50-border bg-surface-50 flex min-h-14 items-center justify-between gap-3 rounded-xl border-[0.5px] px-4 py-3"
	data-testid="bestboy-account"
>
	{#if profileState?.account}
		<div class="min-w-0">
			<p class="text-fg-default truncate text-sm">
				Signed in to Bestboy as {profileState.account.name}
			</p>
			<p class="text-fg-tertiary truncate text-xs">
				<SensitiveText text={profileState.account.email} />
			</p>
		</div>
		<Button variant="secondary" size="sm" onclick={signOutOfBestboyCommand}>Sign out</Button>
	{:else if profileState?.signingIn}
		<p class="text-fg-secondary text-xs">Sign in to Bestboy in your browser, then come back.</p>
		<Button variant="ghost" size="sm" onclick={cancelPublishingCommand}>Cancel</Button>
	{:else if profileState}
		<div class="min-w-0">
			<p class="text-fg-default text-sm">Not signed in to Bestboy</p>
			<p
				class={['text-xs', profileState.signInProblem ? 'text-error-content' : 'text-fg-tertiary']}
			>
				{profileState.signInProblem ??
					'Your Bestboy account holds your profile and your share cards.'}
			</p>
		</div>
		<Button variant="secondary" size="sm" onclick={signInToBestboyCommand}>Sign in</Button>
	{/if}
</div>
