<script lang="ts">
	import { copyTextCommand } from '$lib/chat/application/commands/copy-text.command';
	import { chatRequestQuery } from '$lib/chat/application/queries/chat-request.query.svelte';
	import { newChatRequestId, type ChatRequestId } from '$lib/chat/domain/chat-request';
	import { wakeBody } from '$lib/chat/domain/deliveries';
	import { variantLabel } from '$lib/chat/domain/variant-pick';
	import { Button } from '$hyper-ui/components/button';
	import { ComposerShell } from '$hyper-ui/components/composer-shell';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { Icon } from '$hyper-ui/icons';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { isWithinOverlaySurface } from '$hyper-ui/overlay';
	import type { RenderItem, RunGroup } from '../render-state';
	import { ModelProfilePicker, RunProfileControls } from '$shared/providers/providers.api';
	import ProviderConnectStrip from '../ProviderConnectStrip.svelte';
	import { workstreamNameQuery } from '$shared/repositories/repositories.api';
	import { workstreamHref } from '$shared/router/routes-hrefs';
	import InlinePromptContent from '../InlinePromptContent.svelte';
	import PromptEditField from '../PromptEditField.svelte';
	import { describeInlinePromptChip } from '../inline-prompt-chips';
	import { promptClipboardHtml } from '../prompt-editor/prompt-markdown';
	import SessionRuntimeControls from '../SessionRuntimeControls.svelte';
	import { checkpointRestoreWarning } from './checkpoint-edit.svelte';
	import { OPEN_RUN_BLOCKS_RESTORE } from './destructive-confirm.svelte';
	import { clampPrompt } from './clamp-prompt';
	import ReportMedia from '../ReportMedia.svelte';
	import ChatPromptChips from './ChatPromptChips.svelte';
	import { transcriptContext } from './transcript-context';

	interface Props {
		item: Extract<RenderItem, { kind: 'user' }>;
		run: RunGroup;
		isLastRun: boolean;
	}

	let { item, run, isLastRun }: Props = $props();

	const transcript = transcriptContext();
	const { promptArrival, checkpointEdit } = transcript;
	const wake = $derived(wakeBody(item.text));
	const text = $derived(wake ?? item.text);
	const editable = $derived(
		Boolean(item.checkpointId && wake === null && !run.superseded && !run.obsoleted),
	);
	const pick = $derived(
		item.key === transcript.firstUserKey(run)
			? (transcript.promptPick(run.runId)?.pick ?? null)
			: null,
	);

	const blocked = $derived(transcript.workstreamRunInFlight);
	const editing = $derived(checkpointEdit.isEditing(item));
	const submitting = $derived(checkpointEdit.checkpointEditState === 'submitting');
	const canSend = $derived(
		!blocked && !submitting && checkpointEdit.editingPrompt.trim().length > 0,
	);
	const held = $derived(run.runId === transcript.heldRunId ? transcript.heldPrompt : null);

	let editorEl: HTMLFormElement | null = $state(null);

	$effect(() => {
		const form = editorEl;
		if (!editing || !form) return;
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Node) || form.contains(target)) return;
			if (isWithinOverlaySurface(target)) return;
			document.addEventListener('pointerup', () => checkpointEdit.cancelCheckpointEdit(), {
				capture: true,
				once: true,
			});
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		return () => document.removeEventListener('pointerdown', onPointerDown, true);
	});

	let copyRequestId = $state<ChatRequestId | null>(null);
	const copyOutcome = $derived(chatRequestQuery.data(copyRequestId));
	const copied = $derived(copyOutcome?.status === 'accepted');

	function copyPrompt(): void {
		const references = {
			attachments: item.attachments ?? [],
			transcriptReferences: item.transcriptReferences ?? [],
			elementReferences: item.elementReferences ?? [],
		};
		const requestId = newChatRequestId();
		copyRequestId = requestId;
		copyTextCommand({
			requestId,
			text,
			html: promptClipboardHtml(text, (ref) => describeInlinePromptChip(ref, references).label),
		});
	}

	const promptBoxClass =
		'w-full rounded-xl border px-3 py-2.5 text-left text-sm leading-6 select-none';
</script>

