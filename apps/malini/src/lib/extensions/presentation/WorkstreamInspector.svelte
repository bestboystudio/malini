<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { ExtensionPanelRegistration, ExtensionWorkstream } from '@malini/extension-api';
	import type { WorkstreamChangeTotals } from '$shared/repositories/repositories.api';
	import { page } from '$shared/router/state';
	import { dismissExtensionRuntimeToastCommand } from '../application/commands/dismiss-extension-runtime-toast.command';
	import { activateExtensionsHook } from '../application/hooks/activate-extensions.hook';
	import { extensionActivationRetryQuery } from '../application/queries/extension-activation-retry.query.svelte';
	import { extensionPanelContextQuery } from '../application/queries/extension-panel-context.query.svelte';
	import { extensionRuntimeErrorQuery } from '../application/queries/extension-runtime-error.query.svelte';
	import { extensionRuntimeReadyQuery } from '../application/queries/extension-runtime-ready.query.svelte';
	import { inspectorPanelsQuery } from '../application/queries/inspector-panels.query.svelte';
	import { extensionWorkstreamFingerprint } from '../domain/extension-workstream-fingerprint';
	import type { WorkstreamCreatedAutomationContext } from '../domain/workstream-created-automation-context';
	import ExtensionInspectorShell from './ExtensionInspectorShell.svelte';
	import type { InspectorPanelAction } from './inspector-panel-action';

	interface Props {
		workstreamId: string;
		workstream: ExtensionWorkstream | null;
		activationReady: boolean;
		changeTotals: WorkstreamChangeTotals | null;
		creationContext: (workstreamId: string) => WorkstreamCreatedAutomationContext | null;
		oncreationannounced: (workstreamId: string) => void;
		autofixing: boolean;
		onautofix: (workstreamId: string, said: string) => void;
		builtInPanels?: readonly ExtensionPanelRegistration[];
		panelActions?: readonly InspectorPanelAction[];
		tabActions?: (panelId: string, shownPanelId: string | null) => readonly InspectorPanelAction[];
		belowGutter?: Snippet | undefined;
		board?: Snippet | undefined;
	}

	let {
		workstreamId,
		workstream,
		activationReady,
		changeTotals,
		creationContext,
		oncreationannounced,
		autofixing,
		onautofix,
		builtInPanels = [],
		panelActions = [],
		tabActions = () => [],
		belowGutter,
		board,
	}: Props = $props();

	const agentSessionId = $derived(page.url.searchParams.get('agent'));
	const routePanelId = $derived(page.url.searchParams.get('inspector'));
	const extensionPanels = $derived(inspectorPanelsQuery.data);
	const ready = $derived(extensionRuntimeReadyQuery.data(workstreamId));
	const panels = $derived(
		extensionPanels.length > 0 || ready ? [...extensionPanels, ...builtInPanels] : extensionPanels,
	);
	const workstreamPanelIds = $derived(new Set(builtInPanels.map(({ id }) => id)));
	const runtimeError = $derived(extensionRuntimeErrorQuery.data);
	const activationRetry = $derived(extensionActivationRetryQuery.data);
	const panelContext = $derived(extensionPanelContextQuery.data(workstream));
	const activationWorkstream = $derived(activationReady ? workstream : null);
	const activationKey = $derived(
		activationWorkstream ? extensionWorkstreamFingerprint(activationWorkstream) : null,
	);

	const activateExtensions = activateExtensionsHook();

	$effect(() => {
		void activationRetry;
		if (!activationKey) return;
		const nextWorkstream = untrack(() => activationWorkstream);
		if (!nextWorkstream) return;
		return activateExtensions({
			workstream: nextWorkstream,
			currentWorkstreamId: () => workstreamId,
			creationContext: untrack(() => creationContext(nextWorkstream.id)),
			onCreationAnnounced: oncreationannounced,
			onAutofix: onautofix,
		});
	});

	function autofixRuntime(): void {
		if (!runtimeError) return;
		dismissExtensionRuntimeToastCommand(workstreamId);
		onautofix(workstreamId, runtimeError);
	}
</script>

<ExtensionInspectorShell
	{workstreamId}
	{changeTotals}
	{agentSessionId}
	{panels}
	context={panelContext}
	{ready}
	{runtimeError}
	runtimeAutofixing={autofixing}
	onruntimeautofix={autofixRuntime}
	{panelActions}
	{tabActions}
	{belowGutter}
	{board}
	{workstreamPanelIds}
	requestedPanelId={routePanelId}
/>
