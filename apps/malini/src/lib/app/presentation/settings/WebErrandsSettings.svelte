<script lang="ts">
	import { onMount } from 'svelte';
	import { DEFAULT_WEB_ERRANDS, WEB_ERRANDS_MODES, type WebErrands } from '$contract/agent';
	import { chooseWebErrandsCommand } from '$lib/app/application/commands/choose-web-errands.command';
	import { loadWebErrandsCommand } from '$lib/app/application/commands/load-web-errands.command';
	import { webErrandsQuery } from '$lib/app/application/queries/web-errands.query.svelte';
	import ChoiceSwitch from './ChoiceSwitch.svelte';

	const LABELS: Readonly<Record<WebErrands, string>> = {
		always: 'Always',
		ask: 'Ask',
		never: 'Never',
	};

	onMount(loadWebErrandsCommand);
</script>

<div
	class="border-surface-50-border bg-surface-50 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 rounded-xl border-[0.5px] px-4 py-3"
>
	<div class="min-w-0">
		<h3 class="text-fg-default text-sm font-medium">Web errands</h3>
		<p class="text-fg-tertiary text-xs">
			Sign-ups, API keys, orders. Agents do the clicking, you do the pasting
		</p>
	</div>
	<ChoiceSwitch
		label="Web errands"
		choices={WEB_ERRANDS_MODES}
		labels={LABELS}
		selected={webErrandsQuery.data ?? DEFAULT_WEB_ERRANDS}
		onchoose={chooseWebErrandsCommand}
	/>
</div>
