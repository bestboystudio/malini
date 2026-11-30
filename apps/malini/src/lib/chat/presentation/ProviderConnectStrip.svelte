<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import { Button } from '$hyper-ui/components/button';
	import { DownloadProgress } from '$hyper-ui/components/download-progress';
	import { Strip } from '$hyper-ui/components/strip';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { BusyIcon, Icon } from '$hyper-ui/icons';
	import { osQuery } from '$shared/os/os.api';
	import { drainPromptQueueCommand } from '$lib/chat/application/commands/drain-prompt-queue.command';
	import { withdrawHeldPromptCommand } from '$lib/chat/application/commands/withdraw-held-prompt.command';
	import type { QueuedPrompt } from '$lib/chat/domain/queued-prompt';
	import {
		cancelChatGptSignInCommand,
		cancelClaudeSignInCommand,
		chatGptSignInQuery,
		claudeCodeInstallQuery,
		claudeSignInQuery,
		installClaudeCodeCommand,
		modelAccessQuery,
		providerKeyUrl,
		saveProviderKeyCommand,
		signInToChatGptCommand,
		signInToClaudeCommand,
	} from '$shared/providers/providers.api';
	import { gitSetupQuery, installGitCommand } from '$shared/repositories/repositories.api';
	import { claimFocus, focusIsUnclaimed, overlayIsOpen } from '$shared/shell/unclaimed-focus';

	interface Props {
		workstreamId: string;
		held: QueuedPrompt;
		class?: ClassValue;
	}

	let { workstreamId, held, class: className }: Props = $props();

	let draft = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let strip = $state<HTMLDivElement | null>(null);
	let keyInput = $state<HTMLInputElement | null>(null);
	let primary = $state<HTMLAnchorElement | HTMLButtonElement | null>(null);

	const access = $derived(modelAccessQuery.data(held));
	const waitingForClaude = $derived(claudeSignInQuery.data !== 'idle');
	const waitingForChatGpt = $derived(chatGptSignInQuery.waiting);
	const waiting = $derived(
		(access.kind === 'claude-signed-out' && (waitingForClaude || busy)) ||
			(access.kind === 'chatgpt-signed-out' && waitingForChatGpt),
	);
	const missingTool = $derived(
		access.kind === 'claude-code-missing'
			? 'Claude Code'
			: access.kind === 'git-missing'
				? 'Git for Windows'
				: null,
	);
	const install = $derived(
		access.kind === 'claude-code-missing'
			? claudeCodeInstallQuery.data
			: access.kind === 'git-missing'
				? gitSetupQuery.data
				: null,
	);
	const hasDraft = $derived(draft.trim().length > 0);
	const keyUrl = $derived(access.kind === 'needs-key' ? providerKeyUrl(access.providerId) : null);

	$effect(() => {
		const target = access.kind === 'needs-key' ? keyInput : primary;
		if (target) queueMicrotask(() => claimFocus(target, undefined, focusIsFree));
	});

	function focusIsFree(): boolean {
		const active = document.activeElement;
		if (focusIsUnclaimed()) return true;
		return active?.closest('[data-testid="chat-composer-input"]')?.textContent?.trim() === '';
	}

	async function connect(attempt: () => Promise<boolean>): Promise<void> {
		if (busy) return;
		busy = true;
		error = null;
		try {
			if (await attempt()) drainPromptQueueCommand(workstreamId);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			busy = false;
		}
	}

	function connectWithKey(providerId: string): void {
		if (!hasDraft) return;
		void connect(async () => {
			await saveProviderKeyCommand(providerId, draft);
			return true;
		});
	}

	function cancel(): void {
		if (waitingForClaude) cancelClaudeSignInCommand();
		if (waitingForChatGpt) cancelChatGptSignInCommand();
		withdrawHeldPromptCommand(workstreamId, held);
	}

	function cancelSignIn(): void {
		if (access.kind === 'claude-signed-out') cancelClaudeSignInCommand();
		else cancelChatGptSignInCommand();
	}

	function onWindowKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || event.defaultPrevented || overlayIsOpen()) return;
		const active = document.activeElement;
		if (active && active !== document.body && !strip?.contains(active)) return;
		event.preventDefault();
		cancel();
	}

	function onKeyInputKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		if (access.kind === 'needs-key') connectWithKey(access.providerId);
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div
	bind:this={strip}
	class={['w-full', className]}
	data-testid="provider-connect-strip"
	data-access={access.kind}
