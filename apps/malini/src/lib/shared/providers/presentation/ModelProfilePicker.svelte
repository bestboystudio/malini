<script lang="ts">
	import { focusFromUser } from '$shared/shell/unclaimed-focus';
	import { onMount, tick } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { Dropdown, DropdownItem } from '$hyper-ui/components/dropdown';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { Icon } from '$hyper-ui/icons';
	import { createRovingFocus } from '$hyper-ui/overlay';
	import {
		earlierVersions,
		effortsForModel,
		filterPickerRows,
		filterPresets,
		pickerGroups,
		pickerRows,
		releaseMonth,
		rowRunner,
		rowRuns,
		runs,
		selectionLabel,
		selectionModels,
		usesCredits,
		type PickerRow,
		type PickerRunner,
	} from '$shared/providers/domain/model-catalog';
	import type { ClaudeCodeFailedUpdate } from '$contract/agent';
	import { goto } from '$shared/router/navigation';
	import { ACCOUNT_SETTINGS_HREF } from '$shared/router/routes-hrefs';
	import { usesSubscription } from '$shared/providers/domain/claude-code-status';
	import {
		CLAUDE_PROVIDER_ID,
		isModelAccessReady,
		modelAccess,
	} from '$shared/providers/domain/provider';
	import {
		modelSelectionValue,
		sameModelPreset,
		type ModelPreset,
		type ModelSelection,
	} from '$shared/providers/domain/model-preferences';
	import {
		reasoningEffortLabel,
		type AgentReasoningEffort,
	} from '$shared/providers/domain/run-profile';
	import { loadModelProvidersCommand } from '$shared/providers/application/commands/load-model-providers.command';
	import { loadProviderCapabilitiesCommand } from '$shared/providers/application/commands/load-provider-capabilities.command';
	import { refreshModelProvidersCommand } from '$shared/providers/application/commands/refresh-model-providers.command';
	import { toggleModelPresetCommand } from '$shared/providers/application/commands/toggle-model-preset.command';
	import { providerGroupsQuery } from '$shared/providers/application/queries/provider-groups.query.svelte';
	import { claudeCodeStatusQuery } from '$shared/providers/application/queries/claude-code-status.query.svelte';
	import { claudeCodeUpdateQuery } from '$shared/providers/application/queries/claude-code-update.query.svelte';
	import { modelPresetsQuery } from '$shared/providers/application/queries/model-presets.query.svelte';
	import ProviderIcon from './ProviderIcon.svelte';

	interface Props {
		selection: ModelSelection;
		effort: AgentReasoningEffort;
		disabled?: boolean;
		onchange: (selection: ModelSelection, effort?: AgentReasoningEffort) => void;
	}

	interface Flyout {
		readonly row: PickerRow;
		readonly anchor: HTMLElement;
	}

	const FLYOUT_OPEN_MS = 80;
	const FLYOUT_SWITCH_MS = 200;

	let { selection, effort, disabled = false, onchange }: Props = $props();
	let open = $state(false);
	let query = $state('');
	let filterInput = $state<HTMLInputElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	let flyout = $state<Flyout | null>(null);
	let flyoutContent = $state<HTMLElement | null>(null);
	let hoverTimer: ReturnType<typeof setTimeout> | undefined;

	const groups = $derived(providerGroupsQuery.data);
	const claudeStatus = $derived(claudeCodeStatusQuery.data);
	const failedUpdate = $derived(
		claudeStatus.kind === 'ready' ? claudeCodeUpdateQuery.data.failed : null,
	);
	const allRows = $derived(pickerRows(groups, selection));
	const rows = $derived(filterPickerRows(allRows, query));
	const creditRows = $derived(rows.filter((row) => usesCredits(rowRunner(row, selection, ready))));
	const planRows = $derived(rows.filter((row) => !creditRows.includes(row)));
	const versions = $derived(earlierVersions(groups, allRows, query));
	const selectedLabel = $derived(selectionLabel(groups, selection));
	const currentPreset: ModelPreset = $derived({
		selection,
		effort:
			effortsForModel(selectionModels(groups, selection), selection.model).length > 0
				? effort
				: null,
	});
	const presets = $derived(
		filterPresets(pickerGroups(groups, selection), modelPresetsQuery.data, query),
	);
	const currentSaved = $derived(
		modelPresetsQuery.data.some((preset) => sameModelPreset(preset, currentPreset)),
	);
	const flyoutFocus = createRovingFocus({ container: () => flyoutContent });

	function ready(runner: PickerRunner): boolean {
		const access = modelAccess(
			{ provider: runner.group.id, model: runner.model.id },
			groups,
			claudeStatus,
		);
		return isModelAccessReady(access);
	}

	function runnerNote(runner: PickerRunner): string {
		if (runner.group.kind === 'chatgpt') {
			return runner.group.ready ? 'Your ChatGPT plan' : 'Needs a sign-in';
		}
		if (runner.group.id !== CLAUDE_PROVIDER_ID) {
			if (!runner.group.ready) return 'Needs a key';
			if (runner.group.plan !== 'go') return 'Key saved';
			return usesCredits(runner) ? 'Console credits' : 'Your Go plan';
		}
		switch (claudeStatus.kind) {
			case 'ready':
				return usesSubscription(claudeStatus) ? 'Your Claude plan' : 'Signed in';
			case 'signed-out':
				return 'Needs a sign-in';
			case 'missing':
				return 'Needs Claude Code';
			case 'checking':
				return 'Checking';
			case 'unknown':
				return "Couldn't check";
		}
	}

	function presetName(preset: ModelPreset): string {
		const label = selectionLabel(groups, preset.selection);
		return preset.effort ? `${label} · ${reasoningEffortLabel(preset.effort)}` : label;
	}

	function select(runner: PickerRunner): void {
		flyout?.anchor.focus({ preventScroll: true });
		closeFlyout();
		open = false;
		if (!runs(runner, selection)) onchange({ provider: runner.group.id, model: runner.model.id });
	}

	function applyPreset(preset: ModelPreset): void {
		open = false;
		onchange({ ...preset.selection }, preset.effort ?? undefined);
	}

	function closeFlyout(): void {
		clearTimeout(hoverTimer);
		flyout = null;
	}

	function hover(row: PickerRow, anchor: HTMLElement): void {
		clearTimeout(hoverTimer);
		const next = row.runners.length > 1 ? { row, anchor } : null;
		if (next?.row.family === flyout?.row.family) return;
		hoverTimer = setTimeout(() => (flyout = next), flyout ? FLYOUT_SWITCH_MS : FLYOUT_OPEN_MS);
	}

	async function openFlyout(row: PickerRow, anchor: HTMLElement): Promise<void> {
		clearTimeout(hoverTimer);
		flyout = { row, anchor };
		await tick();
		focusFromUser(flyoutContent?.querySelector<HTMLElement>('[aria-selected="true"]'));
	}

	function onRowKeydown(event: KeyboardEvent, row: PickerRow): void {
		if (event.key !== 'ArrowRight' || row.runners.length < 2) return;
		event.preventDefault();
		if (event.currentTarget instanceof HTMLElement) void openFlyout(row, event.currentTarget);
	}

	function onFlyoutKeydown(event: KeyboardEvent): void {
		if (event.key === 'ArrowLeft' || event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			const anchor = flyout?.anchor;
			closeFlyout();
			anchor?.focus({ preventScroll: true });
			return;
		}
		if (flyoutFocus.handleArrowKeys(event)) event.stopPropagation();
	}

	function onListFocus(event: FocusEvent): void {
		if (!(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
		event.target.scrollIntoView({ block: 'nearest' });
		if (flyout && event.target !== flyout.anchor) closeFlyout();
	}

	async function revealSelection(): Promise<void> {
		await tick();
		list
			?.querySelector('[data-testid="chat-model-option"][aria-selected="true"]')
			?.scrollIntoView({ block: 'nearest' });
	}

	function failedUpdateLabel(update: ClaudeCodeFailedUpdate): string {
		return update.version ? `Claude Code ${update.version} is out` : 'A Claude Code update is out';
	}

	function onOpenChange(nextOpen: boolean): void {
		open = nextOpen;
		query = '';
		closeFlyout();
		if (nextOpen) {
			loadProviderCapabilitiesCommand('stale');
			refreshModelProvidersCommand();
			queueMicrotask(() => focusFromUser(filterInput));
			void revealSelection();
		}
	}

	function onFilterKeydown(event: KeyboardEvent): void {
		if (event.key === 'Home' || event.key === 'End') event.stopPropagation();
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		const first = planRows[0] ?? creditRows[0];
		const version = versions[0];
		if (first) select(rowRunner(first, selection, ready));
		else if (version) select(version);
	}

	onMount(() => {
		loadProviderCapabilitiesCommand();
		loadModelProvidersCommand();
		return () => clearTimeout(hoverTimer);
	});
</script>

<div class="flex min-w-0">
	<Dropdown
		bind:open
		side="top"
		align="start"
		{onOpenChange}
		well
		panelClass="w-80"
		contentClass="flex max-h-[min(30rem,60vh)] flex-col gap-1.5 overflow-hidden p-1.5"
		testId="chat-model-picker"
		owner="chat-composer"
	>
		{#snippet trigger()}
			<Button
				variant="ghost"
				size="auto"
				radius="none"
				active={open}
				ariaLabel={`Model: ${selectedLabel}`}
				ariaHasPopup="listbox"
				ariaExpanded={open}
				{disabled}
				class="text-fg-secondary hover:bg-surface-50 h-6 max-w-[min(10rem,100%)] min-w-0 gap-1.5 overflow-hidden rounded-[10px] pr-1.5 pl-2 text-xs font-normal"
				data-testid="chat-composer-model"
			>
				<ProviderIcon
					providerId={selection.provider}
					class="text-fg-secondary shrink-0"
					size={13}
				/>
				<span class="truncate">{selectedLabel}</span>
				<Icon
					name="chevron-down"
					class={['shrink-0 transition-transform duration-150', !open && 'rotate-180']}
					size={12}
				/>
			</Button>
		{/snippet}

		{#snippet content()}
			<div
				class="border-surface-50-border bg-surface-50 divide-surface-50-border flex min-h-0 flex-col divide-y-[0.5px] overflow-hidden rounded-xl border-[0.5px]"
			>
				<label class="text-fg-tertiary flex shrink-0 items-center gap-2 px-3.5">
					<Icon name="search" class="shrink-0" size={13} />
					<TextInput
						bare
						autocomplete="off"
						placeholder="Find models"
						ariaLabel="Find models"
						class="h-9 min-w-0 flex-1 text-[13px]"
						bind:value={query}
						bind:element={filterInput}
						onkeydown={onFilterKeydown}
					/>
				</label>
				<div
					bind:this={list}
					class="min-h-0 overflow-x-hidden overflow-y-auto p-1"
					role="listbox"
					aria-label="Models"
					tabindex="-1"
					onscroll={() => (flyout = null)}
					onfocusin={onListFocus}
				>
					<div role="group" aria-label="Models">
						{#each planRows as row (row.family)}
							{@render modelRow(row)}
						{/each}
					</div>
					{#if creditRows.length > 0}
						<div role="group" aria-label="On Console credits">
							{@render sectionHeading('On Console credits', planRows.length > 0)}
							{#each creditRows as row (row.family)}
								{@render modelRow(row)}
							{/each}
						</div>
					{/if}
					{#if versions.length > 0}
						<div role="group" aria-label="Earlier versions">
							{@render sectionHeading('Earlier versions', rows.length > 0)}
							{#each versions as version (version.group.id + version.model.id)}
								<DropdownItem
									role="option"
									aria-selected={false}
									class="gap-2.5 py-1.5"
									data-testid="chat-model-version"
									data-provider={version.group.id}
									data-model={version.model.id}
									onmouseenter={closeFlyout}
									onSelect={() => select(version)}
								>
									<span class="min-w-0 flex-1 truncate text-[13px] leading-5">
										{version.model.label}
									</span>
									{#if usesCredits(version)}
										<span class="text-fg-tertiary shrink-0 text-xs">Credits</span>
									{/if}
									<span class="text-fg-tertiary shrink-0 text-xs tabular-nums">
										{releaseMonth(version.model.released ?? '')}
									</span>
									<ProviderIcon
										providerId={version.group.id}
										ariaLabel={version.group.name}
										class="text-fg-secondary shrink-0"
										size={13}
									/>
									<span class="w-3.5 shrink-0"></span>
								</DropdownItem>
							{/each}
						</div>
					{:else if rows.length === 0}
						<p class="text-fg-tertiary px-2.5 py-1.5 text-xs leading-5">No models match</p>
					{/if}
				</div>
			</div>
			{#if presets.length > 0 || !currentSaved}
				<section class="flex shrink-0 flex-col gap-1">
					<h3 class="text-fg-default flex h-8 items-center pl-3 text-xs font-medium">Presets</h3>
					<div
						class="border-surface-50-border bg-surface-50 rounded-xl border-[0.5px] p-1"
						role="listbox"
						aria-label="Presets"
						tabindex="-1"
					>
						{#each presets as preset (modelSelectionValue(preset.selection) + preset.effort)}
							{@const current = sameModelPreset(preset, currentPreset)}
							<div class="group/preset relative">
								<DropdownItem
									role="option"
									aria-selected={current}
									aria-label={presetName(preset)}
									checked={current}
									class="group-hover/preset:bg-surface-elevated-hover group-hover/preset:text-fg-default gap-2.5"
									data-testid="chat-model-preset"
									onmouseenter={closeFlyout}
									onSelect={() => applyPreset(preset)}
								>
									<span class="flex min-w-0 flex-1 items-baseline gap-1.5">
										<span class="truncate leading-5">
											{selectionLabel(groups, preset.selection)}
										</span>
										{#if preset.effort}
											<span class="text-fg-tertiary shrink-0 text-xs">
												{reasoningEffortLabel(preset.effort)}
											</span>
										{/if}
									</span>
									<ProviderIcon
										providerId={preset.selection.provider}
										class="text-fg-secondary shrink-0"
										size={13}
									/>
									<span class="flex w-3.5 shrink-0 justify-center">
										{#if current}
											<Icon
												name="check"
												class="text-fg-default group-hover/preset:opacity-0 group-has-focus-visible/preset:opacity-0"
												size={14}
											/>
										{/if}
									</span>
								</DropdownItem>
								<IconButton
									variant="ghost"
									size="auto"
									radius="none"
									class="absolute top-1 right-[5px] size-6 rounded-md opacity-0 group-hover/preset:opacity-100 group-has-focus-visible/preset:opacity-100"
									ariaLabel={`Remove ${presetName(preset)}`}
									data-testid="chat-model-preset-remove"
									onclick={() => toggleModelPresetCommand(preset)}
								>
									<Icon name="close" size={12} />
								</IconButton>
							</div>
						{/each}
						{#if !currentSaved}
							<DropdownItem
								closeOnSelect={false}
								class="gap-2"
								aria-label={`Save ${presetName(currentPreset)} as a preset`}
								data-testid="chat-model-preset-save"
								onmouseenter={closeFlyout}
								onSelect={() => toggleModelPresetCommand(currentPreset)}
							>
								<Icon name="plus" class="-ml-px shrink-0" size={14} />
								<span class="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
									<span>Save</span>
									<span class="truncate">{presetName(currentPreset)}</span>
									<span>as a preset</span>
								</span>
							</DropdownItem>
						{/if}
					</div>
				</section>
			{/if}
			{#if failedUpdate}
				<div class="border-surface-50-border bg-surface-50 shrink-0 rounded-xl border-[0.5px] p-1">
					<DropdownItem
						class="gap-2.5 py-2"
						data-testid="chat-model-claude-update"
						onmouseenter={closeFlyout}
						onSelect={() => void goto(ACCOUNT_SETTINGS_HREF)}
					>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="truncate text-[13px] leading-5">{failedUpdateLabel(failedUpdate)}</span>
							<span class="text-fg-tertiary text-2xs truncate leading-4">
								Malini could not update it
							</span>
						</span>
						<ProviderIcon
							providerId={CLAUDE_PROVIDER_ID}
							class="text-fg-secondary shrink-0"
							size={13}
						/>
						<span class="flex w-3.5 shrink-0 justify-center">
							<Icon name="arrow-right" class="text-fg-tertiary" size={14} />
						</span>
					</DropdownItem>
				</div>
			{/if}
			<Dropdown
				nested
				interactiveTrigger={false}
				open={flyout !== null}
				positionAnchor={flyout?.anchor ?? null}
				side="right"
				align="start"
				sideOffset={16}
				alignOffset={-6}
				keyboardNavigation={false}
				closeOnEscape={false}
				onOpenChange={(next) => {
					if (!next) closeFlyout();
				}}
				well
				panelClass="w-56"
				contentClass="p-1.5"
				testId="chat-model-runners"
				owner="chat-composer"
				role={null}
			>
				{#snippet trigger()}{/snippet}
				{#snippet content()}
					{#if flyout}
						{@const current = rowRunner(flyout.row, selection, ready)}
						<div
							bind:this={flyoutContent}
							class="flex flex-col gap-1"
							role="listbox"
							tabindex="-1"
							aria-label={`${flyout.row.label} runs on`}
							onmouseenter={() => clearTimeout(hoverTimer)}
							onkeydown={onFlyoutKeydown}
						>
							<p class="text-fg-default flex h-8 items-center truncate pl-3 text-xs font-medium">
								{flyout.row.label} runs on
							</p>
							<div class="border-surface-50-border bg-surface-50 rounded-xl border-[0.5px] p-1">
								{#each flyout.row.runners as runner (runner.group.id)}
									{@const chosen = runner === current}
									<DropdownItem
										role="option"
										aria-selected={chosen}
										checked={chosen}
										class="gap-2.5 py-1.5"
										data-testid="chat-model-runner"
										data-provider={runner.group.id}
										onSelect={() => select(runner)}
									>
										<ProviderIcon
											providerId={runner.group.id}
											class={['shrink-0', ready(runner) ? 'text-fg-secondary' : 'text-fg-tertiary']}
											size={14}
										/>
										<span class="flex min-w-0 flex-1 flex-col">
											<span class="truncate text-[13px] leading-5">{runner.group.name}</span>
											<span class="text-fg-tertiary text-2xs truncate leading-4">
												{runnerNote(runner)}
											</span>
										</span>
										{#if chosen}
											<Icon name="check" class="text-fg-default shrink-0" size={14} />
										{/if}
									</DropdownItem>
								{/each}
							</div>
						</div>
					{/if}
				{/snippet}
			</Dropdown>
		{/snippet}
	</Dropdown>
</div>

{#snippet sectionHeading(label: string, below: boolean)}
	<p class={['text-2xs text-fg-tertiary px-2.5 pb-0.5 font-medium', below ? 'pt-2.5' : 'pt-1']}>
		{label}
	</p>
{/snippet}

{#snippet modelRow(row: PickerRow)}
	{@const runner = rowRunner(row, selection, ready)}
	{@const selected = rowRuns(row, selection)}
	{@const multiple = row.runners.length > 1}
	<DropdownItem
		role="option"
		aria-selected={selected}
		aria-haspopup={multiple ? 'listbox' : undefined}
		aria-expanded={multiple ? flyout?.row.family === row.family : undefined}
		checked={selected}
		class="gap-2.5 py-2"
		data-testid="chat-model-option"
		data-provider={runner.group.id}
		data-model={runner.model.id}
		onmouseenter={(event) => hover(row, event.currentTarget)}
		onkeydown={(event) => onRowKeydown(event, row)}
		onSelect={() => select(runner)}
	>
		<span class="flex min-w-0 flex-1 flex-col">
			<span class="truncate text-[13px] leading-5">{row.label}</span>
			{#if row.description}
				<span class="text-fg-tertiary text-2xs truncate leading-4">
					{row.description}
				</span>
			{/if}
		</span>
		<ProviderIcon
			providerId={runner.group.id}
			ariaLabel={runner.group.name}
			class="text-fg-secondary shrink-0"
			size={13}
		/>
		<span class="flex w-3.5 shrink-0 justify-center">
			{#if selected}
				<Icon name="check" class="text-fg-default" size={14} />
			{:else if multiple}
				<Icon name="chevron-right" class="text-fg-tertiary" size={12} />
			{/if}
		</span>
	</DropdownItem>
{/snippet}
