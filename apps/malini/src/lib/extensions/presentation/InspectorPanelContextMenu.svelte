<script module lang="ts">
	import type { InspectorPanelAction } from './inspector-panel-action';

	export type InspectorPanelMenuTarget = Readonly<{
		panelId: string;
		label: string;
		shared: boolean;
		hiddenEverywhere: boolean;
		actions: readonly InspectorPanelAction[];
		x: number;
		y: number;
		keyboard: boolean;
	}>;
</script>

<script lang="ts">
	import { DropdownItem } from '$hyper-ui/components/dropdown';
	import { DropdownLayer } from '$hyper-ui/components/dropdown-layer';
	import { Icon } from '$hyper-ui/icons';
	import ExtensionPanelIcon from './ExtensionPanelIcon.svelte';

	interface Props {
		target: InspectorPanelMenuTarget | null;
		onclose: () => void;
		ontoggle: (target: InspectorPanelMenuTarget) => void;
	}

	let { target, onclose, ontoggle }: Props = $props();

	let anchor = $state<HTMLDivElement | null>(null);

	function bodyAnchor(node: HTMLDivElement): () => void {
		document.body.append(node);
		anchor = node;
		return () => {
			node.remove();
			if (anchor === node) anchor = null;
		};
	}

	function toggle(chosen: InspectorPanelMenuTarget): void {
		onclose();
		ontoggle(chosen);
	}

	function run(action: InspectorPanelAction): void {
		onclose();
		action.run();
	}
</script>

{#if target}
	{#key target}
		<div
			{@attach bodyAnchor}
			class="pointer-events-none fixed size-0"
			style:left="{target.x}px"
			style:top="{target.y}px"
			data-dropdown-anchor
		></div>
	{/key}
{/if}

<DropdownLayer
	open={target !== null && anchor !== null}
	{anchor}
	{onclose}
	offset={2}
	restoreFocusToAnchor={false}
	panelClass="w-max min-w-40 rounded-xl border-[0.5px] border-surface-elevated-border bg-surface-elevated p-1.5"
	testId="inspector-panel-context-menu"
>
	{#each target?.actions ?? [] as action (action.id)}
		<DropdownItem role="menuitem" focusOnHover={false} class="gap-2.5" onclick={() => run(action)}>
			<span class="text-fg-tertiary grid shrink-0 place-items-center" aria-hidden="true">
				<ExtensionPanelIcon icon={action.icon} size={14} />
			</span>
			{action.label}
		</DropdownItem>
	{/each}
	{#if target?.shared}
		{@const chosen = target}
		<DropdownItem
			role="menuitem"
			focusOnHover={false}
			class="gap-2.5"
			onclick={() => toggle(chosen)}
		>
			<Icon
				name={chosen.hiddenEverywhere ? 'eye' : 'eye-off'}
				size={14}
				class="text-fg-tertiary shrink-0"
			/>
			{chosen.hiddenEverywhere
				? `Show ${chosen.label} in every workstream`
				: `Hide ${chosen.label} in every workstream`}
		</DropdownItem>
	{/if}
</DropdownLayer>