>
	<Strip>
		{#if access.kind === 'needs-key'}
			<span class="text-fg-secondary flex shrink-0 items-center">
				<Icon name="key" size={12} />
			</span>
			<TextInput
				type="password"
				bare
				autocomplete="off"
				placeholder={`Paste your ${access.providerName} API key to run this`}
				ariaLabel={`${access.providerName} API key`}
				class="min-w-0 flex-1"
				inputClass="text-fg-default text-xs"
				disabled={busy}
				bind:value={draft}
				bind:element={keyInput}
				onkeydown={onKeyInputKeydown}
				data-testid="provider-connect-key"
			/>
			{#if keyUrl}
				<a
					href={keyUrl}
					target="_blank"
					rel="noreferrer"
					class="text-fg-tertiary hover:text-fg-secondary shrink-0 underline-offset-2 hover:underline"
				>
					Get a key
				</a>
			{/if}
		{:else if waiting}
			<span class="text-fg-secondary flex min-w-0 items-center gap-1.5" role="status">
				<BusyIcon size={12} />
				<span class="truncate">Continue in your browser</span>
			</span>
		{:else if install?.kind === 'installing'}
			<span class="text-fg-secondary flex min-w-0 items-center gap-1.5" role="status">
				<BusyIcon size={12} />
				<span class="truncate">
					Installing {missingTool}.
					<span class="text-fg-tertiary">Your prompt sends once it is in</span>
				</span>
			</span>
			{#if install.progress}
				<DownloadProgress
					class="min-w-32 flex-1"
					received={install.progress.received}
					total={install.progress.total}
					ariaLabel={`${missingTool} download`}
				/>
			{/if}
		{:else if install?.kind === 'failed'}
			<span class="text-fg-secondary flex min-w-0 items-center gap-1.5" role="alert">
				<Icon name="warning" size={12} />
				<span class="min-w-0 break-words">{install.message}</span>
			</span>
		{:else}
			<span class="text-fg-secondary flex min-w-0 items-center gap-1.5">
				<Icon name={missingTool ? 'warning' : 'lock'} size={12} />
				<span class="truncate">
					{#if access.kind === 'claude-signed-out'}
						Sign in to Claude Code to run this
					{:else if access.kind === 'chatgpt-signed-out'}
						Sign in to ChatGPT to run this
					{:else if access.kind === 'chatgpt-model-missing'}
						Not on your ChatGPT plan
					{:else if missingTool}
						{missingTool} is not on this {osQuery.data.machine}
					{/if}
				</span>
			</span>
		{/if}

		<div class="ml-auto flex shrink-0 items-center gap-1">
			{#if waiting}
				<Button variant="ghost" size="sm" onclick={cancelSignIn}>Cancel sign-in</Button>
			{:else}
				<Button variant="ghost" size="sm" onclick={cancel} data-testid="provider-connect-cancel">
					Cancel
				</Button>
				{#if access.kind === 'needs-key'}
					{@const providerId = access.providerId}
					<Button
						variant="primary"
						size="sm"
						disabled={!hasDraft}
						loading={busy}
						onclick={() => connectWithKey(providerId)}
						data-testid="provider-connect-submit"
					>
						Connect
					</Button>
				{:else if access.kind === 'claude-signed-out'}
					<Button
						variant="primary"
						size="sm"
						bind:element={primary}
						onclick={() => void connect(signInToClaudeCommand)}
						data-testid="provider-connect-sign-in"
					>
						Sign in with Claude
					</Button>
				{:else if access.kind === 'chatgpt-signed-out'}
					<Button
						variant="primary"
						size="sm"
						bind:element={primary}
						onclick={() => void connect(signInToChatGptCommand)}
						data-testid="provider-connect-sign-in"
					>
						Continue with ChatGPT
					</Button>
				{:else if missingTool && install?.kind !== 'installing'}
					<Button
						variant="primary"
						size="sm"
						bind:element={primary}
						onclick={access.kind === 'git-missing' ? installGitCommand : installClaudeCodeCommand}
						data-testid="provider-connect-install"
					>
						{install?.kind === 'failed' ? 'Try again' : 'Install'}
					</Button>
				{/if}
			{/if}
		</div>
	</Strip>

	{#if error}
		<p
			class="text-error-content mt-1.5 px-6 text-xs"
			role="alert"
			data-testid="provider-connect-error"
		>
			{error}
		</p>
	{/if}
</div>
