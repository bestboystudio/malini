<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		SEGMENT_GAP_PX,
		segmentAt,
		segmentFill,
		segmentWidth,
		timeAt,
		timelineOffset,
		timelineSegments,
	} from './media-timeline';

	interface Props {
		value: number;
		max: number;
		step: number;
		label: string;
		valueText?: string | undefined;
		buffered?: number;
		chapters?: readonly number[];
		marker?: number | null;
		thumb?: 'hover' | 'always';
		preview?: Snippet<[number]> | undefined;
		onseek: (value: number) => void;
		ongrab?: (() => void) | undefined;
		onrelease?: (() => void) | undefined;
		input?: HTMLInputElement | undefined;
	}

	let {
		value,
		max,
		step,
		label,
		valueText,
		buffered = 0,
		chapters = [],
		marker = null,
		thumb = 'hover',
		preview,
		onseek,
		ongrab,
		onrelease,
		input = $bindable(),
	}: Props = $props();

	let rail = $state<HTMLDivElement>();
	let railWidth = $state(0);
	let previewWidth = $state(0);
	let hoverX = $state(0);
	let hoverAt = $state<number | null>(null);
	let previewAt = $state<number | null>(null);
	let dragging = $state(false);

	const segments = $derived(timelineSegments(chapters, max));
	const hovered = $derived(hoverAt === null ? -1 : segmentAt(segments, hoverAt));
	const previewLeft = $derived(
		railWidth <= previewWidth
			? railWidth / 2
			: Math.min(railWidth - previewWidth / 2, Math.max(previewWidth / 2, hoverX)),
	);

	function pointAt(event: PointerEvent): number {
		const box = rail?.getBoundingClientRect();
		if (!box) return 0;
		hoverX = Math.min(box.width, Math.max(0, event.clientX - box.left));
		previewAt = timeAt(segments, hoverX, box.width, max);
		return previewAt;
	}

	function inside(event: PointerEvent): boolean {
		const box = rail?.getBoundingClientRect();
		if (!box) return false;
		return (
			event.clientX >= box.left &&
			event.clientX <= box.right &&
			event.clientY >= box.top &&
			event.clientY <= box.bottom
		);
	}

	function grab(event: PointerEvent): void {
		if (event.button !== 0 || max <= 0) return;
		event.preventDefault();
		rail?.setPointerCapture(event.pointerId);
		input?.focus({ preventScroll: true });
		dragging = true;
		ongrab?.();
		hoverAt = pointAt(event);
		onseek(hoverAt);
	}

	function move(event: PointerEvent): void {
		if (event.pointerType === 'touch' && !dragging) return;
		hoverAt = pointAt(event);
		if (dragging) onseek(hoverAt);
	}

	function release(event: PointerEvent): void {
		if (!dragging) return;
		dragging = false;
		if (!inside(event)) hoverAt = null;
		onrelease?.();
	}

	function leave(): void {
		if (!dragging) hoverAt = null;
	}
</script>

<div
	bind:this={rail}
	bind:clientWidth={railWidth}
	class="group/timeline relative flex h-7 min-w-0 flex-1 cursor-pointer touch-none items-center"
	data-dragging={dragging || undefined}
	role="presentation"
	onpointerdown={grab}
	onpointermove={move}
	onpointerup={release}
	onpointercancel={release}
	onpointerleave={leave}
>
	{#each segments as segment (segment.index)}
		<span
			class={[
				'relative h-[3px] shrink-0 overflow-hidden rounded-full bg-white/25 transition-[height] duration-100 ease-out motion-reduce:transition-none',
				segment.index === hovered
					? 'h-1.5'
					: 'group-hover/timeline:h-1 group-data-dragging/timeline:h-1',
			]}
			style:width={segmentWidth(segments, segment, max)}
			style:margin-left={segment.index === 0 ? undefined : `${SEGMENT_GAP_PX}px`}
			data-testid="media-timeline-segment"
		>
			<span
				class="absolute inset-y-0 left-0 bg-white/25"
				style:width="{segmentFill(segment, buffered) * 100}%"
			></span>
			{#if hoverAt !== null}
				<span
					class="absolute inset-y-0 left-0 bg-white/40"
					style:width="{segmentFill(segment, hoverAt) * 100}%"
				></span>
			{/if}
			<span
				class="absolute inset-y-0 left-0 bg-white"
				style:width="{segmentFill(segment, value) * 100}%"
			></span>
		</span>
	{/each}
	{#if marker !== null}
		<span
			class="bg-brand-foreground pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
			style:left={timelineOffset(segments, marker, max)}
			data-testid="media-marker"
		></span>
	{/if}
	<span
		class={[
			'pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-sm transition-[scale] duration-100 ease-out group-has-[:focus-visible]/timeline:ring-2 group-has-[:focus-visible]/timeline:ring-white/50 motion-reduce:transition-none',
			thumb === 'hover' &&
				'scale-0 group-hover/timeline:scale-100 group-has-[:focus-visible]/timeline:scale-100 group-data-dragging/timeline:scale-100',
		]}
		style:left={timelineOffset(segments, value, max)}
	></span>
	<input
		bind:this={input}
		type="range"
		class="pointer-events-none absolute inset-0 m-0 h-full w-full opacity-0"
		min="0"
		{max}
		{step}
		{value}
		aria-label={label}
		aria-valuetext={valueText}
		oninput={(event) => onseek(Number(event.currentTarget.value))}
	/>
	{#if preview && previewAt !== null}
		<div
			class={[
				'pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 transition-opacity duration-100 ease-out motion-reduce:transition-none',
				hoverAt === null && 'opacity-0',
			]}
			style:left="{previewLeft}px"
			bind:offsetWidth={previewWidth}
			data-testid="media-timeline-preview"
			data-shown={hoverAt !== null || undefined}
		>
			{@render preview(previewAt)}
		</div>
	{/if}
</div>
