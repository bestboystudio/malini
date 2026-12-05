<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { settingById, type SettingEntry } from '$contract/settings-catalog';
	import { DropdownItem } from '$hyper-ui/components/dropdown';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { Modal } from '$hyper-ui/components/modal';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { Icon, type IconName } from '$hyper-ui/icons';
	import type { PageState } from '$shared/router/hash-router.svelte';
	import {
		ACCOUNT_SETTINGS_HREF,
		AGENT_SETTINGS_HREF,
		AUTOMATION_SETTINGS_HREF,
		BRAIN_SETTINGS_HREF,
		LOOK_SETTINGS_HREF,
		MAC_SETTINGS_HREF,
		PROFILE_HREF,
		TOOLS_HREF,
		settingPlaceHref,
	} from '$shared/router/routes-hrefs';
	import { page } from '$shared/router/state';
	import { loadRuntimeInfoCommand } from '$lib/app/application/commands/load-runtime-info.command';
	import { openSettingCommand } from '$lib/app/application/commands/open-setting.command';
	import { runtimeInfoQuery } from '$lib/app/application/queries/runtime-info.query.svelte';
	import { searchSettings } from '$lib/app/domain/settings-search';
	import AccountsSection from './AccountsSection.svelte';
	import AgentsSection from './AgentsSection.svelte';
	import LookAndSoundSection from './LookAndSoundSection.svelte';
	import ThisMacSection from './ThisMacSection.svelte';

	type Place = Readonly<{ href: string; label: string; icon: IconName }>;
	type Section = Place & Readonly<{ content: Component }>;

	const ACCOUNTS: Section = {
		href: ACCOUNT_SETTINGS_HREF,
		label: 'Accounts',
		icon: 'users',
		content: AccountsSection,
	};
	const LOOK: Section = {
		href: LOOK_SETTINGS_HREF,
		label: 'Look & sound',
		icon: 'contrast',
		content: LookAndSoundSection,
	};
	const SECTIONS: readonly Section[] = [
		ACCOUNTS,
		{ href: AGENT_SETTINGS_HREF, label: 'Agents', icon: 'brain', content: AgentsSection },
		LOOK,
		{ href: MAC_SETTINGS_HREF, label: 'This Mac', icon: 'bolt', content: ThisMacSection },
	];
	const ELSEWHERE: readonly Place[] = [
		{ href: TOOLS_HREF, label: 'Tools', icon: 'puzzle' },
		{ href: AUTOMATION_SETTINGS_HREF, label: 'Automations', icon: 'checklist' },
		{ href: BRAIN_SETTINGS_HREF, label: 'Brain', icon: 'note' },
		{ href: PROFILE_HREF, label: 'Profile', icon: 'globe' },
	];
	const PLACES: readonly Place[] = [...SECTIONS, ...ELSEWHERE];
	const SPOTLIGHT = ['ring-2', 'ring-brand-foreground', 'ring-offset-2', 'ring-offset-surface-50'];
	const SPOTLIGHT_MS = 1_800;
	const SPOTLIGHT_TRIES = 12;

	const uid = $props.id();
	const resultsId = `${uid}-results`;
	let query = $state('');
	let picked = $state(0);
	let pane: HTMLElement | null = $state(null);
	let closedEntry: PageState | null = $state.raw(null);
	const href = $derived(page.state === closedEntry ? undefined : page.state.settings);
	const current = $derived(SECTIONS.find((section) => section.href === href) ?? ACCOUNTS);
	const previewing = $derived(current === LOOK);
	const runtime = $derived(runtimeInfoQuery.data);
	const searching = $derived(query.trim() !== '');
	const results = $derived(searching ? searchSettings(query) : []);
	const selected = $derived(results[Math.min(picked, Math.max(results.length - 1, 0))]);

	onMount(loadRuntimeInfoCommand);

	$effect(() => {
		void query;
		picked = 0;
	});

	$effect(() => {
		const spotlit = href === undefined ? undefined : page.state.setting;
		const entry = spotlit === undefined ? undefined : settingById(spotlit);
		if (!pane || !entry) return;
		void spotlight(pane, entry.title);
	});

	function close(): void {
		closedEntry = page.state;
		history.back();
	}

	function placeOf(entry: SettingEntry): Place | undefined {
		const placeHref = settingPlaceHref(entry.place);
		return PLACES.find((place) => placeHref.startsWith(place.href));
	}

	function optionId(index: number): string {
		return `${uid}-option-${index}`;
	}

	function pick(entry: SettingEntry | undefined): void {
		if (!entry) return;
		query = '';
		openSettingCommand(entry);
	}

	function onSearchKeydown(event: KeyboardEvent): void {
		if (event.isComposing) return;
		const pressed = event.code;
		if (pressed === 'Escape' && searching) {
			event.preventDefault();
			event.stopPropagation();
			query = '';
			return;
		}
		if (pressed === 'ArrowDown' || pressed === 'ArrowUp') {
			if (results.length === 0) return;
			event.preventDefault();
			const step = pressed === 'ArrowDown' ? 1 : -1;
			picked = (picked + step + results.length) % results.length;
			return;
		}
		if ((pressed === 'Enter' || pressed === 'NumpadEnter') && searching) {
			event.preventDefault();
			pick(selected);
		}
	}

	function titled(root: HTMLElement, title: string): Element | undefined {
		return [...root.querySelectorAll('h2, h3, section[aria-label]')].find(
			(node) => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === title,
		);
	}

	function cardOf(named: Element): Element {
		if (named.tagName === 'SECTION') return named;
		if (named.parentElement?.tagName === 'HEADER')
			return named.parentElement.parentElement ?? named;
		let node = named;
		while (node.parentElement && node.parentElement.tagName !== 'SECTION')
			node = node.parentElement;
		return node;
	}

	async function spotlight(root: HTMLElement, title: string): Promise<void> {
		for (let attempt = 0; attempt < SPOTLIGHT_TRIES; attempt += 1) {
			await tick();
			const named = titled(root, title);
			if (named) {
				const card = cardOf(named);
				card.scrollIntoView({ block: 'center' });
				card.classList.add(...SPOTLIGHT);
				setTimeout(() => card.classList.remove(...SPOTLIGHT), SPOTLIGHT_MS);
				return;
			}
			await new Promise(requestAnimationFrame);
		}
	}
