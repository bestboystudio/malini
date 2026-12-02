<script module lang="ts">
	export function workstreamDocumentPanelId(workstreamId: string): string {
		return `workstream-document-${encodeURIComponent(workstreamId)}`;
	}
</script>

<script lang="ts">
	import {
		extensionPanelInstanceParts,
		type ExtensionPanelRegistration,
	} from '@malini/extension-api';
	import { workstreamDocuments } from '$shared/shell/workstream-tabs';
	import { workstreamTabs } from '$shared/shell/workstream-tabs.store.svelte';
	import { extensionDocumentTemplateQuery } from '../application/queries/extension-document-template.query.svelte';
	import { extensionPanelContextQuery } from '../application/queries/extension-panel-context.query.svelte';
	import { extensionWorkstreamQuery } from '../application/queries/extension-workstream.query.svelte';
	import ExtensionPanelHost from './ExtensionPanelHost.svelte';

	interface Props {
		workstreamId: string;
	}

	type DocumentLayer = Readonly<{
		id: string;
		template: ExtensionPanelRegistration;
		instanceKey: string;
	}>;

	const HOLD_MS = 500;

	let { workstreamId }: Props = $props();

	const tabs = $derived(workstreamTabs.for(workstreamId));
	const active = $derived(
		workstreamDocuments(tabs).find((candidate) => candidate.id === tabs.activeDocumentId) ?? null,
	);
	const templateId = $derived(active ? extensionPanelInstanceParts(active.id)?.templateId : null);
	const instanceKey = $derived(active ? extensionPanelInstanceParts(active.id)?.instanceKey : null);
	const template = $derived(extensionDocumentTemplateQuery.data(templateId ?? ''));
	const runtimeWorkstream = $derived(extensionWorkstreamQuery.data);
	const workstream = $derived(runtimeWorkstream?.id === workstreamId ? runtimeWorkstream : null);
	const panelContext = $derived(extensionPanelContextQuery.data(workstream));
	const mountable = $derived(template !== null && workstream !== null && !!instanceKey);
	const current: DocumentLayer | null = $derived(
		active && template && workstream && instanceKey
			? { id: active.id, template, instanceKey }
			: null,
	);
	let shown = $state<DocumentLayer | null>(null);
	let expired = $state<string | null>(null);
	const layers = $derived(
		[shown?.id === current?.id ? null : shown, current].filter((layer) => layer !== null),
	);
	let failure: { documentId: string; message: string } | null = $state(null);

	$effect(() => {
		const id = active?.id;
		if (!id) return;
		const timer = setTimeout(() => {
			expired = id;
			settle(id);
		}, HOLD_MS);
		return () => clearTimeout(timer);
	});

	function settle(id: string): void {
		if (active?.id !== id) return;
		shown = current;
	}

	function onPanelError(documentId: string, cause: unknown): void {
		failure = {
			documentId,
			message: cause instanceof Error && cause.message ? cause.message : String(cause),
		};
	}
</script>

{#if active}
	<div
		class={[
			'bg-surface-root flex min-h-0 min-w-0 flex-1',
			shown === null && expired !== active.id && 'invisible',
		]}
	>
		<div
			class="bg-surface-50 border-surface-50-border relative mx-3 mt-1 mb-3 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border-[0.5px]"
			id={workstreamDocumentPanelId(workstreamId)}
			role="tabpanel"
			aria-label={active.label}
			aria-busy={!mountable}
			data-testid="workstream-document"
			data-document-id={active.id}
		>
			<div class="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-1">
				{#each layers as layer (layer.id)}
					<div
						class={[
							'col-start-1 row-start-1 flex min-h-0 min-w-0',
							layer.id !== shown?.id && 'invisible',
						]}
						inert={layer.id !== active.id || undefined}
						aria-hidden={layer.id !== active.id || undefined}
					>
						<ExtensionPanelHost
							panel={layer.template}
							context={{ ...panelContext, instanceKey: layer.instanceKey }}
							{workstreamId}
							onerror={(cause) => onPanelError(layer.id, cause)}
							onsettle={() => settle(layer.id)}
						/>
					</div>
				{/each}
			</div>
			{#if failure?.documentId === active.id}
				<div class="absolute inset-0 grid place-items-center p-6" role="alert">
					<div
						class="border-surface-elevated-border bg-surface-elevated max-w-80 rounded-lg border-[0.5px] p-3"
					>
						<p class="text-fg-secondary text-sm">{active.label} is unavailable</p>
						<p class="text-fg-tertiary mt-1 text-xs">{failure.message}</p>
					</div>
				</div>
			{/if}
		</div>
	</div>
{/if}
