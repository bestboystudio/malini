<script lang="ts">
	import { onMount } from 'svelte';
	import { on } from 'svelte/events';
	import { Button } from '$hyper-ui/components/button';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { BusyIcon, Icon } from '$hyper-ui/icons';
	import { overlaySuppression } from '$hyper-ui/overlay';
	import { variantChoices } from '$shared/variants/variant-choices.store.svelte';
	import { pageSite } from '$contract/browser';

	import { cancelElementPickCommand } from '../application/commands/cancel-element-pick.command';
	import { goBackBrowserCommand } from '../application/commands/go-back-browser.command';
	import { goForwardBrowserCommand } from '../application/commands/go-forward-browser.command';
	import { loadBrowserStateCommand } from '../application/commands/load-browser-state.command';
	import { loadDarkPageCommand } from '../application/commands/load-dark-page.command';
	import { loadPersonalDataCommand } from '../application/commands/load-personal-data.command';
	import { togglePersonalDataCommand } from '../application/commands/toggle-personal-data.command';
	import { toggleDarkPageCommand } from '../application/commands/toggle-dark-page.command';
	import { navigateBrowserCommand } from '../application/commands/navigate-browser.command';
	import { openBrowserPageExternallyCommand } from '../application/commands/open-browser-page-externally.command';
	import { pictureBrowserPageCommand } from '../application/commands/picture-browser-page.command';
	import { placeBrowserViewCommand } from '../application/commands/place-browser-view.command';
	import { reloadBrowserCommand } from '../application/commands/reload-browser.command';
	import { settleBrowserAddressFocusCommand } from '../application/commands/settle-browser-address-focus.command';
	import { pickElementHook, type AddPagePick } from '../application/hooks/pick-element.hook';
	import { watchBrowserResizesHook } from '../application/hooks/watch-browser-resizes.hook';
	import { browserAddressFocusQuery } from '../application/queries/browser-address-focus.query.svelte';
	import { browserDragQuery } from '../application/queries/browser-drag.query.svelte';
	import { browserPickingQuery } from '../application/queries/browser-picking.query.svelte';
	import { browserSnapshotQuery } from '../application/queries/browser-snapshot.query.svelte';
	import { browserStateQuery } from '../application/queries/browser-state.query.svelte';
	import { darkPageQuery } from '../application/queries/dark-page.query.svelte';
	import { personalDataQuery } from '../application/queries/personal-data.query.svelte';
	import { browserAddressLabel, fullBrowserAddress } from '../domain/browser-address';
	import { browserTabKey, browserTabLabel } from '../domain/browser-tab';
	import {
		HIDDEN_BROWSER,
		browserPlacementFor,
		placedWidth,
		type BrowserCover,
	} from '../domain/browser-placement';
	import {
		isWorktreePage,
		steppedVariant,
		variantSwitcher,
		type OfferedVariant,
		type OfferedVariants,
		type VariantPage,
	} from '../domain/variant-pages';
	import AutofillOffer from './AutofillOffer.svelte';

	interface Props {
		workstreamId: string;
		tabId: string;
		offered: OfferedVariants;
		onpick: AddPagePick;
		column?: boolean;
		onclose?: (() => void) | undefined;
	}

	let { workstreamId, tabId, offered, onpick, column = false, onclose }: Props = $props();

	const NO_VARIANTS: readonly (readonly OfferedVariant[])[] = [];

	const tab = $derived({ workstreamId, tabId });
	const tabKey = $derived(browserTabKey(tab));
	const browser = $derived(browserStateQuery.data(tabKey));
	const picking = $derived(browserPickingQuery.data(tabKey));
	const snapshot = $derived(browserSnapshotQuery.data(tabKey));
	const wantsAddressFocus = $derived(browserAddressFocusQuery.data(tabKey));
	const dragging = $derived(browserDragQuery.data !== null);
	const label = $derived(browserTabLabel(browser));
	const url = $derived(browser?.url ?? '');
	const shownUrl = $derived(browserAddressLabel(url));
	const hasPage = $derived(url !== '');
	const failure = $derived(browser?.failure ?? null);
	const site = $derived(pageSite(url));
	const darkPage = $derived(site && failure === null ? darkPageQuery.data(site) : null);
	const hidesPersonalData = $derived(
		site && failure === null ? personalDataQuery.data(site) : null,
	);
	const settledUrl = $derived(browser && !browser.loading && failure === null ? url : '');
	const variants = $derived(isWorktreePage(url) ? offered.data(workstreamId) : NO_VARIANTS);
	const switcher = $derived(variantSwitcher(url, workstreamId, variants));
	const shownVariant = $derived(
		switcher && failure === null ? (switcher.pages[switcher.current]?.url ?? null) : null,
	);

	let draft: string | null = $state(null);
	let viewport: HTMLElement | null = null;

	const pickElement = pickElementHook((id, pick) => onpick(id, pick));

	$effect(() => watchBrowserResizesHook(tab, shownWidth, placeShown));

	$effect(() => {
		if (settledUrl) pictureBrowserPageCommand(tab);
	});

	$effect(() => {
		if (site) loadDarkPageCommand(site);
	});

	$effect(() => {
		if (site) loadPersonalDataCommand(site);
	});

	$effect(() => {
		if (shownVariant) variantChoices.show(shownVariant);
	});

	onMount(() => {
		loadBrowserStateCommand(tab);
		return () => {
			if (picking) cancelElementPickCommand(tab);
		};
	});

	function placeViewport(element: HTMLElement): void {
		const rect = element.getBoundingClientRect();
		placeBrowserViewCommand(
			tab,
			browserPlacementFor(rect, hasPage && failure === null, coverOf(rect)),
		);
	}

	function coverOf(rect: DOMRect): BrowserCover {
		if (dragging || overlaySuppression.blockingDepth > 0) return 'covered';
		const hole = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
		return overlaySuppression.isSuppressed(hole) ? 'overlapped' : 'none';
	}

	function followViewport(element: HTMLElement): () => void {
		viewport = element;
		let frame = requestAnimationFrame(follow);
		function follow(): void {
			placeViewport(element);
			frame = requestAnimationFrame(follow);
		}
		return () => {
			viewport = null;
			cancelAnimationFrame(frame);
			placeBrowserViewCommand(tab, HIDDEN_BROWSER);
		};
	}

	function shownWidth(): number | null {
		return viewport && placedWidth(viewport.getBoundingClientRect());
	}

	function placeShown(): void {
		if (viewport) placeViewport(viewport);
	}

	function focusNewTabAddress(field: HTMLInputElement): void {
		if (!wantsAddressFocus) return;
		field.focus();
		settleBrowserAddressFocusCommand(tab);
	}

	function onAddressInput(event: Event): void {
		if (event.currentTarget instanceof HTMLInputElement) draft = event.currentTarget.value;
	}

	function onAddressMousedown(event: MouseEvent): void {
		const field = event.currentTarget;
		if (event.button !== 0 || event.detail > 1 || event.shiftKey) return;
		if (field instanceof HTMLInputElement) startSelectionUnderMouse(field);
	}

	function startSelectionUnderMouse(field: HTMLInputElement): void {
		const { scrollLeft, selectionStart } = field;
		field.setSelectionRange(selectionStart, selectionStart);
		field.scrollLeft = scrollLeft;
	}

	function copyFullAddress(field: HTMLInputElement): () => void {
		return on(field, 'copy', (event) => {
			const { selectionStart, selectionEnd, value } = field;
			if (selectionStart !== 0 || !selectionEnd || !event.clipboardData) return;
			event.preventDefault();
			const copied = fullBrowserAddress(value.slice(0, selectionEnd), url);
			event.clipboardData.setData('text/plain', copied);
		});
	}

	function onAddressKeydown(event: KeyboardEvent): void {
		const field = event.currentTarget;
		if (!(field instanceof HTMLInputElement)) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			navigateBrowserCommand(tab, fullBrowserAddress(field.value, url));
			field.blur();
			return;
		}
		if (event.key !== 'Escape' || draft === null) return;
		event.preventDefault();
		draft = null;
		field.blur();
	}

	function onPickToggle(): void {
		if (picking) cancelElementPickCommand(tab);
		else pickElement(tab);
	}

	function variantLabel(page: VariantPage): string {
		return `Variant ${[page.id, page.name].filter(Boolean).join(' · ')}`;
	}

	function onStepVariant(step: number): void {
		const next = switcher && steppedVariant(switcher, step);
		if (next) navigateBrowserCommand(tab, next.url);
	}

	function onVariantKeydown(event: KeyboardEvent): void {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		onStepVariant(step);
	}
