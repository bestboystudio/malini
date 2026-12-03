<script lang="ts">
	import { closeBrowserTabCommand } from '../application/commands/close-browser-tab.command';
	import { splitBrowserPanelCommand } from '../application/commands/split-browser-panel.command';
	import { browserDragQuery } from '../application/queries/browser-drag.query.svelte';
	import { browserStateQuery } from '../application/queries/browser-state.query.svelte';
	import { browserTabsQuery } from '../application/queries/browser-tabs.query.svelte';
	import { browserColumns } from '../domain/browser-split';
	import { browserTabKey, browserTabLabel } from '../domain/browser-tab';
	import type { OfferedVariants } from '../domain/variant-pages';
	import type { AddPagePick } from '../application/hooks/pick-element.hook';
	import BrowserPanel from './BrowserPanel.svelte';

	interface Props {
		workstreamId: string;
		panel: string;
		offered: OfferedVariants;
		onpick: AddPagePick;
	}

	let { workstreamId, panel, offered, onpick }: Props = $props();

	const tabs = $derived(browserTabsQuery.data(workstreamId));
	const columns = $derived(browserColumns(tabs, panel));
	const dragged = $derived(browserDragQuery.data);
	const accepts = $derived(
		dragged !== null && dragged !== panel && tabs.some((tab) => tab.panel === dragged),
	);

	let over = $state(false);

	const split = $derived(columns.length > 1 || over);
	const arriving = $derived(
		dragged === null
			? []
			: browserColumns(tabs, dragged).map(({ tabId }) =>
					browserTabLabel(browserStateQuery.data(browserTabKey({ workstreamId, tabId }))),
				),
	);

	function ondragover(event: DragEvent): void {
		if (!accepts) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		over = true;
	}

	function ondrop(event: DragEvent): void {
		over = false;
		if (!accepts || dragged === null) return;
		event.preventDefault();
		splitBrowserPanelCommand(workstreamId, dragged, panel);
	}
</script>

<div class={['relative flex h-full min-h-0 min-w-0', split && 'gap-2 px-2 pb-2']}>
	{#each columns as column (column.tabId)}
		<BrowserPanel
			{workstreamId}
			tabId={column.tabId}
			{offered}
			{onpick}
			column={split}
			onclose={split
				? () => closeBrowserTabCommand({ workstreamId, tabId: column.tabId })
				: undefined}
		/>
	{/each}
	{#if over}
		{#each arriving as label, index (index)}
			<div class="flex min-w-0 flex-1 basis-0 flex-col">
				<div class="box-content h-7 shrink-0 pt-0.5 pb-2"></div>
				<div
					class="border-brand/50 bg-brand/10 text-fg-secondary flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed text-sm"
				>
					<span class="truncate px-4">{label}</span>
				</div>
			</div>
		{/each}
	{/if}
	{#if accepts}
		<div
			class="absolute inset-y-0 right-0 w-1/2"
			role="presentation"
			{@attach () => () => (over = false)}
			{ondragover}
			ondragleave={() => (over = false)}
			{ondrop}
		></div>
	{/if}
</div>