</script>

<Modal
	open={href !== undefined}
	ariaLabel="Settings"
	backdrop={previewing ? 'clear' : 'dim'}
	onclose={close}
	class={[
		'h-[min(720px,calc(100vh_-_4rem))] overflow-hidden rounded-[32px] transition-[width] duration-300 ease-in-out motion-reduce:transition-none',
		previewing ? 'w-[min(744px,calc(100vw_-_4rem))]' : 'w-[min(960px,calc(100vw_-_4rem))]',
	]}
	contentClass="bg-surface-root flex size-full min-h-0 select-none"
>
	{#snippet children(dismiss)}
		<nav class="flex w-[220px] shrink-0 flex-col gap-px px-2.5 pt-4 pb-3" aria-label="Settings">
			<h2 class="text-fg-tertiary px-2 pt-1 pb-2.5 text-xs font-medium">Settings</h2>
			<TextInput
				bind:value={query}
				type="search"
				size="sm"
				role="combobox"
				aria-expanded={results.length > 0}
				aria-controls={resultsId}
				aria-autocomplete="list"
				aria-activedescendant={searching && selected
					? optionId(results.indexOf(selected))
					: undefined}
				ariaLabel="Search settings"
				placeholder="Search settings"
				autocomplete="off"
				class="mb-2"
				onkeydown={onSearchKeydown}
			>
				{#snippet icon()}
					<Icon name="search" size={14} />
				{/snippet}
			</TextInput>
			{#if searching && results.length > 0}
				<div id={resultsId} role="listbox" aria-label="Settings found" class="flex flex-col gap-px">
					{#each results as entry, index (entry.id)}
						<DropdownItem
							id={optionId(index)}
							role="option"
							aria-selected={entry === selected}
							selected={entry === selected}
							focusOnHover={false}
							highlightOnHover={false}
							tabindex={-1}
							class="h-auto gap-2 px-2 py-1.5"
							onmousedown={(event) => event.preventDefault()}
							onpointermove={(event) => {
								if (event.movementX !== 0 || event.movementY !== 0) picked = index;
							}}
							onclick={() => pick(entry)}
						>
							<Icon
								name={placeOf(entry)?.icon ?? 'settings'}
								size={16}
								class="text-fg-secondary shrink-0"
							/>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="text-fg-default truncate text-sm">{entry.title}</span>
								<span class="text-fg-tertiary text-3xs truncate">
									{placeOf(entry)?.label ?? ''}
								</span>
							</span>
						</DropdownItem>
					{/each}
				</div>
			{:else if searching}
				<p class="text-fg-tertiary px-2 py-1.5 text-xs" role="status">
					Nothing called “{query.trim()}”
				</p>
			{:else}
				{#each SECTIONS as section (section.href)}
					{@const selectedSection = section === current}
					<a
						href={section.href}
						aria-current={selectedSection ? 'page' : undefined}
						class={[
							'sidebar-row gap-2 px-2',
							selectedSection ? 'sidebar-row-active' : 'text-fg-secondary',
						]}
					>
						<Icon name={section.icon} size={16} />
						{section.label}
					</a>
				{/each}
				<h3 class="text-fg-quaternary text-3xs px-2 pt-3.5 pb-1 font-medium">On their own pages</h3>
				{#each ELSEWHERE as place (place.href)}
					<a href={place.href} class="sidebar-row text-fg-secondary gap-2 px-2">
						<Icon name={place.icon} size={16} />
						{place.label}
						<Icon name="chevron-right" size={12} class="text-fg-quaternary ml-auto" />
					</a>
				{/each}
			{/if}
			{#if runtime}
				<p class="text-fg-tertiary text-3xs mt-auto px-2 font-mono">Malini {runtime.app}</p>
			{/if}
		</nav>

		<div
			bind:this={pane}
			class="bg-surface-50 border-surface-50-border relative my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border-[0.5px]"
		>
			<div class="absolute top-5 right-4.5 z-10">
				<Tooltip content="Close" placement="bottom">
					<IconButton
						variant="ghost"
						size="sm"
						ariaLabel="Close settings"
						ariaKeyshortcuts="Escape"
						onclick={dismiss}
					>
						<Icon name="close" size={16} />
					</IconButton>
				</Tooltip>
			</div>
			<current.content />
		</div>
	{/snippet}
</Modal>