{#snippet promptBody()}
	{#if pick}
		<span class="flex items-center gap-3" data-testid="chat-prompt-pick">
			<span
				class="outline-border-subtle bg-surface-root block h-9 w-16 shrink-0 overflow-hidden rounded-[4px] outline-[0.5px] -outline-offset-[0.5px]"
				aria-hidden="true"
			>
				<ReportMedia
					src={pick.picked.src}
					label={`Variant ${variantLabel(pick.picked)}`}
					workstreamId={transcript.workstreamId}
					size="mini"
					imagesrc={transcript.markdownImageSource}
				/>
			</span>
			<span class="prompt-clamp-body min-w-0" data-prompt-body>
				<span class="block">
					Go with <span class="font-medium">{variantLabel(pick.picked)}</span>
				</span>
				{#if pick.reason}
					<span class="text-fg-secondary block text-xs leading-5">“{pick.reason}”</span>
				{/if}
			</span>
		</span>
	{:else}
		<span class="prompt-clamp-body" data-prompt-body>
			<InlinePromptContent
				{text}
				attachments={item.attachments ?? []}
				transcriptReferences={item.transcriptReferences ?? []}
				elementReferences={item.elementReferences ?? []}
				onopenattachment={transcript.openAttachment}
			/>
		</span>
	{/if}
{/snippet}

{#snippet copyPromptButton()}
	<Tooltip
		content={copied ? 'Copied' : 'Copy prompt'}
		placement="top"
		class="absolute top-1.5 right-1.5"
	>
		<IconButton
			bare
			class="text-fg-tertiary hover:text-fg-secondary focus-visible:ring-border-default/50 grid h-6 w-6 cursor-pointer place-items-center rounded-md bg-inherit opacity-0 transition-opacity group-hover/prompt:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none"
			ariaLabel="Copy prompt"
			data-testid="chat-copy-prompt"
			onclick={copyPrompt}
			onkeydown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
			}}
		>
			<Icon name="copy" size={14} />
		</IconButton>
	</Tooltip>
{/snippet}

<div
	class="sticky-prompt-fade bg-surface-root sticky top-0 z-40 -mx-3 mb-3.5 flex w-[calc(100%+1.5rem)] flex-col items-start gap-1.5"
	data-prompt-row
	data-latest-message={isLastRun && item.key === transcript.firstUserKey(run) ? 'true' : undefined}
	use:promptArrival={{ key: item.text, resumeOnly: run.runId !== transcript.submittedRunId }}
>
	{#if item.from && !editing}
		<Button
			bare
			href={workstreamHref(item.from)}
			class="text-fg-tertiary hover:text-fg-secondary text-2xs inline-flex items-center gap-1.5 px-3"
			data-testid="chat-prompt-from"
		>
			<Icon name="branch" size={12} />
			<span>
				Prompt from
				<span class="text-fg-secondary font-medium">
					{workstreamNameQuery.data(item.from) ?? 'another chat'}
				</span>
			</span>
		</Button>
	{:else if wake !== null}
		<span
			class="text-fg-tertiary text-2xs inline-flex items-center gap-1.5 px-3"
			data-testid="chat-prompt-from"
		>
			<Icon name="workflow" size={12} />
			<span>
				Prompt from <span class="text-fg-secondary font-medium">Malini</span>
			</span>
		</span>
	{/if}
	{#if editing}
		<form
			bind:this={editorEl}
			class="w-full"
			data-testid="chat-message-editor"
			onsubmit={(event) => {
				event.preventDefault();
				checkpointEdit.submitCheckpointEdit(item);
			}}
		>
			<ComposerShell
				accent={transcript.composerControls?.profile.mode === 'plan'}
				testId="chat-message-editor-shell"
				footerTestId="chat-message-editor-toolbar"
				mode={transcript.composerControls?.profile.mode ?? 'agent'}
			>
				<PromptEditField
					bind:this={checkpointEdit.field}
					workstreamId={transcript.workstreamId}
					scope={checkpointEdit.editingScope}
					ariaLabel="Edit message"
					testId="chat-message-edit-input"
					disabled={submitting}
					onsubmit={() => checkpointEdit.submitCheckpointEdit(item)}
					oncancel={checkpointEdit.cancelCheckpointEdit}
				/>
				{#if checkpointEdit.checkpointEditError}
					<p class="text-error-content px-3 pb-2 text-xs" role="alert">
						{checkpointEdit.checkpointEditError}
					</p>
				{/if}
				{#if checkpointEdit.isArmed(item)}
					<div class="px-3 pb-2">
						<div
							class="border-error-content/25 bg-error text-2xs text-error-content flex items-start gap-2 rounded-lg border-[0.5px] px-2.5 py-2 leading-relaxed"
							role="alert"
							data-testid="chat-message-edit-confirm"
						>
							<Icon name="warning" size={14} class="mt-px shrink-0" />
							<span>{checkpointRestoreWarning(checkpointEdit.armedCheckpointChangeCount)}</span>
						</div>
					</div>
				{/if}

				{#snippet footer()}
					{@const controls = transcript.composerControls}
					<div class="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
						{#if controls}
							<ModelProfilePicker
								selection={controls.selection}
								effort={controls.profile.effort}
								disabled={controls.backendSelectionDisabled || submitting}
								onchange={controls.onbackendchange}
							/>
							<RunProfileControls
								selection={controls.selection}
								profile={controls.profile}
								disabled={submitting}
								onchange={controls.onprofilechange}
							/>
						{/if}
					</div>

					<div class="flex shrink-0 items-center gap-1">
						{#if controls}
							<SessionRuntimeControls
								envelopes={controls.envelopes}
								sessionId={transcript.sessionId}
								workstreamId={transcript.workstreamId}
								provider={controls.selection.provider}
							/>
						{/if}
						{#if checkpointEdit.isArmed(item)}
							<Button
								variant="ghost"
								size="sm"
								disabled={submitting}
								onclick={checkpointEdit.disarmCheckpointEdit}
							>
								Keep editing
							</Button>
							<Tooltip content={OPEN_RUN_BLOCKS_RESTORE} placement="top" suppressed={!blocked}>
								<Button
									type="submit"
									variant="primary"
									size="sm"
									disabled={!canSend}
									ariaBusy={submitting}
									data-testid="chat-message-edit-confirm-send"
								>
									{submitting ? 'Sending…' : 'Discard and send'}
								</Button>
							</Tooltip>
						{:else}
							<Tooltip
								content={blocked ? OPEN_RUN_BLOCKS_RESTORE : 'Send edited message'}
								placement="top"
							>
								<IconButton
									variant="primary"
									size="md"
									type="submit"
									disabled={!canSend}
									class="active:scale-95"
									ariaLabel="Send edited message"
									data-testid="chat-message-edit-send"
								>
									<Icon name="arrow-up" size={16} />
								</IconButton>
							</Tooltip>
						{/if}
					</div>
				{/snippet}
			</ComposerShell>
		</form>
	{:else}
		{#if editable}
			<div
				class={[
					promptBoxClass,
					'prompt-clamp group/prompt bg-surface-50 border-surface-50-border text-fg-default hover:bg-surface-50-hover focus-visible:ring-button-primary/40 cursor-pointer focus-visible:ring-2 focus-visible:outline-none',
				]}
				data-message-kind="user"
				data-testid="chat-message-bubble-user"
				role="button"
				tabindex="0"
				aria-label={`Edit message: ${item.text}`}
				onclick={(event) => checkpointEdit.requestCheckpointEdit(item, event.target)}
				onkeydown={(event) => {
					if (event.key !== 'Enter' && event.key !== ' ') return;
					event.preventDefault();
					checkpointEdit.requestCheckpointEdit(item, event.target);
				}}
				use:clampPrompt
			>
				{@render promptBody()}
				{@render copyPromptButton()}
			</div>
		{:else}
			<div
				class={[
					promptBoxClass,
					'prompt-clamp group/prompt bg-surface-50 border-surface-50-border text-fg-default',
				]}
				data-message-kind="user"
				data-testid="chat-message-bubble-user"
				use:clampPrompt
			>
				{@render promptBody()}
				{@render copyPromptButton()}
			</div>
			{#if held}
				<ProviderConnectStrip workstreamId={transcript.workstreamId} {held} class="-mt-1.5" />
			{/if}
		{/if}
	{/if}
	<ChatPromptChips
		{text}
		contextFiles={item.contextFiles ?? []}
		attachments={item.attachments ?? []}
		elementReferences={item.elementReferences ?? []}
		onopenattachment={transcript.openAttachment}
	/>
</div>
