<script lang="ts">
	import { onMount } from 'svelte';
	import {
		DEFAULT_BROWSER_AUTOPILOT,
		BROWSER_AUTOPILOT_MODES,
		type BrowserAutopilot,
	} from '$contract/agent';
	import { chooseBrowserAutopilotCommand } from '$lib/app/application/commands/choose-browser-autopilot.command';
	import { loadBrowserAutopilotCommand } from '$lib/app/application/commands/load-browser-autopilot.command';
	import { browserAutopilotQuery } from '$lib/app/application/queries/browser-autopilot.query.svelte';
	import ChoiceSwitch from './ChoiceSwitch.svelte';

	const LABELS: Readonly<Record<BrowserAutopilot, string>> = {
		always: 'Always',
		ask: 'Ask',
		never: 'Never',
	};

	onMount(loadBrowserAutopilotCommand);
</script>

<div
	class="border-surface-50-border bg-surface-50 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 rounded-xl border-[0.5px] px-4 py-3"
>
	<div class="min-w-0">
		<h3 class="text-fg-default text-sm font-medium">Browser autopilot</h3>
		<p class="text-fg-tertiary text-xs">
			Sign-ups, API keys, orders. Agents do the clicking, you do the pasting
		</p>
	</div>
	<ChoiceSwitch
		label="Browser autopilot"
		choices={BROWSER_AUTOPILOT_MODES}
		labels={LABELS}
		selected={browserAutopilotQuery.data ?? DEFAULT_BROWSER_AUTOPILOT}
		onchoose={chooseBrowserAutopilotCommand}
	/>
</div>
