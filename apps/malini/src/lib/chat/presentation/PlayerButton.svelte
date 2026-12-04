<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { Tooltip } from '$hyper-ui/components/tooltip';

	interface Props {
		tooltip: string;
		label: string;
		keys?: string | undefined;
		wide?: boolean;
		shrinks?: boolean;
		expanded?: boolean | undefined;
		children: Snippet;
		onclick?: (() => void) | undefined;
	}

	let {
		tooltip,
		label,
		keys,
		wide = false,
		shrinks = false,
		expanded,
		children,
		onclick,
	}: Props = $props();
</script>

{#snippet hint()}
	<span class="flex items-center gap-2">
		{tooltip}
		<kbd class="text-fg-tertiary font-sans uppercase">{keys}</kbd>
	</span>
{/snippet}

<Tooltip
	content={keys ? hint : tooltip}
	placement="top"
	suppressed={expanded === true}
	{...shrinks ? { class: 'min-w-0' } : {}}
>
	<Button
		bare
		ariaLabel={label}
		{...keys === undefined ? {} : { ariaKeyshortcuts: keys }}
		{...expanded === undefined ? {} : { ariaExpanded: expanded, ariaHasPopup: 'menu' }}
		class={[
			'flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium text-white/85 transition-[color,scale] duration-100 ease-out outline-none hover:text-white focus-visible:text-white focus-visible:ring-2 focus-visible:ring-white/60 active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100',
			wide ? 'px-2' : 'w-8',
			shrinks ? 'min-w-0' : 'shrink-0',
			expanded && 'text-white',
		]}
		{...onclick === undefined ? {} : { onclick }}
	>
		{@render children()}
	</Button>
</Tooltip>
