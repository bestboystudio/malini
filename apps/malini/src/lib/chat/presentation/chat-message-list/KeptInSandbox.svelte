<script lang="ts">
	import { Button } from '$hyper-ui/components/button';
	import { Icon } from '$hyper-ui/icons';
	import { runShellCommandCommand } from '$lib/chat/application/commands/run-shell-command.command';
	import { shellRunsQuery } from '$lib/chat/application/queries/shell-runs.query.svelte';
	import type { RunGroup } from '../render-state';
	import ShellRunCard from '../ShellRunCard.svelte';
	import { keptCommands } from './tool-row-model';
	import { transcriptContext } from './transcript-context';

	interface Props {
		run: RunGroup;
	}

	let { run }: Props = $props();

	const transcript = transcriptContext();
	const kept = $derived(
		keptCommands(transcript.timelines.timelineItems(run)).map(({ command, toolCallId }) => ({
			command,
			message: transcript.timelineKey(run, toolCallId),
		})),
	);

	function runOutside(command: string, message: string): void {
		runShellCommandCommand({
			workstreamId: transcript.workstreamId,
			sessionId: transcript.sessionId,
			anchor: { message, block: 0 },
			command,
			language: 'bash',
		});
	}
</script>

{#if kept.length > 0}
	<section
		class="bg-surface-50 border-surface-50-border w-full overflow-hidden rounded-xl border-[0.5px] text-xs"
		aria-label="Kept in the sandbox"
		data-testid="kept-in-sandbox"
	>
		<div class="flex h-9 items-center gap-2 px-3">
			<Icon name="cube" size={14} class="text-fg-tertiary shrink-0" />
			<span class="text-fg-default shrink-0">Kept in the sandbox</span>
			<span class="text-fg-tertiary min-w-0 truncate">
				Run it outside when you want the full result
			</span>
		</div>
		<ul class="flex flex-col">
			{#each kept as { command, message } (message)}
				{@const shellRun = shellRunsQuery.data(message).get(0)}
				<li class="border-surface-50-border border-t-[0.5px]">
					<div class="flex min-h-9 items-center gap-2.5 py-1 pr-1.5 pl-[34px]">
						<code
							class="text-fg-secondary min-w-0 flex-1 font-mono text-xs break-words whitespace-pre-wrap select-text"
						>
							{command}
						</code>
						{#if !shellRun}
							<Button
								variant="secondary"
								size="xs"
								class="shrink-0"
								ariaLabel={`Run ${command} outside the sandbox`}
								onclick={() => runOutside(command, message)}
							>
								Run outside
							</Button>
						{/if}
					</div>
					{#if shellRun}
						<ShellRunCard run={shellRun} />
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