</script>

<section
	class="flex h-full min-h-0 min-w-0 flex-1 flex-col"
	aria-label={column ? label : undefined}
>
	<div
		class={[
			'@container/toolbar flex shrink-0 items-center gap-1 pt-0.5 pb-2',
			column ? 'px-2' : 'px-4',
		]}
	>
		<Tooltip content="Back" placement="top" class="shrink-0">
			<IconButton
				ariaLabel="Back"
				variant="ghost"
				size="md"
				disabled={!browser?.canGoBack}
				onclick={() => goBackBrowserCommand(tab)}
			>
				<Icon name="chevron-left" size={14} />
			</IconButton>
		</Tooltip>
		<Tooltip content="Forward" placement="top" class="shrink-0">
			<IconButton
				ariaLabel="Forward"
				variant="ghost"
				size="md"
				disabled={!browser?.canGoForward}
				onclick={() => goForwardBrowserCommand(tab)}
			>
				<Icon name="chevron-right" size={14} />
			</IconButton>
		</Tooltip>
		<div class="group/address relative mx-1 min-w-0 flex-1">
			{#if hasPage}
				<span class="absolute top-1/2 left-2.5 z-10 size-3.5 -translate-y-1/2">
					<Tooltip
						content="Reload"
						placement="top"
						class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-0 group-hover/address:opacity-100 has-focus-visible:opacity-100"
					>
						<IconButton
							ariaLabel="Reload"
							variant="ghost"
							size="xs"
							onclick={() => reloadBrowserCommand(tab)}
						>
							<Icon name="refresh" size={14} />
						</IconButton>
					</Tooltip>
				</span>
			{/if}
			<TextInput
				type="url"
				size="xs"
				value={draft ?? shownUrl}
				ariaLabel="Page address"
				placeholder="Type a URL"
				autocomplete="off"
				inputClass="text-xs"
				oninput={onAddressInput}
				onmousedown={onAddressMousedown}
				onfocus={() => (draft ??= shownUrl)}
				onkeydown={onAddressKeydown}
				onblur={() => (draft = null)}
				{@attach focusNewTabAddress}
				{@attach copyFullAddress}
			>
				{#snippet icon()}
					<span
						class={[
							'flex',
							hasPage &&
								'group-hover/address:invisible group-has-[button:focus-visible]/address:invisible',
						]}
					>
						{#if browser?.loading}
							<BusyIcon size={14} />
						{:else}
							<Icon name="globe" size={14} />
						{/if}
					</span>
				{/snippet}
			</TextInput>
		</div>
		<Tooltip content="Pick an element" placement="top" class="shrink-0 @max-sm/toolbar:hidden">
			<IconButton
				ariaLabel="Pick an element"
				variant={picking ? 'primary-soft' : 'ghost'}
				size="md"
				ariaPressed={picking}
				disabled={!hasPage || failure !== null}
				onclick={onPickToggle}
			>
				<Icon name="pick-element" size={14} />
			</IconButton>
		</Tooltip>
		{#if site && darkPage !== null}
			<Tooltip
				content="Dark pages on {new URL(site).host}"
				placement="top"
				class="shrink-0 @max-sm/toolbar:hidden"
			>
				<IconButton
					ariaLabel="Dark pages"
					variant="ghost"
					size="md"
					ariaPressed={darkPage}
					onclick={() => toggleDarkPageCommand(site)}
				>
					<Icon name={darkPage ? 'contrast' : 'sun'} size={14} />
				</IconButton>
			</Tooltip>
		{/if}
		{#if site && hidesPersonalData !== null}
			<Tooltip
				content="Hide personal data from agents on {new URL(site).host}"
				placement="top"
				class="shrink-0 @max-sm/toolbar:hidden"
			>
				<IconButton
					ariaLabel="Hide personal data from agents"
					variant="ghost"
					size="md"
					ariaPressed={hidesPersonalData}
					onclick={() => togglePersonalDataCommand(site)}
				>
					<Icon name={hidesPersonalData ? 'eye-off' : 'eye'} size={14} />
				</IconButton>
			</Tooltip>
		{/if}
		<Tooltip content="Open in your browser" placement="top" class="shrink-0">
			<IconButton
				ariaLabel="Open in your browser"
				variant="ghost"
				size="md"
				disabled={!hasPage}
				onclick={() => openBrowserPageExternallyCommand(tab)}
			>
				<Icon name="external-link" size={14} />
			</IconButton>
		</Tooltip>
		{#if onclose}
			<Tooltip content="Close {label}" placement="top" class="shrink-0">
				<IconButton ariaLabel="Close {label}" variant="ghost" size="md" onclick={onclose}>
					<Icon name="close" size={14} />
				</IconButton>
			</Tooltip>
		{/if}
	</div>

	<AutofillOffer {tabKey} {column} />

	<div
		{@attach followViewport}
		class={[
			'border-surface-100-border bg-surface-100 relative min-h-0 flex-1 basis-[100vh] overflow-hidden rounded-lg border-[0.5px]',
			!column && 'mx-2 mb-2',
		]}
	>
		{#if browser && !hasPage}
			<div class="flex h-full flex-col items-center justify-center gap-3 px-6 py-8 text-center">
				<Icon name="globe" size={40} class="text-fg-tertiary" />
				<p class="text-fg-secondary text-sm">Open a page</p>
				<p class="text-fg-tertiary text-2xs max-w-64">
					Type a URL above, or ask the agent to open your dev server.
				</p>
			</div>
		{:else if failure}
			<div
				role="status"
				class="flex h-full flex-col items-center justify-center gap-3 px-6 py-8 text-center"
			>
				<Icon name="warning" size={40} class="text-fg-tertiary" />
				<p class="text-fg-secondary text-sm">Could not open {shownUrl}</p>
				<p class="text-fg-tertiary text-2xs max-w-64">{failure}</p>
			</div>
		{:else if snapshot}
			<img src={snapshot} alt="" class="absolute inset-0 size-full object-cover object-left-top" />
		{/if}
	</div>

	{#if switcher && failure === null}
		<nav
			aria-label="Variants"
			class={[
				'flex min-w-0 shrink-0 items-center justify-center gap-1',
				column ? 'mt-2' : 'mx-2 mb-2',
			]}
		>
			<Tooltip content="Previous variant" placement="top" class="shrink-0">
				<IconButton
					ariaLabel="Previous variant"
					variant="ghost"
					size="sm"
					onclick={() => onStepVariant(-1)}
					onkeydown={onVariantKeydown}
				>
					<Icon name="chevron-left" size={14} />
				</IconButton>
			</Tooltip>
			{#each switcher.pages as page, index (page.id)}
				{@const current = index === switcher.current}
				<Button
					bare
					ariaLabel={variantLabel(page)}
					ariaCurrent={current ? 'page' : 'false'}
					class={[
						'flex h-[26px] max-w-48 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs transition-[color]',
						current
							? 'bg-surface-elevated text-fg-agent-message-strong outline-surface-elevated-border outline-[0.5px] -outline-offset-[0.5px]'
							: 'text-fg-secondary hover:bg-surface-50-hover',
					]}
					onclick={() => navigateBrowserCommand(tab, page.url)}
					onkeydown={onVariantKeydown}
				>
					<span class="text-fg-default shrink-0 font-medium">{page.id}</span>
					<span class="truncate">{page.name}</span>
				</Button>
			{/each}
			<Tooltip content="Next variant" placement="top" class="shrink-0">
				<IconButton
					ariaLabel="Next variant"
					variant="ghost"
					size="sm"
					onclick={() => onStepVariant(1)}
					onkeydown={onVariantKeydown}
				>
					<Icon name="chevron-right" size={14} />
				</IconButton>
			</Tooltip>
		</nav>
	{/if}
</section>
