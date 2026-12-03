<script lang="ts">
	import { pageStillUrl } from '$contract/browser';
	import { BRIDGE_AGENT_CONTEXT_PATH } from '$contract/protocol-contract.generated';
	import {
		workstreamImageUrl,
		type ContextMedia,
		type ContextMediaCategory,
	} from '$contract/workstream-images';
	import { Button } from '$hyper-ui/components/button';
	import { FileTypeIcon } from '$hyper-ui/components/file-type-icon';
	import { ScrollableDiv } from '$hyper-ui/components/scrollable-div';
	import { BusyIcon, Icon, type IconName } from '$hyper-ui/icons';
	import { openWorkstreamFileCommand } from '$lib/chat/application/commands/open-workstream-file.command';
	import { loadMediaPanelPlacesCommand } from '$lib/chat/application/commands/load-media-panel-places.command';
	import { rememberMediaPanelPlaceCommand } from '$lib/chat/application/commands/remember-media-panel-place.command';
	import { contextMediaListingQuery } from '$lib/chat/application/queries/context-media-listing.query.svelte';
	import { mediaPanelPlaceQuery } from '$lib/chat/application/queries/media-panel-place.query.svelte';
	import {
		contextMediaAge,
		contextMediaTabs,
		type ContextMediaTab,
	} from '$lib/chat/domain/context-media';
	import { clock } from '$lib/chat/domain/video-playback';
	import { rowWindow } from '$shared/performance/row-window';
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import ImageGallery from './ImageGallery.svelte';
	import type { GalleryImage } from './transcript-gallery';

	interface Props {
		workstreamId: string;
		onopenfile: (path: string) => void;
	}

	let { workstreamId, onopenfile }: Props = $props();

	const TAB_LABELS: Readonly<Record<ContextMediaTab['category'], string>> = {
		all: 'All',
		images: 'Images',
		videos: 'Videos',
		audio: 'Audio',
		pages: 'Pages',
		documents: 'Documents',
	};
	const KIND_LABELS: Readonly<Record<ContextMediaCategory, string>> = {
		images: 'Image',
		videos: 'Video',
		audio: 'Audio',
		pages: 'Page',
		documents: 'Document',
	};
	const IN_GALLERY: ReadonlySet<ContextMediaCategory> = new Set(['images', 'videos']);
	const AGE_TICK_MS = 60_000;
	const ROW_PX = 68;
	const uid = $props.id();

	let chosen = $state<ContextMediaTab['category']>('all');
	let now = $state(Date.now());
	let listTop = $state(0);
	let settledTop = $state(0);
	let viewport: HTMLDivElement | null = $state(null);
	let restored = $state(false);
	let innerHeight = $state(0);
	const stillless = new SvelteSet<string>();
	const playing = new SvelteSet<string>();
	const lengths = new SvelteMap<string, number>();
	let viewing = $state.raw<Readonly<{ images: readonly GalleryImage[]; startId: string }> | null>(
		null,
	);

	const listing = $derived(contextMediaListingQuery.data(workstreamId));
	const media = $derived(listing?.status === 'ready' ? listing.media : []);
	const tabs = $derived(contextMediaTabs(media));
	const category = $derived(tabs.some((tab) => tab.category === chosen) ? chosen : 'all');
	const shown = $derived(
		category === 'all' ? media : media.filter((item) => item.category === category),
	);
	const inView = $derived(rowWindow(shown.length, listTop, innerHeight, ROW_PX));
	const rows = $derived(
		shown.flatMap((item, at) =>
			(at >= inView.start && at < inView.end) || playing.has(item.path) ? [{ item, at }] : [],
		),
	);

	$effect(() => {
		const tick = setInterval(() => (now = Date.now()), AGE_TICK_MS);
		return () => clearInterval(tick);
	});

	loadMediaPanelPlacesCommand();

	$effect(() => {
		if (restored || !mediaPanelPlaceQuery.loaded || !viewport || listing?.status !== 'ready')
			return;
		const kept = mediaPanelPlaceQuery.data(workstreamId);
		restored = true;
		chosen = kept?.category ?? 'all';
		settledTop = kept?.scrollTop ?? 0;
		void scrollListTo(viewport, settledTop);
	});

	$effect(() => {
		if (!restored) return;
		rememberMediaPanelPlaceCommand(workstreamId, { category: chosen, scrollTop: settledTop });
	});

	async function scrollListTo(list: HTMLDivElement, top: number): Promise<void> {
		await tick();
		list.scrollTop = top;
	}

	function inContext(path: string): string {
		return path.slice(`${BRIDGE_AGENT_CONTEXT_PATH}/`.length);
	}

	function folderOf(path: string): string {
		const relative = inContext(path);
		return relative.slice(0, relative.lastIndexOf('/') + 1);
	}

	function fileName(path: string): string {
		return path.slice(path.lastIndexOf('/') + 1);
	}

	function source(item: ContextMedia): string {
		return workstreamImageUrl(workstreamId, item.path, Date.parse(item.modifiedAt));
	}

	function details(item: ContextMedia): string {
		const length = lengths.get(item.path);
		return [
			KIND_LABELS[item.category],
			length === undefined ? '' : clock(length),
			contextMediaAge(item.modifiedAt, now),
		]
			.filter(Boolean)
			.join(' · ');
	}

	function measure(path: string, duration: number): void {
		if (Number.isFinite(duration)) lengths.set(path, duration);
	}

	function open(item: ContextMedia, row: EventTarget | null): void {
		if (item.category === 'audio')
			toggle(row instanceof Element ? row.querySelector('audio') : null);
		else if (IN_GALLERY.has(item.category)) view(item);
		else if (item.category === 'documents' && !/\.pdf$/iu.test(item.path))
			openWorkstreamFileCommand(workstreamId, item.path, fileName(item.path));
		else onopenfile(item.path);
	}

	function toggle(audio: HTMLAudioElement | null): void {
		if (!audio) return;
		if (audio.paused) void audio.play();
		else audio.pause();
	}

	function view(item: ContextMedia): void {
		viewing = {
			images: shown
				.filter((each) => IN_GALLERY.has(each.category))
				.map((each) => ({
					id: each.path,
					name: inContext(each.path),
					kind: 'workstream',
					media: each.category === 'videos' ? 'video' : 'image',
				})),
			startId: item.path,
		};
	}

	function playOnHover(video: HTMLVideoElement): () => void {
		const row = video.closest('button') ?? video;
		const play = (): void => {
			if (!prefersReducedMotion.current) video.play().catch(() => undefined);
		};
		const rewind = (): void => {
			video.pause();
			video.currentTime = 0;
		};
		row.addEventListener('pointerenter', play);
		row.addEventListener('pointerleave', rewind);
		return () => {
			row.removeEventListener('pointerenter', play);
			row.removeEventListener('pointerleave', rewind);
		};
	}

	function moveAlongTabs(event: KeyboardEvent & { currentTarget: HTMLElement }): void {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (step === undefined) return;
		const index =
			(tabs.findIndex((tab) => tab.category === category) + step + tabs.length) % tabs.length;
		const next = tabs[index];
		if (!next) return;
		event.preventDefault();
		chosen = next.category;
		event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[index]?.focus();
	}
