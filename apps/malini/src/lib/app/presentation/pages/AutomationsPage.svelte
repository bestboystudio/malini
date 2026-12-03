<script lang="ts">
	import { PageSection } from '$hyper-ui/components/page-section';
	import { Well } from '$hyper-ui/components/well';
	import { page } from '$shared/router/state';
	import { Automations } from '$lib/automations/automations.api';
	import AutomationDefaultsSettings from '../AutomationDefaultsSettings.svelte';
	import AutomationSettings from '../AutomationSettings.svelte';
	import { automationsView } from '../automations-view';
	import SignContributionsSettings from '../SignContributionsSettings.svelte';

	const TITLES = {
		overview: 'Automations',
		activity: 'Activity',
		explorer: 'Explorer',
		recipes: 'Recipes',
		settings: 'Automation settings',
	} as const;

	const view = $derived(automationsView(page.route.id));
	const selectedAutomationId = $derived(page.params.automationId ?? null);
	const improving = $derived(page.route.id === '/automations/[automationId]/improve');
</script>

<svelte:head>
	<title>Malini · {improving ? 'Improve' : TITLES[view]}</title>
</svelte:head>

<main class="flex h-full min-h-0 min-w-0 flex-col" data-testid="automations-page">
	<div class="native-page-drag-strip" data-native-drag-region></div>
	<Automations {view} {selectedAutomationId} {improving}>
		{#snippet settings()}
			<PageSection
				title="Settings"
				description="How much background work Malini takes on by itself."
				testId="automations-settings"
			>
				<AutomationDefaultsSettings />
				<Well title="Limits">
					<AutomationSettings />
				</Well>
				<Well title="Pull requests">
					<div class="border-surface-50-border bg-surface-50 rounded-xl border-[0.5px]">
						<SignContributionsSettings />
					</div>
				</Well>
			</PageSection>
		{/snippet}
	</Automations>
</main>
