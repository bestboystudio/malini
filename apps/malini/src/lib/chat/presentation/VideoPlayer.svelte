<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { on } from 'svelte/events';
	import { fade } from 'svelte/transition';
	import type { VideoChapter } from '$contract/workstream-images';
	import { Button } from '$hyper-ui/components/button';
	import { Dropdown, DropdownItem } from '$hyper-ui/components/dropdown';
	import { MediaTimeline } from '$hyper-ui/components/media-timeline';
	import { BusyIcon, Icon, type IconName } from '$hyper-ui/icons';
	import { registerEscapeScope } from '$hyper-ui/overlay';
	import { chooseVideoPreferencesCommand } from '$lib/chat/application/commands/choose-video-preferences.command';
	import { rememberVideoPositionCommand } from '$lib/chat/application/commands/remember-video-position.command';
	import { videoPositionsQuery } from '$lib/chat/application/queries/video-positions.query.svelte';
	import { videoPreferencesQuery } from '$lib/chat/application/queries/video-preferences.query.svelte';
	import { chapterAt, clock, resumePoint } from '$lib/chat/domain/video-playback';
	import {
		stepVideoSpeed,
		VIDEO_SPEEDS,
		type VideoSpeed,
	} from '$lib/chat/domain/video-preferences';
	import { motionMs } from '$shared/motion/arrival-motion';
	import PlayerButton from './PlayerButton.svelte';
	import type { Playback, VideoHandoff } from './transcript-gallery';
	import VideoShortcuts from './VideoShortcuts.svelte';
	import VideoVolume from './VideoVolume.svelte';

	interface Props {
		src: string;
		label: string;
		autoplay: boolean;
		start?: Playback | undefined;
		audible?: boolean;
		autohide?: boolean;
		chapters?: readonly VideoChapter[];
		marker?: number | null;
		before?: Readonly<{ src: string | null; path: string | null }> | undefined;
		caption?: Snippet | undefined;
		onopen?: ((handoff: VideoHandoff) => void) | undefined;
		onclose?: (() => void) | undefined;
		onbrowse?: ((by: 1 | -1) => void) | undefined;
		onerror?: (() => void) | undefined;
	}

	type Notice = Readonly<{ id: number; icon: IconName | null; text: string; level: number | null }>;
	type Flash = Readonly<{ id: number; icon: 'play' | 'pause' }>;
	type Streak = Readonly<{ id: number; seconds: number }>;
	type Boost = 'key' | 'pointer';

	let {
		src,
		label,
		autoplay,
		start,
		audible = false,
		autohide = false,
		chapters = [],
		marker = null,
		before,
		caption,
		onopen,
		onclose,
		onbrowse,
		onerror,
	}: Props = $props();

	const FPS = 60;
	const REST_MS = 2000;
	const HOLD_MS = 300;
	const SPINNER_MS = 300;
	const STREAK_MS = 700;
	const NOTICE_MS = 800;
	const SKIP_SECONDS = 1;
	const JUMP_SECONDS = 10;
	const VOLUME_STEP = 0.05;
	const SAVE_EVERY_SECONDS = 5;
	const CHAPTER_RESTART_SECONDS = 2;
	const BOOST_SPEED = 2;
	const REPEATING_KEYS = new Set([
		'ArrowLeft',
		'ArrowRight',
		'ArrowUp',
		'ArrowDown',
		'j',
		'l',
		',',
		'.',
	]);
	const pictureInPicture = document.pictureInPictureEnabled;

	let video = $state<HTMLVideoElement>();
	let companion = $state<HTMLVideoElement>();
	let surface = $state<HTMLButtonElement | null>(null);
	let scrubber = $state<HTMLInputElement>();
	let paused = $state(true);
	let time = $state(untrack(() => start?.at ?? marker ?? 0));
	let duration = $state(0);
	let ranges = $state<{ start: number; end: number }[]>([]);
	let heard = $state(false);
	let videoWidth = $state(0);
	let videoHeight = $state(0);
	let resting = $state(false);
	let waiting = $state(false);
	let pictured = $state(false);
	let boost = $state<Boost | null>(null);
	let flash = $state<Flash | null>(null);
	let notice = $state<Notice | null>(null);
	let streak = $state<Streak | null>(null);
	let speedOpen = $state(false);
	let chaptersOpen = $state(false);
	let sheetOpen = $state(false);
	let restTimer: ReturnType<typeof setTimeout> | undefined;
	let waitTimer: ReturnType<typeof setTimeout> | undefined;
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;
	let streakTimer: ReturnType<typeof setTimeout> | undefined;
	let pendingSeek: number | null = null;
	let previewAt = 0;
	const previewShown = new WeakMap<HTMLVideoElement, number>();
	let loadedSrc: string | undefined;
	let lastSaved = 0;
	let spaceDown = false;
	let boostResumes = false;
	let swallowClick = false;
	let autoplaying = untrack(() => autoplay);
	let pending = $state<Playback | null>(untrack(() => start ?? null));
	const preferences = $derived(videoPreferencesQuery.data);
	const muted = $derived(preferences.muted || !(heard || audible));
	const stopped = $derived(pending ? !pending.playing : paused);
	const length = $derived(Number.isFinite(duration) ? duration : 0);
	const frameRatio = $derived(
		videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 16 / 10,
	);
	const ratio = $derived(before ? frameRatio * 2 : frameRatio);
	const previewSources = $derived(before ? [before.src, src] : [src]);
	const chapter = $derived(chapterAt(chapters, time));
	const starts = $derived(chapters.map((each) => each.start));
	const bufferedTo = $derived(
		ranges.find((range) => range.start <= time + 0.5 && time <= range.end)?.end ?? 0,
	);
	const resumeKey = $derived(src.split('?', 1)[0] ?? src);
	const menuOpen = $derived(speedOpen || chaptersOpen);

	$effect(() => {
		for (const node of [video, companion]) {
			if (!node) continue;
			node.defaultPlaybackRate = preferences.speed;
			node.playbackRate = boost ? Math.max(BOOST_SPEED, preferences.speed) : preferences.speed;
		}
		if (!video) return;
		video.muted = muted;
		video.volume = preferences.volume;
	});

	$effect(() => {
		if (!companion) return;
		if (paused) companion.pause();
		else void companion.play().catch(() => {});
	});

	$effect(follow);

	$effect(() => {
		if (!video) return;
		const playing = autoplay;
		untrack(() => {
			if (playing && !autoplaying) seek(0);
			autoplaying = playing;
			if (playing) play();
			else hold();
		});
	});

	$effect(() => {
		const node = video;
		const key = resumeKey;
		if (!node) return;
		const enter = on(node, 'enterpictureinpicture', () => (pictured = true));
		const leave = on(node, 'leavepictureinpicture', () => (pictured = false));
		return () => {
			enter();
			leave();
			if (!untrack(() => pending))
				rememberVideoPositionCommand(key, node.currentTime, node.duration);
		};
	});

	$effect(() => {
		if (!sheetOpen) return;
		return registerEscapeScope(() => (sheetOpen = false));
	});

	$effect(() => () => {
		for (const timer of [restTimer, waitTimer, holdTimer, noticeTimer, streakTimer]) {
			clearTimeout(timer);
		}
	});

	$effect.pre(() => {
		if (video && loadedSrc !== undefined && src !== loadedSrc) {
			pending ??= { at: video.currentTime, playing: !video.paused };
		}
		loadedSrc = src;
	});

	function resume(): void {
		if (!video) return;
		if (!pending) {
			const saved =
				resumePoint(videoPositionsQuery.data[resumeKey], video.duration) ??
				(marker === null ? null : Math.min(marker, video.duration));
			if (saved !== null) time = saved;
			return;
		}
		time = Math.min(pending.at, video.duration);
		if (pending.playing) void video.play().catch(() => {});
		else video.pause();
		pending = null;
	}

	function playback(): Playback {
		return { at: pending?.at ?? time, playing: running() };
	}

	function adopt(next: Playback): void {
		pending = next;
		if (video && video.readyState >= HTMLMediaElement.HAVE_METADATA) resume();
	}

	function open(): void {
		heard = true;
		const handoff = { playback: playback(), resume: adopt };
		hold();
		onopen?.(handoff);
	}

	export function release(): Playback {
		const left = playback();
		hold();
		return left;
	}

	function wake(): void {
		resting = false;
		clearTimeout(restTimer);
		if (autohide && video && !video.paused) restTimer = setTimeout(() => (resting = true), REST_MS);
	}

	function running(): boolean {
		return pending ? pending.playing : video !== undefined && !video.paused;
	}

	function toggle(): void {
		heard = true;
		flash = { id: (flash?.id ?? 0) + 1, icon: running() ? 'pause' : 'play' };
		if (running()) hold();
		else play();
	}

	function hold(): void {
		if (pending) pending = { ...pending, playing: false };
		else video?.pause();
	}

	function play(): void {
		if (pending) pending = { ...pending, playing: true };
		else void video?.play().catch(() => {});
	}

	function position(): number {
		return pending?.at ?? pendingSeek ?? time;
	}

	function step(frames: number): void {
		hold();
		seekTo(position() + frames / FPS);
	}

	function scrub(): void {
		if (!running()) return;
		hold();
		addEventListener('pointerup', play, { once: true });
	}

	function seek(to: number): void {
		if (pending) pending = { ...pending, at: to };
		if (video?.seeking) pendingSeek = to;
		else time = to;
	}

	function seekTo(to: number): void {
		seek(Math.min(length, Math.max(0, to)));
	}

	function seeked(): void {
		if (pendingSeek !== null) time = pendingSeek;
		pendingSeek = null;
		flow();
		save();
	}

	function save(): void {
		if (!video || pending) return;
		lastSaved = video.currentTime;
		rememberVideoPositionCommand(resumeKey, video.currentTime, video.duration);
	}

	function track(): void {
		if (Math.abs(time - lastSaved) >= SAVE_EVERY_SECONDS) save();
	}

	function stall(): void {
		clearTimeout(waitTimer);
		waitTimer = setTimeout(() => (waiting = true), SPINNER_MS);
	}

	function flow(): void {
		clearTimeout(waitTimer);
		waiting = false;
	}

	function changeSound(sound: Readonly<{ muted: boolean; volume: number }>): void {
		heard = true;
		chooseVideoPreferencesCommand(sound);
	}

	function announce(icon: IconName | null, text: string, meter: number | null = null): void {
		notice = { id: (notice?.id ?? 0) + 1, icon, text, level: meter };
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), NOTICE_MS);
	}

	function announceSound(silent: boolean, volume: number): void {
		const quiet = silent || volume === 0;
		announce(
			quiet ? 'volume-off' : 'volume',
			silent ? 'Muted' : `${Math.round(volume * 100)}%`,
			quiet ? 0 : volume,
		);
	}

	function nudgeVolume(by: number): void {
		const volume = Math.round(Math.min(1, Math.max(0, preferences.volume + by)) * 100) / 100;
		const silent = volume === 0 || (by < 0 && muted);
		changeSound({ muted: silent, volume });
		announceSound(silent, volume);
	}

	function toggleMute(): void {
		const sound = {
			muted: !muted,
			volume: muted && preferences.volume === 0 ? 1 : preferences.volume,
		};
		changeSound(sound);
		announceSound(sound.muted, sound.volume);
	}

	function chooseSpeed(speed: VideoSpeed): void {
		chooseVideoPreferencesCommand({ speed });
	}

	function changeSpeed(by: number): void {
		const speed = stepVideoSpeed(preferences.speed, by);
		chooseSpeed(speed);
		announce(null, `${speed}×`);
	}

	function skip(seconds: number): void {
		const from = position();
		seekTo(from + seconds);
		if (position() === from) return;
		const joined =
			streak !== null && Math.sign(streak.seconds) === Math.sign(seconds) ? streak : null;
		streak = joined
			? { id: joined.id, seconds: joined.seconds + seconds }
			: { id: (streak?.id ?? 0) + 1, seconds };
		clearTimeout(streakTimer);
		streakTimer = setTimeout(() => (streak = null), STREAK_MS);
	}

	function jumpChapter(by: number): boolean {
		if (chapters.length === 0) return false;
		const at = position();
		const to =
			by > 0
				? chapters.find((each) => each.start > at + 1 / FPS)?.start
				: (chapters.filter((each) => each.start < at - CHAPTER_RESTART_SECONDS).at(-1)?.start ?? 0);
		if (to === undefined) return true;
		seekTo(to);
		const title = chapterAt(chapters, to)?.title;
		if (title) announce('list-indent', title);
		return true;
	}

	function startBoost(by: Boost): void {
		boostResumes = !running();
		boost = by;
		if (boostResumes) play();
	}

	function endBoost(): void {
		if (boost === null) return;
		boost = null;
		if (boostResumes) hold();
	}

	function pressSpace(): void {
		if (spaceDown) return;
		spaceDown = true;
		clearTimeout(holdTimer);
		holdTimer = setTimeout(() => startBoost('key'), HOLD_MS);
	}

	function cancelHold(): void {
		spaceDown = false;
		clearTimeout(holdTimer);
		endBoost();
	}

	function pressPicture(event: PointerEvent): void {
		swallowClick = false;
		if (event.button !== 0) return;
		clearTimeout(holdTimer);
		holdTimer = setTimeout(() => startBoost('pointer'), HOLD_MS);
		addEventListener('pointerup', releasePicture, { once: true });
	}

	function releasePicture(): void {
		clearTimeout(holdTimer);
		if (boost !== 'pointer') return;
		endBoost();
		swallowClick = true;
	}

	function clickPicture(): void {
		if (swallowClick) swallowClick = false;
		else toggle();
	}

	function toggleSize(): boolean {
		if (onopen) open();
		else if (onclose) onclose();
		else return false;
		return true;
	}

	function togglePictureInPicture(): void {
		if (!video) return;
		if (document.pictureInPictureElement === video) {
			void document.exitPictureInPicture().catch(() => {});
		} else {
			void video.requestPictureInPicture().catch(() => {});
		}
	}

	export function keydown(event: KeyboardEvent): void {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || menuOpen) return;
		const target = event.target;
		if (target instanceof HTMLInputElement && target !== scrubber) return;
		if (target instanceof HTMLTextAreaElement) return;
		if (event.key === ' ' && target instanceof HTMLButtonElement && target !== surface) return;
		if (!act(event)) return;
		event.preventDefault();
		wake();
	}

	export function keyup(event: KeyboardEvent): void {
		if (event.key !== ' ' || !spaceDown) return;
		event.preventDefault();
		spaceDown = false;
		clearTimeout(holdTimer);
		if (boost === 'key') endBoost();
		else toggle();
	}

	function act(event: KeyboardEvent): boolean {
		const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
		if (event.repeat && !REPEATING_KEYS.has(key)) return key === ' ';
		if (key === 'ArrowLeft' || key === 'ArrowRight') {
			const by = key === 'ArrowRight' ? 1 : -1;
			if (event.altKey) return jumpChapter(by);
			skip(by * SKIP_SECONDS);
			return true;
		}
		if (event.altKey) return false;
		switch (key) {
			case ' ':
				pressSpace();
				return true;
			case 'k':
				toggle();
				return true;
			case 'j':
				skip(-JUMP_SECONDS);
				return true;
			case 'l':
				skip(JUMP_SECONDS);
				return true;
			case 'ArrowUp':
				if (onbrowse) onbrowse(-1);
				else nudgeVolume(VOLUME_STEP);
				return true;
			case 'ArrowDown':
				if (onbrowse) onbrowse(1);
				else nudgeVolume(-VOLUME_STEP);
				return true;
			case 'm':
				toggleMute();
				return true;
			case ',':
				step(-1);
				return true;
			case '.':
				step(1);
				return true;
			case '<':
				changeSpeed(-1);
				return true;
			case '>':
				changeSpeed(1);
				return true;
			case 'Home':
				seekTo(0);
				return true;
			case 'End':
				seekTo(length - 1 / FPS);
				return true;
			case 'f':
				return toggleSize();
			case 'i':
				if (pictureInPicture) togglePictureInPicture();
				return pictureInPicture;
			case '?':
				sheetOpen = !sheetOpen;
				return true;
			default:
				if (!/^\d$/u.test(key)) return false;
				seekTo((length * Number(key)) / 10);
				return true;
		}
	}

	function follow(): void {
		const target = time;
		const tolerance = paused ? 1e-3 : 2 / FPS;
		if (!companion || companion.seeking) return;
		if (Math.abs(companion.currentTime - target) > tolerance) companion.currentTime = target;
	}

	function frameAt(at: number): Attachment<HTMLVideoElement> {
		return (node) => {
			previewAt = at;
			if (!node.seeking && node.readyState >= HTMLMediaElement.HAVE_METADATA) showFrame(node);
		};
	}

	function showFrame(node: HTMLVideoElement): void {
		if (previewShown.get(node) === previewAt) return;
		previewShown.set(node, previewAt);
		node.currentTime = previewAt;
	}
