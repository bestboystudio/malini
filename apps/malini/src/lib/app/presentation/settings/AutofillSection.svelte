<script lang="ts">
	import { AutofillSettings } from '$lib/browser/browser.api';
	import SettingsSection from './SettingsSection.svelte';
</script>

<SettingsSection
	title="Autofill"
	description="What Malini's browser fills into forms when you ask. Sealed in your Mac's keychain, never handed to agents."
>
	<AutofillSettings />
</SettingsSection>
