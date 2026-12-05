<script lang="ts">
	import type { Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { pageStillUrl, worktreePageUrl } from '$contract/browser';
	import { mediaKind, mediaPath, workstreamImagePath } from '$contract/workstream-images';
	import { Button } from '$hyper-ui/components/button';
	import { Icon } from '$hyper-ui/icons';
	import { videoChaptersHook } from '$lib/chat/application/hooks/video-chapters.hook.svelte';
	import { videoChaptersQuery } from '$lib/chat/application/queries/video-chapters.query.svelte';
	import { mediaMarker } from '$lib/chat/domain/turn-report';
	import { videoChaptersKey } from '$lib/chat/domain/video-playback';
	import type { VideoHandoff } from './transcript-gallery';
	import VideoPlayer from './VideoPlayer.svelte';
	import { galleryImageLabel, reportMediaSource } from '$shared/markdown/workstream-images';

	interface Props {
		src: string;
		label: string;
		workstreamId: string;
		size: 'hero' | 'tile' | 'mini';
		playing?: boolean;
		audible?: boolean;
		before?: string | undefined;
		imagesrc?: ((path: string) => string | null) | undefined;
		caption?: Snippet | undefined;
		onplay?: (() => void) | undefined;
		onopen?: ((handoff?: VideoHandoff) => void) | undefined;
	}

	let {
		src,
		label,
		workstreamId,
		size,
		playing = true,
		audible = false,
		before,
		imagesrc,
		caption,
		onplay,
		onopen,
	}: Props = $props();

	const PAGE_WIDTH = 1280;
	const PAGE_HEIGHT = 800;

	const kind = $derived(mediaKind(src));
	const hero = $derived(size === 'hero');
	const fit = $derived(
		hero ? 'absolute inset-0 size-full object-contain' : 'size-full object-cover object-top-left',
	);
	let video = $state<HTMLVideoElement>();
	let pageWidth = $state(0);
	let frame = $state<HTMLIFrameElement | null>(null);
	let loadedFrame = $state<HTMLIFrameElement | null>(null);
	let missingSource = $state<string | null>(null);

	const moving = $derived(playing && !prefersReducedMotion.current);
	const live = $derived(kind === 'page' && hero && playing);
	const source = $derived(
		kind === 'page' ? pageStillUrl(workstreamId, src) : reportMediaSource(mediaPath(src), imagesrc),
	);
	const pageShown = $derived(frame !== null && frame === loadedFrame);
	const paused = $derived(kind === 'page' && hero && !playing && onplay !== undefined);
	const path = $derived(workstreamImagePath(src));
	const videoPath = $derived(kind === 'video' && hero ? path : null);
	const chapters = $derived(
		videoPath === null
			? []
			: (videoChaptersQuery.data[videoChaptersKey(workstreamId, videoPath)] ?? []),
	);

	videoChaptersHook(
		() => workstreamId,
		() => videoPath,
	);

	$effect(() => {
		if (!video) return;
		if (moving && size === 'tile') void video.play().catch(() => {});
		else video.pause();
	});
</script>

<span class="contents" data-workstream-image={path ?? undefined}>
	{#if !source}
		<span class={hero ? 'absolute inset-0' : 'block size-full'}></span>
	{:else if kind === 'video' && hero}
		<VideoPlayer
			src={source}
			{label}
			autoplay={moving && before === undefined}
			{audible}
			{chapters}
			marker={mediaMarker(src)}
			before={before === undefined
				? undefined
				: {
						src: reportMediaSource(mediaPath(before), imagesrc),
						path: workstreamImagePath(before),
					}}
			{caption}
			{onopen}
		/>
	{:else if kind === 'video'}
		<video
			bind:this={video}
			src={source}
			muted
			loop
			playsinline
			preload="metadata"
			class={fit}
		></video>
	{:else if missingSource === source}
		{#if !live}
			<span
				role={hero ? 'img' : undefined}
				aria-label={hero ? label : undefined}
				class={[hero ? 'absolute inset-0' : 'block size-full', 'grid place-items-center']}
			>
				{#if hero && !paused}
					<span
						class="text-fg-tertiary flex max-w-full min-w-0 flex-col items-center gap-1 px-6 text-xs"
					>
						Picture not found
						<span class="text-2xs max-w-full truncate font-mono">{mediaPath(src)}</span>
					</span>
				{/if}
			</span>
		{/if}
	{:else}
		<img
			src={source}
			alt={hero && !live ? label : ''}
			loading={kind === 'page' ? 'lazy' : undefined}
			class={[fit, pageShown && 'invisible']}
			onerror={() => (missingSource = source)}
		/>
		{#if hero && onopen && !live && !paused}
			<Button
				bare
				class="absolute inset-0 cursor-zoom-in"
				ariaLabel={galleryImageLabel(label)}
				onclick={() => onopen()}
			/>
		{/if}
	{/if}
	{#if live}
		<span class="absolute inset-0 block overflow-hidden" bind:clientWidth={pageWidth}>
			{#if pageWidth > 0}
				<iframe
					bind:this={frame}
					src={worktreePageUrl(workstreamId, src)}
					title={label}
					sandbox="allow-scripts allow-same-origin"
					loading="lazy"
					width={PAGE_WIDTH}
					height={PAGE_HEIGHT}
					class={['absolute top-0 left-0 origin-top-left border-0', !pageShown && 'opacity-0']}
					style:transform="scale({pageWidth / PAGE_WIDTH})"
					onload={() => (loadedFrame = frame)}
				></iframe>
			{/if}
		</span>
	{/if}
	{#if paused}
		<Button
			bare
			class="group/play absolute inset-0 grid cursor-pointer place-items-center"
			ariaLabel={`Play ${label}`}
			onclick={() => onplay?.()}
		>
			<span
				class="absolute inset-0 bg-black/35 transition-opacity duration-150 ease-out group-hover/play:opacity-70 motion-reduce:transition-none"
			></span>
			<span
				class="bg-surface-elevated/90 outline-surface-elevated-border text-fg-default group-hover/play:bg-surface-elevated relative grid size-12 place-items-center rounded-full shadow-sm outline-[0.5px] -outline-offset-[0.5px] backdrop-blur-md transition-[scale] duration-150 ease-out group-hover/play:scale-105 group-active/play:scale-95 motion-reduce:transition-none"
			>
				<Icon name="play" size={18} />
			</span>
		</Button>
	{/if}
</span>
