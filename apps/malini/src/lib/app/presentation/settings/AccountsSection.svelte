<script lang="ts">
	import { Well } from '$hyper-ui/components/well';
	import { onMount } from 'svelte';
	import { GitHubSetup } from '$shared/repositories/repositories.api';
	import {
		ChatGptCard,
		ClaudeCodeSetup,
		ProviderKeyCard,
		providerGroupsQuery,
		refreshModelProvidersCommand,
		updateClaudeCodeCommand,
	} from '$shared/providers/providers.api';
	import { BestboyAccountSettings } from '$lib/stats/stats.api';
	import SettingsSection from './SettingsSection.svelte';

	const others = $derived(providerGroupsQuery.data.filter((group) => group.kind !== 'claude'));

	onMount(() => {
		refreshModelProvidersCommand();
		updateClaudeCodeCommand();
	});
</script>

<SettingsSection title="Accounts" description="Everything Malini signs in to. One list.">
	<Well title="GitHub" headed={false}>
		<GitHubSetup nested />
	</Well>
	<Well title="Claude Code" headed={false}>
		<ClaudeCodeSetup nested />
	</Well>
	{#each others as provider (provider.id)}
		<Well title={provider.name} headed={false}>
			{#if provider.kind === 'chatgpt'}
				<ChatGptCard {provider} />
			{:else}
				<ProviderKeyCard {provider} />
			{/if}
		</Well>
	{/each}
	<Well title="Bestboy" headed={false}>
		<BestboyAccountSettings />
	</Well>
</SettingsSection>
