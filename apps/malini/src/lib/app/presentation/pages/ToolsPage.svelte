<script lang="ts">
	import { PageSection } from '$hyper-ui/components/page-section';
	import {
		AUTOFILL_HREF,
		MARKETPLACE_HREF,
		MCP_SERVERS_HREF,
		SECRETS_HREF,
	} from '$shared/router/routes-hrefs';
	import { page } from '$shared/router/state';
	import { AutofillSettings } from '$lib/browser/browser.api';
	import { McpServersSettings } from '$lib/chat/chat.api';
	import { ExtensionsSettings } from '$lib/extensions/extensions.api';
	import { SecretsSettings } from '$lib/secrets/secrets.api';
	import { SkillUsageList } from '$lib/skills/skills.api';
	import { toolsView } from '../tools-views';

	const view = $derived(toolsView(page.route.id));
	const workstreamId = $derived(page.url.searchParams.get('workstream'));
</script>

<svelte:head>
	<title>Malini · {view.label}</title>
</svelte:head>

<main class="flex h-full min-h-0 min-w-0 flex-col" data-testid="tools-page">
	<div class="native-page-drag-strip" data-native-drag-region></div>
	{#if view.href === MCP_SERVERS_HREF}
		<PageSection
			title="MCP servers"
			description={workstreamId
				? 'What a chat in this workstream connects. Turn one off and it leaves every chat, here and in the terminal.'
				: 'What a chat connects. Turn one off and it leaves every chat, here and in the terminal.'}
		>
			{#key workstreamId}
				<McpServersSettings {workstreamId} />
			{/key}
		</PageSection>
	{:else if view.href === MARKETPLACE_HREF}
		<PageSection
			title="Marketplace"
			description="MCP servers and skills for every chat in Malini. Turn one off and it leaves every chat at its next prompt."
		>
			<ExtensionsSettings />
		</PageSection>
	{:else if view.href === SECRETS_HREF}
		<PageSection
			title="Secrets"
			description="What agents asked you for, set in every command they run. Values stay sealed in your Mac's keychain and never show."
		>
			<SecretsSettings />
		</PageSection>
	{:else if view.href === AUTOFILL_HREF}
		<PageSection
			title="Autofill"
			description="What Malini's browser fills into forms when you ask. Sealed in your Mac's keychain, never handed to agents."
		>
			<AutofillSettings />
		</PageSection>
	{:else}
		<PageSection
			title="Skills"
			description="Ranked by how often your agents use them. Turn one off and it leaves every chat, here and in the terminal."
		>
			<SkillUsageList />
		</PageSection>
	{/if}
</main>
