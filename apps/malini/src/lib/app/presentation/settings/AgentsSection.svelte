<script lang="ts">
	import { Well } from '$hyper-ui/components/well';
	import { onMount } from 'svelte';
	import { PermissionGrants } from '$lib/chat/chat.api';
	import {
		AgentAccessSettings,
		ModelDefaultsSettings,
		loadModelDefaultsCommand,
		modelDefaultsQuery,
		saveModelDefaultsCommand,
	} from '$shared/providers/providers.api';
	import CompactOutputSettings from './CompactOutputSettings.svelte';
	import ContextWindowSettings from './ContextWindowSettings.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import SteRepliesSettings from './SteRepliesSettings.svelte';
	import VariantCountSettings from './VariantCountSettings.svelte';
	import BrowserAutopilotSettings from './BrowserAutopilotSettings.svelte';

	onMount(loadModelDefaultsCommand);
</script>

<SettingsSection
	title="Agents"
	description="The models they run, how they reply, and what they may do without asking. Every chat keeps what you pick in it."
>
	<Well title="Models">
		<ModelDefaultsSettings models={modelDefaultsQuery.data} onchange={saveModelDefaultsCommand} />
		<ContextWindowSettings />
		<SteRepliesSettings />
		<CompactOutputSettings />
		<VariantCountSettings />
		<BrowserAutopilotSettings />
	</Well>
	<Well title="Access">
		<AgentAccessSettings />
	</Well>
	<Well title="Always allowed">
		<PermissionGrants />
	</Well>
</SettingsSection>
