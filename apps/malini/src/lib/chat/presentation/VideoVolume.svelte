<script lang="ts">
	import { MediaTimeline } from '$hyper-ui/components/media-timeline';
	import { Icon } from '$hyper-ui/icons';
	import PlayerButton from './PlayerButton.svelte';

	interface Props {
		muted: boolean;
		volume: number;
		onchange: (sound: Readonly<{ muted: boolean; volume: number }>) => void;
	}

	let { muted, volume, onchange }: Props = $props();

	const level = $derived(muted ? 0 : volume);

	function toggleMute(): void {
		onchange({ muted: !muted, volume: muted && volume === 0 ? 1 : volume });
	}
</script>

<div class="group/volume flex shrink-0 items-center">
	<PlayerButton
		tooltip={muted ? 'Unmute' : 'Mute'}
		label={muted ? 'Unmute' : 'Mute'}
		keys="m"
		onclick={toggleMute}
	>
		<Icon name={level === 0 ? 'volume-off' : 'volume'} size={16} />
	</PlayerButton>
	<div
		class="w-0 overflow-hidden opacity-0 transition-[width,opacity] duration-150 ease-out group-hover/volume:w-18 group-hover/volume:opacity-100 group-has-[:focus-visible]/volume:w-18 group-has-[:focus-visible]/volume:opacity-100 motion-reduce:transition-none"
	>
		<div class="flex w-18 pr-2 pl-1.5">
			<MediaTimeline
				value={level}
				max={1}
				step={0.05}
				label="Volume"
				valueText="{Math.round(level * 100)}%"
				thumb="always"
				onseek={(next) => onchange({ muted: next === 0, volume: next })}
			/>
		</div>
	</div>
</div>