</script>

<svelte:window onblur={cancelHold} />

{#snippet framePreview(at: number)}
	{@const title = chapterAt(chapters, at)?.title}
	<div class="flex flex-col items-center gap-1.5">
		<div
			class={[
				'grid overflow-hidden rounded-md bg-black shadow-lg ring-1 ring-white/25',
				before && 'grid-cols-2 gap-0.5',
			]}
			style:width={before ? 'clamp(176px, 40cqw, 400px)' : 'clamp(96px, 26cqw, 200px)'}
			style:aspect-ratio={ratio}
		>
			{#each previewSources as source, index (index)}
				<video
					src={source ?? undefined}
					muted
					playsinline
					preload="auto"
					aria-hidden="true"
					class="block size-full min-w-0 object-contain"
					{@attach frameAt(at)}
					onloadedmetadata={(event) => showFrame(event.currentTarget)}
					onseeked={(event) => showFrame(event.currentTarget)}
				></video>
			{/each}
		</div>
		<span
			class="flex max-w-60 items-center gap-2 rounded-md bg-black/75 px-2 py-0.5 text-xs whitespace-nowrap text-white"
		>
			<span class="font-mono tabular-nums">{clock(at)}</span>
			{#if title}
				<span class="truncate font-medium">{title}</span>
			{/if}
		</span>
	</div>
{/snippet}

<div class="[container-type:size] absolute inset-0 grid place-items-center">
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		class="group/player @container/player pointer-events-auto relative rounded-md"
		style:width="min(100cqw, 100cqh * {ratio})"
		style:aspect-ratio={ratio}
		data-testid="video-player"
		role="group"
		onpointermove={wake}
		onkeydown={keydown}
		onkeyup={keyup}
	>
		<div
			class={['size-full rounded-[inherit]', before && 'grid grid-cols-2 gap-0.5']}
			data-testid={before ? 'video-compare' : undefined}
		>
			{#if before}
				<video
					bind:this={companion}
					src={before.src ?? undefined}
					muted
					loop
					playsinline
					preload="auto"
					aria-label={`Before: ${label}`}
					class="block size-full min-w-0 rounded-l-[inherit] object-contain"
					onloadedmetadata={follow}
					onseeked={follow}
				></video>
			{/if}
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				bind:this={video}
				bind:paused
				bind:currentTime={time}
				bind:duration
				bind:buffered={ranges}
				bind:videoWidth
				bind:videoHeight
				{src}
				aria-label={before ? `After: ${label}` : label}
				loop
				playsinline
				preload="metadata"
				class={[
					'block size-full min-w-0 object-contain',
					before ? 'rounded-r-[inherit]' : 'rounded-[inherit]',
				]}
				onplay={wake}
				onpause={() => {
					wake();
					save();
				}}
				onseeking={stall}
				onseeked={seeked}
				onwaiting={stall}
				onplaying={flow}
				oncanplay={flow}
				ontimeupdate={track}
				onloadedmetadata={resume}
				{onerror}
			></video>
		</div>
		{#if before}
			<div class="pointer-events-none absolute inset-0 grid grid-cols-2 gap-0.5">
				<span class="flex items-start p-2">
					<span
						class="bg-surface-invert text-fg-invert rounded-full px-1.5 text-[11px] leading-[18px] font-medium shadow-sm"
					>
						Before
					</span>
				</span>
				<span class="flex items-start p-2">
					<span
						class="bg-brand text-brand-content rounded-full px-1.5 text-[11px] leading-[18px] font-medium shadow-sm"
					>
						After
					</span>
				</span>
			</div>
		{/if}
		<Button
			bare
			bind:element={surface}
			ariaLabel={stopped ? `Play ${label}` : `Pause ${label}`}
			tabindex={-1}
			class={[
				'absolute inset-0 rounded-[inherit] select-none',
				resting ? 'cursor-none' : 'cursor-default',
			]}
			onclick={clickPicture}
			ondblclick={() => toggleSize()}
			onpointerdown={pressPicture}
		>
			{#if before?.path}
				<span class="grid size-full grid-cols-2">
					<span data-workstream-image={before.path}></span>
				</span>
			{/if}
		</Button>
		{#if caption}
			<div
				class={[
					'pointer-events-none absolute inset-0 transition-transform duration-150 [--lift:-4rem] group-has-[:active]/player:translate-y-(--lift) group-has-[:focus-visible]/player:translate-y-(--lift) motion-reduce:transition-none @2xl/player:[--lift:-2.75rem]',
					menuOpen ? 'translate-y-(--lift)' : !resting && 'group-hover/player:translate-y-(--lift)',
				]}
			>
				{@render caption()}
			</div>
		{/if}
		<div class="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
			{#if flash}
				{#key flash.id}
					<span
						class="flash absolute top-1/2 left-1/2 grid size-14 place-items-center rounded-full bg-black/50 text-white"
						data-testid="video-flash"
					>
						<Icon name={flash.icon} size={22} />
					</span>
				{/key}
			{/if}
			{#if waiting}
				<span
					class="absolute top-1/2 left-1/2 grid size-14 -translate-1/2 place-items-center rounded-full bg-black/50 text-white"
					data-testid="video-buffering"
					in:fade={{ duration: motionMs(150) }}
				>
					<BusyIcon size={24} />
				</span>
			{/if}
			{#if streak}
				{@const skipped = Math.abs(streak.seconds)}
				<span
					class={[
						'absolute top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 rounded-full bg-black/60 px-4 py-3 text-xs font-medium text-white tabular-nums backdrop-blur-sm @2xl/player:px-5 @2xl/player:py-4 @2xl/player:text-sm',
						streak.seconds < 0 ? 'left-[8%]' : 'right-[8%]',
					]}
					data-testid="video-skip"
					out:fade={{ duration: motionMs(200) }}
				>
					<Icon name="chevrons-right" size={18} class={[streak.seconds < 0 && '-scale-x-100']} />
					{skipped}
					{skipped === 1 ? 'second' : 'seconds'}
				</span>
			{/if}
			{#if boost}
				<span
					class="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/10 backdrop-blur-sm @2xl/player:top-4 @2xl/player:px-3.5 @2xl/player:py-1.5 @2xl/player:text-sm"
					data-testid="video-boost"
					transition:fade={{ duration: motionMs(120) }}
				>
					{BOOST_SPEED}×
					<Icon name="chevrons-right" size={14} />
				</span>
			{:else if notice}
				<span
					class="absolute top-3 left-1/2 flex max-w-[80%] -translate-x-1/2 items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white tabular-nums ring-1 ring-white/10 backdrop-blur-sm @2xl/player:top-4 @2xl/player:px-3.5 @2xl/player:py-1.5 @2xl/player:text-sm"
					data-testid="video-notice"
					out:fade={{ duration: motionMs(200) }}
				>
					{#if notice.icon}
						<Icon name={notice.icon} size={14} class="shrink-0" />
					{/if}
					<span class="truncate">{notice.text}</span>
					{#if notice.level !== null}
						<span class="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-white/25">
							<span class="bg-brand block h-full" style:width="{notice.level * 100}%"></span>
						</span>
					{/if}
				</span>
			{/if}
		</div>
		<span class="sr-only" aria-live="polite" aria-atomic="true">
			{boost ? `${BOOST_SPEED}×` : (notice?.text ?? '')}
		</span>
		<div
			class={[
				'pointer-events-none absolute inset-x-0 bottom-0 h-32 max-h-full rounded-b-[inherit] bg-linear-to-t from-black/80 via-black/40 to-transparent transition-opacity duration-150 motion-reduce:transition-none',
				menuOpen
					? 'opacity-100'
					: [
							'opacity-0 group-has-[:active]/player:opacity-100 group-has-[:focus-visible]/player:opacity-100',
							!resting && 'group-hover/player:opacity-100',
						],
			]}
		></div>
		<div
			class={[
				'absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-x-0.5 px-2 pb-1 transition-opacity duration-150 motion-reduce:transition-none @2xl/player:h-11 @2xl/player:flex-nowrap @2xl/player:pb-0',
				menuOpen
					? 'opacity-100'
					: [
							'opacity-0 group-has-[:active]/player:opacity-100 group-has-[:focus-visible]/player:opacity-100 hover:opacity-100',
							!resting && 'group-hover/player:opacity-100',
						],
			]}
			role="group"
			aria-label="Video controls"
		>
			<PlayerButton
				tooltip={stopped ? 'Play' : 'Pause'}
				label={stopped ? 'Play' : 'Pause'}
				keys="k"
				onclick={toggle}
			>
				<Icon name={stopped ? 'play' : 'pause'} size={16} />
			</PlayerButton>
			<VideoVolume {muted} volume={preferences.volume} onchange={changeSound} />
			<span class="shrink-0 pl-1 font-mono text-xs text-white/85 tabular-nums @2xl/player:pr-1">
				{clock(time)}
				<span class="pl-1.5 @2xl/player:hidden">/</span>
			</span>
			<div
				class="order-first flex w-full px-1 @2xl/player:order-none @2xl/player:mx-1.5 @2xl/player:w-auto @2xl/player:min-w-0 @2xl/player:flex-1 @2xl/player:px-0"
			>
				<MediaTimeline
					bind:input={scrubber}
					value={time}
					max={length}
					step={1 / FPS}
					label="Scrub the recording"
					valueText="{clock(time)} of {clock(length)}{chapter ? `, ${chapter.title}` : ''}"
					buffered={bufferedTo}
					chapters={starts}
					{marker}
					preview={framePreview}
					onseek={seek}
					ongrab={scrub}
				/>
			</div>
			<div class="flex min-w-0 flex-1 items-center gap-x-0.5 @2xl/player:flex-none">
				<span class="flex">
					<PlayerButton
						tooltip={preferences.remaining ? 'Show the length' : 'Show the time left'}
						label={preferences.remaining ? 'Show the length' : 'Show the time left'}
						wide
						onclick={() => chooseVideoPreferencesCommand({ remaining: !preferences.remaining })}
					>
						<span class="font-mono font-normal tabular-nums">
							{preferences.remaining ? `-${clock(length - time)}` : clock(length)}
						</span>
					</PlayerButton>
				</span>
				{#if chapters.length > 0}
					<span class="flex min-w-0">
						<Dropdown
							bind:open={chaptersOpen}
							side="top"
							align="end"
							contentClass="max-h-72 w-72 overflow-y-auto p-1.5"
						>
							{#snippet trigger()}
								<PlayerButton
									tooltip="Chapters"
									label="Chapters"
									wide
									shrinks
									expanded={chaptersOpen}
								>
									<Icon name="list-indent" size={16} class="shrink-0" />
									{#if chapter}
										<span
											class="hidden max-w-40 min-w-0 truncate @md/player:block @2xl/player:hidden @4xl/player:block"
										>
											{chapter.title}
										</span>
									{/if}
								</PlayerButton>
							{/snippet}
							{#snippet content()}
								{#each chapters as each (each.start)}
									<DropdownItem
										role="menuitemradio"
										aria-checked={each === chapter}
										selected={each === chapter}
										onSelect={() => seekTo(each.start)}
									>
										<span class="text-fg-tertiary w-12 shrink-0 font-mono text-xs tabular-nums">
											{clock(each.start)}
										</span>
										<span class="truncate">{each.title}</span>
									</DropdownItem>
								{/each}
							{/snippet}
						</Dropdown>
					</span>
				{/if}
				<span class="flex-1 @2xl/player:hidden"></span>
				<span class="hidden @xs/player:flex">
					<Dropdown bind:open={speedOpen} side="top" align="end" contentClass="w-32 p-1.5">
						{#snippet trigger()}
							<PlayerButton
								tooltip="Playback speed"
								label="Playback speed {preferences.speed}×"
								wide
								expanded={speedOpen}
							>
								<span class="min-w-7 text-center tabular-nums">{preferences.speed}×</span>
							</PlayerButton>
						{/snippet}
						{#snippet content()}
							{#each VIDEO_SPEEDS as speed (speed)}
								<DropdownItem
									role="menuitemradio"
									aria-checked={speed === preferences.speed}
									checked={speed === preferences.speed}
									onSelect={() => chooseSpeed(speed)}
								>
									<span class="flex w-3.5 shrink-0">
										{#if speed === preferences.speed}
											<Icon name="check" size={14} />
										{/if}
									</span>
									<span class="tabular-nums">{speed}×</span>
								</DropdownItem>
							{/each}
						{/snippet}
					</Dropdown>
				</span>
				{#if pictureInPicture}
					<span class="hidden @2xl/player:flex">
						<PlayerButton
							tooltip={pictured ? 'Exit picture in picture' : 'Picture in picture'}
							label={pictured ? 'Exit picture in picture' : 'Picture in picture'}
							keys="i"
							onclick={togglePictureInPicture}
						>
							<Icon name="picture-in-picture" size={16} />
						</PlayerButton>
					</span>
				{/if}
				{#if onopen}
					<PlayerButton tooltip="Maximize" label="Maximize" keys="f" onclick={open}>
						<Icon name="maximize" size={16} />
					</PlayerButton>
				{:else if onclose}
					<PlayerButton tooltip="Minimize" label="Minimize" keys="f" onclick={onclose}>
						<Icon name="minimize" size={16} />
					</PlayerButton>
				{/if}
			</div>
		</div>
		{#if sheetOpen}
			<VideoShortcuts browses={onbrowse !== undefined} onclose={() => (sheetOpen = false)} />
		{/if}
	</div>
</div>

<style>
	.flash {
		translate: -50% -50%;
		animation: flash 500ms cubic-bezier(0.23, 1, 0.32, 1) forwards;
	}

	@keyframes flash {
		from {
			opacity: 1;
			scale: 1;
		}

		to {
			opacity: 0;
			scale: 1.6;
		}
	}

	@keyframes flash-fade {
		from {
			opacity: 1;
		}

		to {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.flash {
			animation-name: flash-fade;
		}
	}
</style>
