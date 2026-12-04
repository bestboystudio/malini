<script lang="ts">
	import { onMount } from 'svelte';
	import { Slider, sliderPosition } from '$hyper-ui/components/slider';
	import { DEFAULT_VARIANT_COUNT, VARIANT_COUNT_RANGE } from '$contract/agent';
	import { chooseVariantCountCommand } from '$lib/app/application/commands/choose-variant-count.command';
	import { loadVariantCountCommand } from '$lib/app/application/commands/load-variant-count.command';
	import { variantCountQuery } from '$lib/app/application/queries/variant-count.query.svelte';

	const { min, max, step } = VARIANT_COUNT_RANGE;
	const headingId = $props.id();

	let dragged = $state<number | null>(null);
	const saved = $derived(variantCountQuery.data);
	const shown = $derived(dragged ?? saved ?? DEFAULT_VARIANT_COUNT);

	onMount(loadVariantCountCommand);

	function choose(count: number): void {
		dragged = null;
		chooseVariantCountCommand(count);
	}
</script>

<div class="border-surface-50-border bg-surface-50 rounded-xl border-[0.5px] px-4 pt-3 pb-2">
	<div class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
		<h3 id={headingId} class="text-fg-default text-sm font-medium">Variants</h3>
		<span class="text-fg-default text-sm tabular-nums">{shown}</span>
		<p class="text-fg-tertiary col-span-2 text-xs">
			How many an agent offers when you ask for options. Ask for a number and that wins
		</p>
	</div>
	<Slider
		value={shown}
		{min}
		{max}
		{step}
		marker={DEFAULT_VARIANT_COUNT}
		labelledBy={headingId}
		valueText={String(shown)}
		disabled={saved === null}
		oninput={(count) => (dragged = count)}
		onchange={choose}
	/>
	<div class="text-fg-tertiary text-3xs relative h-4 font-mono" aria-hidden="true">
		<span class="absolute left-0">{min}</span>
		<span
			class="text-brand-foreground absolute -translate-x-1/2"
			style:left={sliderPosition(DEFAULT_VARIANT_COUNT, min, max)}
		>
			Recommended
		</span>
		<span class="absolute right-0">{max}</span>
	</div>
</div>
