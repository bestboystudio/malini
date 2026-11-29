<script lang="ts">
	import { claimFocus } from '$shared/shell/unclaimed-focus';
	import type { ExtensionPanelContext, ExtensionPanelRegistration } from '@malini/extension-api';
	import { tick, untrack, type Snippet } from 'svelte';
	import { dismissOnOutside } from '$shared/shell/dismiss-on-outside';
	import { dockInspector } from '$shared/shell/inspector-dock.svelte';
	import { workstreamTabs } from '$shared/shell/workstream-tabs.store.svelte';

	import { BrowserTab, roveTabFocus } from '$hyper-ui/components/browser-tab';
	import { Button } from '$hyper-ui/components/button';
	import { DropdownItem } from '$hyper-ui/components/dropdown';
	import { DropdownLayer } from '$hyper-ui/components/dropdown-layer';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { BusyIcon, Icon } from '$hyper-ui/icons';

	import ExtensionGutter from './ExtensionGutter.svelte';
	import ExtensionPanelHost from './ExtensionPanelHost.svelte';
	import ExtensionPanelIcon from './ExtensionPanelIcon.svelte';
	import InspectorPanelContextMenu, {
		type InspectorPanelMenuTarget,
	} from './InspectorPanelContextMenu.svelte';
	import type { ExtensionPanelHostErrorHandler } from './extension-panel-host';
	import type { InspectorPanelAction } from './inspector-panel-action';
	import {
		GUTTER_CHANGES_PANEL_ID,
		gutterRows,
		type GutterChangeTotals,
	} from '$shared/extensions/inspector-gutter-row';
	import { showChangedFilesCommand } from '../application/commands/show-changed-files.command';
	import { INSPECTOR_PANEL_DRAG_TYPE } from '$shared/extensions/inspector-panel';
	import { inspectorMinWidth } from '$shared/extensions/inspector-min-width';
	import { inspectorDrawer } from '$shared/extensions/inspector-drawer.store.svelte';
	import { inspectorGutter } from '$shared/extensions/inspector-gutter.store.svelte';
	import {
		INSPECTOR_GUTTER_MAX_WIDTH,
		INSPECTOR_GUTTER_MIN_WIDTH,
		inspectorGutterWidth,
	} from '$shared/extensions/inspector-gutter-width.store.svelte';
	import {
		emptyInspectorPanelKeepAliveState,
		inspectorPanelKeepAliveEntry,
		reconcileInspectorPanelKeepAlive,
		type InspectorPanelKeepAliveState,
	} from '../domain/inspector-panel-keep-alive';
	import { inspectorPanelCommands } from '$shared/extensions/panel-requests.store.svelte';
	import {
		loadInspectorPanelPreferences,
		inspectorPanelHiddenEverywhere,
		saveInspectorPanelHiddenEverywhere,
		saveInspectorPanelPreferences,
	} from '$shared/extensions/inspector-panel-preferences.store';
	import {
		INSPECTOR_PANEL_PREFERENCES_VERSION,
		moveInspectorPanel,
		placeInspectorPanel,
		projectInspectorPanelPresentation,
		reconcileInspectorPanelPreferences,
		selectInspectorPanel,
		setInspectorPanelVisible,
		type InspectorPanelPreferences,
	} from '$shared/extensions/inspector-panel-preferences';
	import type { InspectorPreferenceStorage } from '$shared/extensions/inspector-preference-storage';

	interface Props {
		workstreamId: string;
		changeTotals?: GutterChangeTotals | null;
		agentSessionId?: string | null;
		panels: readonly ExtensionPanelRegistration[];
		context: ExtensionPanelContext;
		ready?: boolean;
		runtimeError?: string | null;
		panelBadges?: Readonly<
			Record<string, Readonly<{ count: number; ariaLabel: string }> | null | undefined>
		>;
		renderIcon?: Snippet<[icon: string, size: number]>;
		panelActions?: readonly InspectorPanelAction[];
		tabActions?: (panelId: string, shownPanelId: string | null) => readonly InspectorPanelAction[];
		belowGutter?: Snippet | undefined;
		board?: Snippet | undefined;
		workstreamPanelIds?: ReadonlySet<string>;
		storage?: InspectorPreferenceStorage | null | undefined;
		onactivechange?: (panelId: string | null) => void;
		requestedPanelId?: string | null;
		onrequestedpanelhandled?: (panelId: string) => void;
		onpanelerror?: ExtensionPanelHostErrorHandler;
		runtimeAutofixing?: boolean;
		onruntimeautofix?: () => void;
	}

	let {
		workstreamId,
		changeTotals = null,
		agentSessionId = null,
		panels,
		context,
		ready = true,
		runtimeError = null,
		panelBadges = {},
		renderIcon,
		panelActions = [],
		tabActions = () => [],
		belowGutter,
		board,
		workstreamPanelIds = new Set(),
		storage,
		onactivechange,
		requestedPanelId = null,
		onrequestedpanelhandled,
		onpanelerror = () => undefined,
		runtimeAutofixing = false,
		onruntimeautofix,
	}: Props = $props();

	let preferences: InspectorPanelPreferences = $state({
		version: INSPECTOR_PANEL_PREFERENCES_VERSION,
		order: [],
		hidden: [],
		activeId: null,
	});
	let loadedWorkstreamId: string | null = $state(null);
	let finalizedWorkstreamId: string | null = $state(null);
	let panelPickerOpen = $state(false);
	let panelPickerAnchor: HTMLSpanElement | null = $state(null);
	let settingsOpen = $state(false);
	let settingsAnchor: HTMLSpanElement | null = $state(null);
	let panelMenu: InspectorPanelMenuTarget | null = $state.raw(null);
	let panelFailures: Readonly<Record<string, string>> = $state.raw({});
	let handledRequestedPanelId: string | null = $state(null);
	let changesWantedIn: string | null = $state(null);
	let openedPanelKey: string | null = null;
	let keepAlive: InspectorPanelKeepAliveState<ExtensionPanelRegistration, ExtensionPanelContext> =
		$state.raw(emptyInspectorPanelKeepAliveState());
	type PreferenceMutation = (current: InspectorPanelPreferences) => InspectorPanelPreferences;
	let pendingMutationWorkstreamId: string | null = null;
	let pendingPreferenceMutations: PreferenceMutation[] = [];

	const panelPresentation = $derived(projectInspectorPanelPresentation(panels, preferences));
	const presentedPreferences = $derived(panelPresentation.preferences);
	const visiblePanels = $derived(panelPresentation.visiblePanels);
	const orderedPanels = $derived(panelPresentation.orderedPanels);
	const arrangeable = $derived(orderedPanels.length > 1);
	const activePanel = $derived(panelPresentation.activePanel);
	const sharedPanelIds = $derived(
		new Set(panels.map(({ id }) => id).filter((id) => !workstreamPanelIds.has(id))),
	);
	const inspectorInteractive = $derived(loadedWorkstreamId === workstreamId);
	const inspectorRuntimeReady = $derived(ready && inspectorInteractive);
	const presentedEntry = $derived(inspectorPanelKeepAliveEntry(keepAlive, workstreamId));
	const presentedPanelId = $derived(activePanel?.id ?? null);
	const presentsMountedPanel = $derived(
		presentedEntry?.panels.some(
			(panel) => panel.id === presentedPanelId && presentable(panel, inspectorRuntimeReady),
		) ?? false,
	);
	const activePanelMountsBeforeReady = $derived(
		activePanel !== null &&
			rendersContextWorkstream(activePanel) &&
			context.workstream?.id === workstreamId,
	);
	const inspectorTabKeys = $derived(visiblePanels.map(({ id }) => id));
	const inspectorTabStopKey = $derived(
		inspectorTabKeys.find((key) => key === presentedPreferences.activeId) ?? inspectorTabKeys[0],
	);
	const inspectorTabsId = $props.id();
	const controlledPanelId = $derived(presentsMountedPanel ? presentedPanelId : null);
	const drawerOpen = $derived(inspectorDrawer.isOpen(workstreamId, storage));
	const floating = $derived(drawerOpen && inspectorDrawer.overlay);
	const gutterWidth = $derived(`${inspectorGutterWidth.current}px`);
	let columnDrag: { pointerId: number; startX: number; startWidth: number } | null = null;
	const compactRows = $derived(
		gutterRows({
			panels: orderedPanels,
			hiddenPanelIds: presentedPreferences.hidden,
			changeTotals,
			actions: panelActions.flatMap(({ id, label, icon, count }) =>
				count === 0 ? [] : [{ id, label, icon, count: count ?? null }],
			),
		}),
	);
	const minWidth = $derived(inspectorMinWidth(orderedPanels, presentedPreferences.hidden));

	const gutterSource = {
		workstreamId: () => workstreamId,
		minWidth: () => minWidth,
	};

	$effect(() => inspectorGutter.connect(gutterSource));

	const activeDocumentId = $derived(workstreamTabs.for(workstreamId).activeDocumentId);

	$effect(() => {
		if (activeDocumentId === null) return;
		if (untrack(() => floating)) closeDrawer();
	});

	$effect(() => {
		if (!inspectorInteractive) {
			panelPickerOpen = false;
			settingsOpen = false;
			panelMenu = null;
		}
	});

	$effect(() => {
		const panel = activePanel;
		const panelContext = context;
		if (!inspectorRuntimeReady || !drawerOpen || !panel) {
			openedPanelKey = null;
			return;
		}
		const key = `${workstreamId}:${panel.id}`;
		if (openedPanelKey === key) return;
		openedPanelKey = key;
		notifyPanelOpened(panel, panelContext, key);
	});

	$effect(() => {
		if (finalizedWorkstreamId !== workstreamId || !inspectorRuntimeReady) return;
		if (visiblePanels.length > 0) inspectorDrawer.unfold(workstreamId, storage);
		else if (drawerOpen) foldDrawer();
	});

	$effect(() => {
		const next = reconcileInspectorPanelKeepAlive(keepAlive, {
			workstreamId,
			panels,
			hiddenPanelIds: presentedPreferences.hidden,
			activePanelId: activePanel?.id ?? null,
			ready: inspectorRuntimeReady,
			allowActivePanelMount: drawerOpen,
			mountBeforeReady: activePanelMountsBeforeReady,
			context,
		});
		if (next !== keepAlive) keepAlive = next;
		const retainedPanelKeys = new Set(
			next.entries.flatMap((entry) =>
				entry.panels.map(({ id }) => panelFailureKey(entry.workstreamId, id)),
			),
		);
		const retainedFailures = Object.fromEntries(
			Object.entries(panelFailures).filter(([key]) => retainedPanelKeys.has(key)),
		);
		if (Object.keys(retainedFailures).length !== Object.keys(panelFailures).length) {
			panelFailures = retainedFailures;
		}
	});

	$effect(() => {
		const requested = requestedPanelId;
		if (!requested) {
			handledRequestedPanelId = null;
			return;
		}
		if (
			!inspectorInteractive ||
			handledRequestedPanelId === requested ||
			!panels.some(({ id }) => id === requested)
		) {
			return;
		}
		handledRequestedPanelId = requested;
		openPanel(requested);
		onrequestedpanelhandled?.(requested);
	});

	$effect(() => {
		if (changesWantedIn === null || !inspectorRuntimeReady) return;
		const wanted = changesWantedIn;
		changesWantedIn = null;
		if (wanted === workstreamId) showChangedFilesCommand(wanted);
	});

	$effect(() => {
		const held = inspectorDrawer.heldOpenBy(workstreamId);
		if (held && inspectorRuntimeReady && !panels.some(({ id }) => id === held)) {
			inspectorDrawer.closeAfterPanel(workstreamId, held);
		}
	});

	$effect(() => {
		const requests = inspectorPanelCommands.requestsFor(workstreamId);
		if (!inspectorInteractive) return;
		for (const request of requests) {
			if (!panels.some((panel) => panel.id === request.panelId)) continue;
			if (request.reveal) revealPanel(request.panelId);
			else openPanel(request.panelId);
			inspectorPanelCommands.consume(workstreamId, request.revision);
		}
	});

	$effect(() => {
		if (workstreamId !== loadedWorkstreamId) {
			if (panels.length === 0) return;
			loadedWorkstreamId = workstreamId;
			finalizedWorkstreamId = null;
			pendingMutationWorkstreamId = workstreamId;
			pendingPreferenceMutations = [];
			const loaded = loadInspectorPanelPreferences(workstreamId, panels, storage);
			replacePreferences(loaded, true);
		}

		if (loadedWorkstreamId !== workstreamId) return;

		if (!ready) {
			if (finalizedWorkstreamId !== workstreamId) {
				const provisional = replayPendingMutations(
					workstreamId,
					loadInspectorPanelPreferences(workstreamId, panels, storage),
				);
				if (JSON.stringify(provisional) !== JSON.stringify(preferences)) {
					replacePreferences(provisional);
				}
			}
			return;
		}

		if (finalizedWorkstreamId !== workstreamId) {
			const chosenWhileLoading =
				pendingMutationWorkstreamId === workstreamId && pendingPreferenceMutations.length > 0;
			const finalized = replayPendingMutations(
				workstreamId,
				loadInspectorPanelPreferences(workstreamId, panels, storage),
			);
			replacePreferences(finalized);
			if (chosenWhileLoading) saveInspectorPanelPreferences(workstreamId, finalized, storage);
			finalizedWorkstreamId = workstreamId;
			pendingMutationWorkstreamId = null;
			pendingPreferenceMutations = [];
			return;
		}

		const reconciled = reconcileInspectorPanelPreferences(panels, preferences);
		if (JSON.stringify(reconciled) !== JSON.stringify(preferences)) {
			replacePreferences(reconciled);
		}
	});

	function replayPendingMutations(
		workstream: string,
		base: InspectorPanelPreferences,
	): InspectorPanelPreferences {
		if (pendingMutationWorkstreamId !== workstream) return base;
		return pendingPreferenceMutations.reduce((current, mutation) => mutation(current), base);
	}

	function replacePreferences(next: InspectorPanelPreferences, notifyAlways = false): void {
		const previousActiveId = preferences.activeId;
		if (JSON.stringify(next) !== JSON.stringify(preferences)) preferences = next;
		if (notifyAlways || next.activeId !== previousActiveId) onactivechange?.(next.activeId);
	}

	function persist(mutation: PreferenceMutation): InspectorPanelPreferences {
		if (!inspectorInteractive) return preferences;
		const current = reconcileInspectorPanelPreferences(panels, preferences);
		const next = mutation(current);
		const projectionChanged = JSON.stringify(current) !== JSON.stringify(preferences);
		const mutationChanged = JSON.stringify(next) !== JSON.stringify(current);
		if (!projectionChanged && !mutationChanged) return preferences;

		if (mutationChanged && finalizedWorkstreamId !== workstreamId) {
			if (pendingMutationWorkstreamId !== workstreamId) {
				pendingMutationWorkstreamId = workstreamId;
				pendingPreferenceMutations = [];
			}
			pendingPreferenceMutations.push(mutation);
		}

		replacePreferences(next);
		if (finalizedWorkstreamId === workstreamId) {
			saveInspectorPanelPreferences(workstreamId, next, storage);
		}
		return next;
	}

	function selectPanel(panelId: string): void {
		if (!inspectorInteractive) return;
		if (inspectorDrawer.heldOpenBy(workstreamId)) openDrawer();
		persist((current) => selectInspectorPanel(current, panelId));
	}

	function openDrawer(): void {
		inspectorDrawer.open(workstreamId, storage);
	}

	function closeDrawer(): void {
		inspectorDrawer.close(workstreamId, storage);
		panelPickerOpen = false;
		settingsOpen = false;
	}

	function foldDrawer(): void {
		inspectorDrawer.fold(workstreamId, storage);
		panelPickerOpen = false;
		settingsOpen = false;
	}

	function openPanel(panelId: string): void {
		if (!inspectorInteractive) return;
		openDrawer();
		persist((current) => {
			const visible = setInspectorPanelVisible(current, panelId, true);
			return selectInspectorPanel(visible, panelId);
		});
		panelPickerOpen = false;
		void focusPanelTab(panelId);
	}

	function openGutterRow(panelId: string): void {
		if (panelId === GUTTER_CHANGES_PANEL_ID) changesWantedIn = workstreamId;
		openPanel(panelId);
	}

	function runGutterAction(actionId: string): void {
		panelActions.find(({ id }) => id === actionId)?.run();
	}

	function revealPanel(panelId: string): void {
		persist((current) =>
			selectInspectorPanel(setInspectorPanelVisible(current, panelId, true), panelId),
		);
		inspectorDrawer.openForPanel(workstreamId, panelId, storage);
	}

	async function focusPanelTab(
		panelId: string | null,
		testId = 'extension-inspector-tab',
	): Promise<void> {
		if (!panelId) return;
		await tick();
		const panelSelector = `[data-inspector-panel-cache][data-panel-id="${CSS.escape(panelId)}"]`;
		if (document.activeElement?.closest(panelSelector)) return;
		claimFocus(
			document.querySelector<HTMLElement>(
				`[data-testid="${testId}"][data-panel-id="${CSS.escape(panelId)}"]`,
			),
			{ preventScroll: true },
		);
	}

	function closePanel(panelId: string): void {
		if (!inspectorInteractive) return;

		const closingIndex = visiblePanels.findIndex((panel) => panel.id === panelId);
		const closingPanel = visiblePanels[closingIndex];
		const adjacentPanel =
			closingIndex >= 0
				? (visiblePanels[closingIndex + 1] ?? visiblePanels[closingIndex - 1] ?? null)
				: null;
		const wasActive = presentedPreferences.activeId === panelId;
		const next = persist((current) => {
			let updated = setInspectorPanelVisible(current, panelId, false);
			if (wasActive && adjacentPanel) {
				updated = selectInspectorPanel(updated, adjacentPanel.id);
			}
			return updated;
		});
		clearPanelFailure(panelId);
		notifyPanelClosed(closingPanel);
		inspectorDrawer.closeAfterPanel(workstreamId, panelId);
		if (next.activeId === null) {
			foldDrawer();
			void focusPanelTab(panelId, 'extension-inspector-gutter-row');
		} else if (wasActive) void focusPanelTab(adjacentPanel?.id ?? next.activeId);
	}

	function openPanelMenu(event: MouseEvent, panelId: string): void {
		openPanelMenuAt(event, panelId, { x: event.clientX, y: event.clientY, keyboard: false });
	}

	function openPanelMenuByKey(event: KeyboardEvent): void {
		if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
		const tab =
			event.target instanceof HTMLElement
				? event.target.closest<HTMLElement>('[role="tab"][data-panel-id]')
				: null;
		const panelId = tab?.dataset['panelId'];
		if (!tab || !panelId) return;
		const { left, bottom } = tab.getBoundingClientRect();
		openPanelMenuAt(event, panelId, { x: left, y: bottom, keyboard: true });
	}

	function openPanelMenuAt(
		event: Event,
		panelId: string,
		at: Pick<InspectorPanelMenuTarget, 'x' | 'y' | 'keyboard'>,
	): void {
		event.preventDefault();
		const panel = orderedPanels.find(({ id }) => id === panelId);
		const shared = sharedPanelIds.has(panelId);
		const actions = drawerOpen ? tabActions(panelId, presentedPreferences.activeId) : [];
		if (!panel || (!shared && actions.length === 0) || !inspectorInteractive) return;
		panelPickerOpen = false;
		settingsOpen = false;
		panelMenu = {
			panelId,
			label: panel.label,
			shared,
			hiddenEverywhere: shared && inspectorPanelHiddenEverywhere(panelId, storage),
			actions,
			...at,
		};
	}

	function closePanelMenu(): void {
		const closed = panelMenu;
		panelMenu = null;
		if (closed?.keyboard) void returnFocusToTab(closed.panelId);
	}

	async function returnFocusToTab(panelId: string): Promise<void> {
		await tick();
		const stays = visiblePanels.some(({ id }) => id === panelId);
		await focusPanelTab(stays ? panelId : presentedPreferences.activeId);
	}

	function toggleHiddenEverywhere({ panelId, hiddenEverywhere }: InspectorPanelMenuTarget): void {
		saveInspectorPanelHiddenEverywhere(panelId, !hiddenEverywhere, storage);
		if (hiddenEverywhere) openPanel(panelId);
		else closePanel(panelId);
	}

	function togglePanel(panelId: string): void {
		const isVisible = !presentedPreferences.hidden.includes(panelId);
		const next = persist((current) => setInspectorPanelVisible(current, panelId, !isVisible));
		if (isVisible && next.hidden.includes(panelId)) {
			clearPanelFailure(panelId);
			notifyPanelClosed(panels.find((panel) => panel.id === panelId));
		} else if (!isVisible) {
			clearPanelFailure(panelId);
		}
	}

	function clearPanelFailure(panelId: string): void {
		const key = panelFailureKey(workstreamId, panelId);
		if (!(key in panelFailures)) return;
		panelFailures = Object.fromEntries(
			Object.entries(panelFailures).filter(([failedKey]) => failedKey !== key),
		);
	}

	function panelFailureKey(failedWorkstreamId: string, panelId: string): string {
		return JSON.stringify([failedWorkstreamId, panelId]);
	}

	function presentable(panel: ExtensionPanelRegistration, runtimeReady: boolean): boolean {
		return runtimeReady || rendersContextWorkstream(panel);
	}

	function rendersContextWorkstream(panel: ExtensionPanelRegistration): boolean {
		return panel.component.workstreamScope === 'context';
	}

	function notifyPanelClosed(panel: ExtensionPanelRegistration | undefined): void {
		if (!panel?.onDidClose) return;
		void (async () => {
			try {
				await panel.onDidClose?.(context);
			} catch (cause) {
				panelError(cause, panel);
			}
		})();
	}

	function notifyPanelOpened(
		panel: ExtensionPanelRegistration,
		panelContext: ExtensionPanelContext,
		key: string,
	): void {
		if (!panel.onDidOpen) return;
		void (async () => {
			try {
				await panel.onDidOpen?.(panelContext);
			} catch (cause) {
				if (openedPanelKey !== key || (cause instanceof Error && cause.name === 'AbortError'))
					return;
				panelError(cause, panel);
			}
		})();
	}

	function movePanel(panelId: string, direction: -1 | 1): void {
		persist((current) => moveInspectorPanel(current, panelId, direction));
	}

	let draggingPanelId = $state<string | null>(null);
	let draggingIndex = $state<number | null>(null);
	let dragOverGap = $state<number | null>(null);
	let arrangeList: HTMLElement | null = $state(null);

	const dropLineGap = $derived.by(() => {
		if (draggingIndex === null || dragOverGap === null) return null;
		if (dragOverGap === draggingIndex || dragOverGap === draggingIndex + 1) return null;
		return dragOverGap;
	});

	function gapAt(clientY: number): number | null {
		if (!arrangeList) return null;
		const rows = Array.from(arrangeList.querySelectorAll<HTMLElement>('[data-arrange-row]'));
		if (rows.length === 0) return null;
		for (const [index, row] of rows.entries()) {
			const box = row.getBoundingClientRect();
			if (clientY < box.top + box.height / 2) return index;
		}
		return rows.length;
	}

	function startPanelDrag(event: PointerEvent, panelId: string, index: number): void {
		if (event.button !== 0) return;
		const handle = event.currentTarget;
		if (!(handle instanceof HTMLElement)) return;
		event.preventDefault();
		handle.setPointerCapture(event.pointerId);
		draggingPanelId = panelId;
		draggingIndex = index;
		dragOverGap = index;
	}

	function movePanelDrag(event: PointerEvent): void {
		if (draggingPanelId === null) return;
		const gap = gapAt(event.clientY);
		if (gap !== null) dragOverGap = gap;
	}

	function endPanelDrag(event: PointerEvent): void {
		if (draggingPanelId === null || draggingIndex === null) return;
		const handle = event.currentTarget;
		if (!(handle instanceof HTMLElement)) return;
		if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
		const panelId = draggingPanelId;
		const from = draggingIndex;
		const gap = dragOverGap;
		cancelPanelDrag();
		if (gap === null) return;
		persist((current) => placeInspectorPanel(current, panelId, gap > from ? gap - 1 : gap));
	}

	function startTabDrag(event: DragEvent, panelId: string): void {
		if (!event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData(INSPECTOR_PANEL_DRAG_TYPE, panelId);
	}

	function cancelPanelDrag(): void {
		draggingPanelId = null;
		draggingIndex = null;
		dragOverGap = null;
	}

	function arrangeKeydown(event: KeyboardEvent, panelId: string): void {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		movePanel(panelId, event.key === 'ArrowUp' ? -1 : 1);
	}

	function panelError(
		cause: unknown,
		panel: ExtensionPanelRegistration | null,
		failedWorkstreamId: string = workstreamId,
	): void {
		const panelId = panel?.id ?? 'unknown';
		panelFailures = {
			...panelFailures,
			[panelFailureKey(failedWorkstreamId, panelId)]:
				cause instanceof Error && cause.message
					? cause.message
					: 'The extension panel could not be opened.',
		};
		onpanelerror(cause, panel);
	}

	function inspectorTabId(key: string): string {
		return `${inspectorTabsId}-tab-${encodeURIComponent(key)}`;
	}

	function inspectorPanelId(key: string): string {
		return `${inspectorTabsId}-panel-${encodeURIComponent(key)}`;
	}

	function controlledPanel(key: string): string | undefined {
		return key === controlledPanelId ? inspectorPanelId(key) : undefined;
	}

	function startColumnResize(event: PointerEvent): void {
		if (event.button !== 0 && event.pointerType === 'mouse') return;
		const handle = event.currentTarget;
		if (!(handle instanceof HTMLElement)) return;
		event.preventDefault();
		handle.setPointerCapture(event.pointerId);
		columnDrag = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startWidth: inspectorGutterWidth.current,
		};
	}

	function moveColumnResize(event: PointerEvent): void {
		if (columnDrag?.pointerId !== event.pointerId) return;
		if (event.buttons === 0) {
			endColumnResize(event);
			return;
		}
		inspectorGutterWidth.set(columnDrag.startWidth + columnDrag.startX - event.clientX);
	}

	function endColumnResize(event: PointerEvent): void {
		if (columnDrag?.pointerId !== event.pointerId) return;
		columnDrag = null;
		inspectorGutterWidth.persist();
	}

	function columnWidthForKey(key: string, shift: boolean): number | null {
		const step = shift ? 16 : 1;
		if (key === 'ArrowLeft') return inspectorGutterWidth.current + step;
		if (key === 'ArrowRight') return inspectorGutterWidth.current - step;
		if (key === 'Home') return INSPECTOR_GUTTER_MIN_WIDTH;
		if (key === 'End') return INSPECTOR_GUTTER_MAX_WIDTH;
		return null;
	}

	function resizeColumnByKey(event: KeyboardEvent): void {
		const next = columnWidthForKey(event.key, event.shiftKey);
		if (next === null) return;
		event.preventDefault();
		inspectorGutterWidth.set(next);
		inspectorGutterWidth.persist();
	}

	function compactBadgeCount(count: number): string {
		const normalized = Math.max(0, Math.floor(count));
		return normalized > 99 ? '99+' : String(normalized);
	}
