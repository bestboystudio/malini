<script lang="ts">
	import { fade } from 'svelte/transition';
	import { Icon } from '$hyper-ui/icons';
	import { motionMs } from '$shared/motion/arrival-motion';
	import PlayerButton from './PlayerButton.svelte';

	interface Props {
		browses: boolean;
		onclose: () => void;
	}

	let { browses, onclose }: Props = $props();

	const shortcuts: readonly (readonly [keys: readonly string[], action: string])[] = $derived([
		[['Space', 'K'], 'Play or pause'],
		[['Hold Space'], '2× while held'],
		[['←', '→'], 'Skip 1 second'],
		[['J', 'L'], 'Skip 10 seconds'],
		[['⌥←', '⌥→'], 'Skip a chapter'],
		[[',', '.'], 'Step one frame'],
		[['<', '>'], 'Slower or faster'],
		[['↑', '↓'], browses ? 'Previous or next image' : 'Louder or quieter'],
		[['M'], 'Mute'],
		[['0', '9'], 'Jump to 0-90%'],
		[['Home', 'End'], 'Start or end'],
		[['F'], 'Maximize'],
		[['I'], 'Picture in picture'],
		[['?'], 'This list'],
	]);
</script>

<div
	class="absolute inset-0 z-10 grid grid-rows-1 place-items-center rounded-[inherit] bg-black/70 p-3 backdrop-blur-sm"
	transition:fade={{ duration: motionMs(120) }}
>
	<section
		class="flex max-h-full w-full max-w-2xl flex-col rounded-xl bg-black/60 text-white ring-1 ring-white/15"
		aria-label="Keyboard shortcuts"
	>
		<header class="flex shrink-0 items-center justify-between py-1.5 pr-1.5 pl-4">
			<h2 class="text-sm font-medium">Keyboard shortcuts</h2>
			<PlayerButton tooltip="Close" label="Close shortcuts" keys="?" onclick={onclose}>
				<Icon name="close" size={14} />
			</PlayerButton>
		</header>
		<dl
			class="grid min-h-0 grid-cols-[auto_1fr] gap-x-4 gap-y-2 overflow-y-auto px-4 pb-4 text-xs @xl/player:grid-cols-[auto_1fr_auto_1fr]"
		>
			{#each shortcuts as [keys, action] (action)}
				<dt class="flex items-center gap-1">
					{#each keys as key (key)}
						<kbd class="rounded bg-white/15 px-1.5 py-0.5 font-sans text-[11px] leading-4">
							{key}
						</kbd>
					{/each}
				</dt>
				<dd class="self-center whitespace-nowrap text-white/75">{action}</dd>
			{/each}
		</dl>
	</section>
</div>