</script>

{#snippet badge(icon: IconName, hides: boolean)}
	<span
		class={[
			'border-surface-elevated-border bg-surface-elevated/80 text-fg-default absolute inset-0 m-auto grid size-6 place-items-center rounded-full border-[0.5px]',
			hides && 'transition-opacity motion-safe:group-hover/tile:opacity-0',
		]}
	>
		<Icon name={icon} size={12} />
	</span>
{/snippet}

{#snippet thumb(item: ContextMedia)}
	{@const picture = 'size-full object-cover object-top-left'}
	<span
		class="bg-surface-100 outline-border-subtle group-hover/tile:outline-border-default relative block aspect-[4/3] w-[72px] shrink-0 overflow-hidden rounded-md outline-[0.5px] -outline-offset-[0.5px] transition-[outline-color]"
	>
		{#if item.category === 'images'}
			<img src={source(item)} alt="" loading="lazy" decoding="async" class={picture} />
		{:else if item.category === 'videos'}
			<video
				src={source(item)}
				muted
				loop
				playsinline
				preload="metadata"
				aria-hidden="true"
				class={picture}
				onloadedmetadata={(event) => measure(item.path, event.currentTarget.duration)}
				{@attach playOnHover}
			></video>
			{@render badge('play', true)}
		{:else if item.category === 'audio'}
			<audio
				src={source(item)}
				preload="metadata"
				aria-label={fileName(item.path)}
				onloadedmetadata={(event) => measure(item.path, event.currentTarget.duration)}
				onplay={() => playing.add(item.path)}
				onpause={() => playing.delete(item.path)}
			></audio>
			{@render badge(playing.has(item.path) ? 'pause' : 'play', false)}
		{:else if item.category === 'pages' && !stillless.has(item.path)}
			<img
				src={pageStillUrl(workstreamId, item.path)}
				alt=""
				loading="lazy"
				decoding="async"
				class={picture}
				onerror={() => stillless.add(item.path)}
			/>
		{:else}
			<span class="grid size-full place-items-center">
				<FileTypeIcon path={item.path} size={20} />
			</span>
		{/if}
	</span>
{/snippet}

<svelte:window bind:innerHeight />

<div class="flex h-full min-h-0 flex-col">
	{#if listing?.status === 'ready' && media.length > 0}
		<div
			class="flex flex-wrap items-center gap-1 px-3 pb-2"
			role="tablist"
			aria-label="Media types"
			tabindex="-1"
			onkeydown={moveAlongTabs}
		>
			{#each tabs as tab (tab.category)}
				{@const selected = tab.category === category}
				<Button
					bare
					id={`${uid}-${tab.category}`}
					role="tab"
					ariaSelected={selected}
					ariaControls={`${uid}-list`}
					tabindex={selected ? 0 : -1}
					class={[
						'flex h-[26px] cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs transition-[color]',
						selected
							? 'bg-surface-elevated-selected text-fg-default'
							: 'text-fg-secondary hover:bg-surface-50-hover',
					]}
					onclick={() => (chosen = tab.category)}
				>
					{TAB_LABELS[tab.category]}
					<span class="text-fg-tertiary tabular-nums">{tab.count}</span>
				</Button>
			{/each}
			<span class="text-fg-tertiary text-2xs ml-auto truncate pr-1 font-mono">.context</span>
		</div>
		<ScrollableDiv
			class="min-h-0 flex-1"
			contentClass="px-2 pb-2.5"
			fadeEdges
			bind:viewportRef={viewport}
			onscroll={(event) => (listTop = event.currentTarget.scrollTop)}
			onscrollend={(event) => (settledTop = event.currentTarget.scrollTop)}
		>
			<div
				id={`${uid}-list`}
				role="tabpanel"
				aria-labelledby={`${uid}-${category}`}
				class="relative"
				style:height="{shown.length * ROW_PX}px"
				data-testid="media-panel-list"
			>
				{#each rows as { item, at } (item.path)}
					<div class="absolute inset-x-0 pb-0.5" style:top="{at * ROW_PX}px">
						<Button
							bare
							class="group/tile hover:bg-surface-50-hover focus-visible:ring-button-primary/40 flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg p-1.5 text-left outline-none focus-visible:ring-2"
							data-workstream-image={item.path}
							{...item.category === 'audio' ? { ariaPressed: playing.has(item.path) } : {}}
							onclick={(event) => open(item, event.currentTarget)}
						>
							{@render thumb(item)}
							<span class="flex min-w-0 flex-1 flex-col gap-0.5">
								<span class="flex min-w-0 text-xs">
									<span class="text-fg-tertiary min-w-0 truncate">{folderOf(item.path)}</span>
									<span class="text-fg-default max-w-full shrink-0 truncate">
										{fileName(item.path)}
									</span>
								</span>
								<span class="text-fg-tertiary text-2xs truncate">{details(item)}</span>
							</span>
						</Button>
					</div>
				{/each}
			</div>
		</ScrollableDiv>
	{:else}
		<div
			class="text-fg-tertiary flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-5 pb-12 text-center text-xs"
			role={listing?.status === 'failed' ? 'alert' : 'status'}
		>
			{#if listing === null || listing.status === 'loading'}
				<BusyIcon size={16} />
				Looking in .context
			{:else if listing.status === 'failed'}
				<Icon name="alert" size={16} class="text-error-content" />
				<span class="text-fg-secondary max-w-[48ch]">{listing.error}</span>
			{:else}
				<Icon name="image" size={16} />
				No media yet. Agents save it here
			{/if}
		</div>
	{/if}
</div>

{#if viewing}
	<ImageGallery
		{workstreamId}
		images={viewing.images}
		startId={viewing.startId}
		onclose={() => (viewing = null)}
	/>
{/if}