</script>

{#snippet runtimeFailure(message: string)}
	<div
		class="grid place-items-center p-6"
		class:min-h-0={!presentsMountedPanel}
		class:flex-1={!presentsMountedPanel}
		role="alert"
		data-testid="inspector-runtime-error"
		data-navigation-error="true"
		data-navigation-error-message={message}
		data-navigation-workstream-id={workstreamId}
		data-navigation-panel-id={requestedPanelId ?? activePanel?.id ?? undefined}
		data-navigation-agent-session-id={agentSessionId ?? undefined}
	>
		<div
			class="border-surface-elevated-border bg-surface-elevated max-w-96 rounded-lg border-[0.5px] p-4"
		>
			<p class="text-fg-secondary text-sm font-medium">Workstream inspector did not start</p>
			<p class="text-fg-tertiary mt-1 text-xs leading-relaxed">{message}</p>
			{#if runtimeAutofixing}
				<p class="text-fg-tertiary mt-3 flex h-8 items-center gap-2 text-xs" role="status">
					<BusyIcon size={12} />
					An agent reads the error
				</p>
			{:else if onruntimeautofix}
				<Button
					variant="secondary"
					bordered
					class="border-surface-150-border bg-surface-150 hover:bg-surface-150-hover mt-3 h-8 px-3 text-xs"
					onclick={onruntimeautofix}
				>
					Autofix
				</Button>
			{/if}
		</div>
	</div>
{/snippet}

<div
	class={[
		'pointer-events-none flex min-h-0 min-w-0 flex-1 flex-col',
		!drawerOpen && 'relative',
		(!drawerOpen || floating) && 'pl-1.5',
	]}
>
	{#if !drawerOpen}
		<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
		<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- drag handle: Button does not forward `aria-orientation`, `aria-valuemin/max/now` or the pointer-capture handlers this separator is made of, as in SidebarFrame. -->
		<button
			type="button"
			role="separator"
			aria-orientation="vertical"
			aria-valuemin={INSPECTOR_GUTTER_MIN_WIDTH}
			aria-valuemax={INSPECTOR_GUTTER_MAX_WIDTH}
			aria-valuenow={Math.round(inspectorGutterWidth.current)}
			aria-label="Resize the inspector"
			tabindex="0"
			class="inspector-column-handle"
			data-testid="inspector-column-resize-handle"
			onpointerdown={startColumnResize}
			onpointermove={moveColumnResize}
			onpointerup={endColumnResize}
			onpointercancel={endColumnResize}
			onlostpointercapture={endColumnResize}
			onkeydown={resizeColumnByKey}
		></button>
	{/if}

	{#if floating}
		<div class="mr-3 shrink-0" style:width={gutterWidth} aria-hidden="true"></div>
	{/if}

	<section
		class={[
			'bg-surface-root border-border-default/60 pointer-events-auto mt-1 mr-3 mb-3 flex min-h-0 min-w-0 shrink flex-col overflow-hidden rounded-2xl border-[0.5px] [-webkit-app-region:no-drag] [html[data-native-shell=true]_&]:z-[51] [html[data-native-shell=true]_&]:mt-7',
			floating
				? 'shadow-popup absolute top-0 right-0 z-10 max-h-[calc(100%-1.75rem)]'
				: 'relative z-10',
		]}
		style:width={floating
			? `min(calc(100% - 3rem), max(${minWidth}px, 50%))`
			: drawerOpen
				? undefined
				: gutterWidth}
		{@attach dockInspector}
		{@attach floating && dismissOnOutside(closeDrawer, '[data-inspector-dock]')}
		aria-label="Inspector"
		aria-busy={drawerOpen && !inspectorRuntimeReady && !presentsMountedPanel && !runtimeError}
		data-workstream-id={workstreamId}
		data-navigation-workstream-id={workstreamId}
		data-workstream-ready={inspectorRuntimeReady}
		data-inspector-drawer-open={drawerOpen}
		data-testid="extension-inspector-shell"
	>
		{#if drawerOpen}
			<div class="flex h-12 shrink-0 items-center gap-1 px-4 pt-1">
				<div
					class="absolute"
					role="tablist"
					aria-label="Inspector panels"
					aria-owns={inspectorTabKeys.map((key) => inspectorTabId(key)).join(' ')}
				></div>
				<div
					class="inspector-tab-strip scroll-fade-x flex min-w-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden"
					role="presentation"
					use:roveTabFocus
					onkeydown={openPanelMenuByKey}
				>
					{#each visiblePanels as panel, panelIndex (panel.id)}
						{@const isActive = panel.id === presentedPreferences.activeId}
						{@const badge = panelBadges[panel.id]}
						{@const adjacentPanelId = isActive
							? (visiblePanels[panelIndex + 1]?.id ?? visiblePanels[panelIndex - 1]?.id ?? null)
							: null}
						{#snippet badgeCount()}
							{#if badge}
								<span
									class={[
										'inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums',
										isActive ? 'bg-surface-100-selected' : 'bg-surface-50-selected',
										badge.count > 0 ? 'text-fg-default' : 'text-fg-tertiary',
									]}
									aria-label={badge.ariaLabel}
									data-testid="extension-inspector-tab-badge"
									data-panel-id={panel.id}
									data-count={badge.count}
								>
									{compactBadgeCount(badge.count)}
								</span>
							{/if}
						{/snippet}
						<BrowserTab
							label={panel.label}
							selected={isActive}
							disabled={!inspectorInteractive}
							tabId={inspectorTabId(panel.id)}
							tabindex={panel.id === inspectorTabStopKey ? 0 : -1}
							ariaControls={controlledPanel(panel.id)}
							ariaKeyshortcuts={sharedPanelIds.has(panel.id) ||
							tabActions(panel.id, presentedPreferences.activeId).length > 0
								? 'Shift+F10'
								: undefined}
							closeLabel={`Close ${panel.label}`}
							closeDisabled={!inspectorInteractive}
							data-active={String(isActive)}
							data-panel-id={panel.id}
							tabAttributes={{
								'data-testid': 'extension-inspector-tab',
								'data-navigation-local-target': isActive ? undefined : 'extension-inspector-panel',
								'data-navigation-path-id': 'expected-path:extension-inspector.select-panel',
								'data-navigation-target-workstream-id': workstreamId,
								'data-navigation-panel-id': panel.id,
								'data-panel-id': panel.id,
							}}
							closeAttributes={{
								'data-testid': 'extension-inspector-tab-close',
								'data-navigation-local-target': adjacentPanelId
									? 'extension-inspector-panel'
									: undefined,
								'data-navigation-target-workstream-id': adjacentPanelId ? workstreamId : undefined,
								'data-navigation-panel-id': adjacentPanelId ?? undefined,
								'data-navigation-path-id': 'expected-path:extension-inspector.close-panel',
								'data-panel-id': panel.id,
							}}
							onselect={() => selectPanel(panel.id)}
							oncontextmenu={(event) => openPanelMenu(event, panel.id)}
							ondragstart={workstreamPanelIds.has(panel.id)
								? (event) => startTabDrag(event, panel.id)
								: undefined}
							animatesClose={() => drawerOpen}
							onclose={(event) => {
								event.preventDefault();
								event.stopPropagation();
								closePanel(panel.id);
							}}
							trailing={badge ? badgeCount : undefined}
						>
							{#snippet icon()}
								<span class="grid place-items-center" aria-hidden="true">
									{#if renderIcon}{@render renderIcon(panel.icon, 14)}{:else}<ExtensionPanelIcon
											icon={panel.icon}
											size={14}
										/>{/if}
								</span>
							{/snippet}
						</BrowserTab>
					{/each}
				</div>

				<span class="mr-auto shrink-0" bind:this={panelPickerAnchor}>
					<Tooltip
						content="Open inspector panel"
						placement="bottom"
						suppressed={panelPickerOpen}
						class="size-7 items-center justify-center"
					>
						<IconButton
							bare
							ariaLabel="Open inspector panel"
							ariaHasPopup="menu"
							ariaExpanded={panelPickerOpen}
							disabled={!inspectorInteractive}
							class="text-fg-tertiary hover:bg-surface-50-selected hover:text-fg-default aria-expanded:bg-surface-50-selected aria-expanded:text-fg-default focus-visible:ring-button-primary/40 relative grid size-5 cursor-pointer place-items-center rounded-sm outline-none before:absolute before:-inset-1 before:content-[''] focus-visible:ring-2 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-30"
							data-testid="extension-inspector-add"
							onclick={() => {
								settingsOpen = false;
								panelPickerOpen = !panelPickerOpen;
							}}
						>
							<Icon name="plus" size={14} />
						</IconButton>
					</Tooltip>
				</span>

				{#if arrangeable}
					<span class="shrink-0" bind:this={settingsAnchor}>
						<Tooltip
							content="Arrange inspector panels"
							placement="bottom"
							suppressed={settingsOpen}
						>
							<IconButton
								ariaLabel="Arrange inspector panels"
								variant="ghost"
								size="md"
								active={settingsOpen}
								ariaHasPopup="menu"
								ariaExpanded={settingsOpen}
								disabled={!inspectorInteractive}
								onclick={() => {
									panelPickerOpen = false;
									settingsOpen = !settingsOpen;
								}}
							>
								<Icon name="settings" size={14} />
							</IconButton>
						</Tooltip>
					</span>
				{/if}
				<span class="shrink-0">
					<Tooltip content="Hide inspector" placement="bottom">
						<IconButton
							ariaLabel="Hide inspector"
							variant="ghost"
							size="md"
							ariaExpanded={true}
							data-testid="extension-inspector-hide"
							onclick={closeDrawer}
						>
							<Icon name="chevron-right" size={13} />
						</IconButton>
					</Tooltip>
				</span>
			</div>

			<DropdownLayer
				open={panelPickerOpen}
				anchor={panelPickerAnchor}
				onclose={() => (panelPickerOpen = false)}
				side="bottom"
				align="start"
				owner="extension-inspector-panel-picker"
				testId="extension-inspector-panel-picker"
				panelClass="w-60 rounded-xl border-[0.5px] border-surface-elevated-border bg-surface-elevated p-1"
			>
				<div class="text-fg-tertiary px-2 py-1.5 text-xs">Open panel</div>
				{#each orderedPanels as panel (panel.id)}
					{@const isOpen = !presentedPreferences.hidden.includes(panel.id)}
					{@const isSelected = panel.id === presentedPreferences.activeId}
					<DropdownItem
						role="menuitem"
						closeOnSelect={false}
						focusOnHover={false}
						aria-label={`${isOpen ? 'Select' : 'Open'} ${panel.label}`}
						data-testid="extension-inspector-picker-item"
						data-navigation-local-target={isSelected ? undefined : 'extension-inspector-panel'}
						data-navigation-path-id={isOpen
							? 'expected-path:extension-inspector.select-panel'
							: 'expected-path:extension-inspector.open-panel'}
						data-navigation-target-workstream-id={workstreamId}
						data-navigation-panel-id={panel.id}
						data-panel-id={panel.id}
						onclick={() => openPanel(panel.id)}
					>
						<span
							class="text-fg-tertiary grid h-4 w-4 shrink-0 place-items-center"
							aria-hidden="true"
						>
							{#if renderIcon}{@render renderIcon(panel.icon, 13)}{:else}<ExtensionPanelIcon
									icon={panel.icon}
									size={13}
								/>{/if}
						</span>
						<span class="min-w-0 flex-1 truncate">{panel.label}</span>
						{#if isSelected}
							<span class="text-fg-default" aria-label="Selected">
								<Icon name="check" size={11} />
							</span>
						{:else if !isOpen}
							<span class="text-fg-tertiary" aria-label="Closed">
								<Icon name="plus" size={11} />
							</span>
						{/if}
					</DropdownItem>
				{/each}
				{#each panelActions as action (action.id)}
					<DropdownItem
						role="menuitem"
						focusOnHover={false}
						data-testid="extension-inspector-picker-action"
						onclick={() => {
							panelPickerOpen = false;
							action.run();
						}}
					>
						<span
							class="text-fg-tertiary grid h-4 w-4 shrink-0 place-items-center"
							aria-hidden="true"
						>
							{#if renderIcon}{@render renderIcon(action.icon, 13)}{:else}<ExtensionPanelIcon
									icon={action.icon}
									size={13}
								/>{/if}
						</span>
						<span class="min-w-0 flex-1 truncate">{action.label}</span>
						<span class="text-fg-tertiary" aria-hidden="true">
							<Icon name="plus" size={11} />
						</span>
					</DropdownItem>
				{/each}
			</DropdownLayer>

			<DropdownLayer
				open={settingsOpen && arrangeable}
				anchor={settingsAnchor}
				onclose={() => (settingsOpen = false)}
				side="bottom"
				align="end"
				owner="extension-inspector-preferences"
				testId="extension-inspector-preferences"
				panelClass="w-72 rounded-xl border-[0.5px] border-surface-elevated-border bg-surface-elevated p-1"
			>
				<div class="text-fg-tertiary px-2 py-1.5 text-xs">Inspector panels</div>
				<div bind:this={arrangeList} data-testid="extension-inspector-arrange-list">
					{#each orderedPanels as panel, index (panel.id)}
						{@const isVisible = !presentedPreferences.hidden.includes(panel.id)}
						{@const hideActiveTargetPanelId =
							isVisible && panel.id === presentedPreferences.activeId
								? (visiblePanels.find((candidate) => candidate.id !== panel.id)?.id ?? null)
								: null}
						<div
							class={[
								'arrange-row hover:bg-surface-elevated-hover relative flex h-8 items-center gap-1 rounded-md px-1',
								draggingPanelId === panel.id && 'opacity-50',
							]}
							data-arrange-row
							data-panel-id={panel.id}
							data-drop-before={dropLineGap === index}
							data-drop-after={dropLineGap === orderedPanels.length &&
								index === orderedPanels.length - 1}
						>
							<span
								class="text-fg-tertiary grid h-6 w-6 shrink-0 place-items-center"
								aria-hidden="true"
							>
								{#if renderIcon}{@render renderIcon(panel.icon, 13)}{:else}<ExtensionPanelIcon
										icon={panel.icon}
										size={13}
									/>{/if}
							</span>
							<span class="text-fg-secondary min-w-0 flex-1 truncate text-xs">{panel.label}</span>
							<Tooltip
								content={isVisible ? `Hide ${panel.label}` : `Show ${panel.label}`}
								placement="top"
							>
								<IconButton
									ariaLabel={isVisible ? `Hide ${panel.label}` : `Show ${panel.label}`}
									variant="ghost"
									size="sm"
									data-navigation-local-target={hideActiveTargetPanelId
										? 'extension-inspector-panel'
										: undefined}
									data-navigation-target-workstream-id={hideActiveTargetPanelId
										? workstreamId
										: undefined}
									data-navigation-panel-id={hideActiveTargetPanelId ?? undefined}
									data-navigation-path-id="expected-path:extension-inspector.hide-active-panel"
									onclick={() => togglePanel(panel.id)}
								>
									{#if isVisible}<Icon name="eye" size={12} />{:else}<Icon
											name="eye-off"
											size={12}
										/>{/if}
								</IconButton>
							</Tooltip>
							<Tooltip
								content={`Drag to reorder ${panel.label}`}
								placement="top"
								suppressed={draggingPanelId !== null}
							>
								<!-- eslint-disable-next-line @malini/desktop/no-raw-button -- a drag handle: pointer capture and the grab cursor live on the element itself, which IconButton does not expose. -->
								<button
									type="button"
									class="text-fg-secondary hover:text-fg-default focus-visible:ring-border-default/50 grid h-6 w-6 shrink-0 touch-none place-items-center rounded outline-none focus-visible:ring-2 disabled:cursor-not-allowed"
									class:cursor-grab={draggingPanelId === null}
									class:cursor-grabbing={draggingPanelId !== null}
									aria-label={`Reorder ${panel.label}. Drag, or press the arrow keys`}
									data-testid="extension-inspector-arrange-handle"
									data-panel-id={panel.id}
									disabled={orderedPanels.length <= 1}
									onpointerdown={(event) => startPanelDrag(event, panel.id, index)}
									onpointermove={movePanelDrag}
									onpointerup={endPanelDrag}
									onpointercancel={cancelPanelDrag}
									onkeydown={(event) => arrangeKeydown(event, panel.id)}
								>
									<Icon name="grip" size={12} />
								</button>
							</Tooltip>
						</div>
					{/each}
				</div>
			</DropdownLayer>

			{#if runtimeError}
				{@render runtimeFailure(runtimeError)}
			{:else if !inspectorRuntimeReady && !presentsMountedPanel}
				<div
					class="min-h-0 flex-1"
					data-testid="inspector-cold-shell"
					data-navigation-cold-shell="true"
					data-navigation-workstream-id={workstreamId}
					data-navigation-panel-id={requestedPanelId ?? activePanel?.id ?? undefined}
					data-navigation-agent-session-id={agentSessionId ?? undefined}
					aria-label="Workstream tools unavailable until local panels are registered"
				></div>
			{:else if !activePanel && (presentedEntry?.panels.length ?? 0) === 0}
				<div class="grid min-h-0 flex-1 place-items-center px-6 text-center">
					<p class="text-fg-tertiary max-w-64 text-sm">No inspector panels are registered.</p>
				</div>
			{/if}
		{:else}
			<ExtensionGutter
				{workstreamId}
				rows={compactRows}
				disabled={!inspectorInteractive}
				{renderIcon}
				onopen={openGutterRow}
				onaction={runGutterAction}
				oncontextmenu={openPanelMenu}
			/>
			{#if runtimeError}
				{@render runtimeFailure(runtimeError)}
			{/if}
		{/if}

		{#each keepAlive.entries as entry (entry.workstreamId)}
			{#each entry.panels as mountedPanel (mountedPanel.id)}
				{@const isPresented =
					drawerOpen &&
					entry.workstreamId === workstreamId &&
					mountedPanel.id === presentedPanelId &&
					presentable(mountedPanel, inspectorRuntimeReady)}
				{@const isActive =
					isPresented && (inspectorRuntimeReady || rendersContextWorkstream(mountedPanel))}
				{@const failure = panelFailures[panelFailureKey(entry.workstreamId, mountedPanel.id)]}
				<div
					class="relative flex min-h-0 min-w-0 flex-1"
					class:hidden={!isPresented}
					id={isPresented ? inspectorPanelId(mountedPanel.id) : undefined}
					role="tabpanel"
					aria-labelledby={inspectorTabId(mountedPanel.id)}
					inert={!isActive}
					aria-hidden={!isPresented}
					data-testid={isPresented ? 'extension-inspector-content' : undefined}
					data-inspector-panel-cache
					data-panel-id={mountedPanel.id}
					data-navigation-workstream-id={entry.workstreamId}
					data-navigation-panel-id={mountedPanel.id}
				>
					<ExtensionPanelHost
						panel={mountedPanel}
						context={entry.context}
						workstreamId={entry.workstreamId}
						onerror={(cause, failedPanel) => panelError(cause, failedPanel, entry.workstreamId)}
					/>
					{#if failure}
						<div
							class="absolute inset-0 grid place-items-center p-6"
							data-navigation-error="true"
							data-navigation-error-message={failure}
							data-navigation-workstream-id={entry.workstreamId}
							data-navigation-panel-id={mountedPanel.id}
							data-navigation-agent-session-id={agentSessionId ?? undefined}
						>
							<div
								class="border-surface-elevated-border bg-surface-elevated max-w-80 rounded-lg border-[0.5px] p-3"
							>
								<p class="text-fg-secondary text-sm">{mountedPanel.label} is unavailable</p>
								<p class="text-fg-tertiary mt-1 text-xs">{failure}</p>
							</div>
						</div>
					{/if}
				</div>
			{/each}
		{/each}
	</section>

	{#if drawerOpen}
		{#if belowGutter && !floating}
			<div class="pointer-events-auto relative z-10 mr-3 mb-2 shrink-0">
				{@render belowGutter()}
			</div>
		{/if}
	{:else if belowGutter || board}
		<div
			class="pointer-events-auto relative z-10 mr-3 mb-3 flex min-h-0 flex-1 flex-col"
			style:width={gutterWidth}
		>
			{#if belowGutter}
				<div class="shrink-0">
					{@render belowGutter()}
				</div>
			{/if}
			{@render board?.()}
		</div>
	{/if}
</div>

<InspectorPanelContextMenu
	target={panelMenu}
	onclose={closePanelMenu}
	ontoggle={toggleHiddenEverywhere}
/>

<style>
	.arrange-row[data-drop-before='true']::before,
	.arrange-row[data-drop-after='true']::after {
		content: '';
		position: absolute;
		right: 0.25rem;
		left: 0.25rem;
		height: 2px;
		border-radius: 1px;
		background: var(--color-brand);
	}
	.arrange-row[data-drop-before='true']::before {
		top: -1px;
	}
	.arrange-row[data-drop-after='true']::after {
		bottom: -1px;
	}

	.inspector-column-handle {
		pointer-events: auto;
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		z-index: 20;
		width: 10px;
		border: 0;
		background: transparent;
		padding: 0;
		cursor: col-resize;
		touch-action: none;
		-webkit-app-region: no-drag;
	}

	.inspector-column-handle::after {
		content: '';
		position: absolute;
		top: 30%;
		bottom: 30%;
		left: 4px;
		width: 2px;
		border-radius: 2px;
		background: var(--color-fg-tertiary);
		opacity: 0;
	}

	.inspector-column-handle:hover::after,
	.inspector-column-handle:focus-visible::after {
		opacity: 1;
	}

	.inspector-column-handle:focus-visible {
		outline: none;
	}
</style>
