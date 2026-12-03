<script lang="ts">
	import { PageSection } from '$hyper-ui/components/page-section';
	import { Well } from '$hyper-ui/components/well';
	import { PublishExtensionsSettings } from '$lib/extensions/extensions.api';
	import {
		BestboyProjectsSettings,
		MomentSettings,
		PublishStatsSettings,
	} from '$lib/stats/stats.api';
</script>

<svelte:head>
	<title>Malini · Profile</title>
</svelte:head>

<main class="flex h-full min-h-0 min-w-0 flex-col" data-testid="profile-page">
	<div class="native-page-drag-strip" data-native-drag-region></div>
	<PageSection
		title="Profile"
		description="Your public profile at bestboy.dev, and the extensions you publish there."
	>
		<Well title="Profile" headed={false}>
			<PublishStatsSettings />
		</Well>
		<BestboyProjectsSettings />
		<Well title="Milestone cards" headed={false}>
			<MomentSettings />
		</Well>
		<Well title="Extensions you publish">
			<PublishExtensionsSettings />
		</Well>
	</PageSection>
</main>
