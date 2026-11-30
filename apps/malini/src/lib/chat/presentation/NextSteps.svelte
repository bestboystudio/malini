<script lang="ts">
	import { osQuery } from '$shared/os/os.api';
	import { Button } from '$hyper-ui/components/button';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { Icon } from '$hyper-ui/icons';
	import type { FileMentionTarget } from '$shared/markdown/file-mention-links';
	import { commandKeyHeld } from '$shared/shell/command-key.svelte';
	import NextStepText from './NextStepText.svelte';

	interface Props {
		steps: readonly string[];
		onsend?: ((step: string) => void) | undefined;
		onfork?: ((step: string) => void) | undefined;
		onscratchpad?: ((step: string) => void) | undefined;
		onopenfile?: ((target: FileMentionTarget, mention: HTMLElement) => void) | undefined;
		canopenfile?: ((path: string) => boolean) | undefined;
		quiet?: boolean;
	}

	let {
		steps,
		onsend,
		onfork,
		onscratchpad,
		onopenfile,
		canopenfile,
		quiet = false,
	}: Props = $props();

	let handled = $state<Readonly<Record<number, string>>>({});
	let shipWidth = $state(0);
	let forkWidth = $state(0);

	const forking = $derived(onfork !== undefined && commandKeyHeld());
	const labelWidth = $derived(forking ? forkWidth : shipWidth);

	function mark(index: number, outcome: string): void {
		handled = { ...handled, [index]: outcome };
	}

	function ship(index: number, step: string, event: MouseEvent): void {
		if (osQuery.data.primaryHeld(event) && onfork) {
			onfork(step);
			mark(index, 'Shipped in a new chat');
			return;
		}
		onsend?.(step);
		mark(index, 'Sent');
	}
</script>

<section class="flex flex-col gap-1.5 py-2 pr-2 pl-[15px]" aria-label="Next steps">
	{#each steps as step, index (index)}
		<div class="flex min-h-6 items-center gap-2 text-xs leading-5">
			<Tooltip
				content="Next step"
				placement="left"
				class="text-brand-foreground h-5 w-3.5 shrink-0 items-center justify-center"
			>
				<Icon name="chevrons-right" size={14} ariaLabel="Next step" />
			</Tooltip>
			<NextStepText text={step} {onopenfile} {canopenfile} />
			{#if handled[index]}
				<span class="text-2xs text-fg-tertiary flex h-6 shrink-0 items-center gap-1">
					<Icon name="check" size={12} />
					{handled[index]}
				</span>
			{:else}
				<span class="flex shrink-0 items-center gap-1">
					{#if onscratchpad}
						<Button
							variant="ghost"
							size="sm"
							onclick={() => {
								onscratchpad(step);
								mark(index, 'In the scratchpad');
							}}
						>
							{#snippet leading()}<Icon name="note" size={12} />{/snippet}
							Note it
						</Button>
					{/if}
					{#if onsend}
						<Tooltip
							content={`Hold ${osQuery.data.primaryKey} to slice, fork and ship it in a new chat`}
							placement="top"
							suppressed={!onfork || forking}
						>
							<Button
								variant={quiet ? 'secondary' : 'primary'}
								size="sm"
								ariaLabel={forking ? 'Slice, fork, ship' : 'Ship'}
								onclick={(event) => ship(index, step, event)}
							>
								{#snippet leading()}
									<span class="swap" aria-hidden="true">
										<span class="face" data-shown={!forking}><Icon name="send" size={12} /></span>
										<span class="face" data-shown={forking}><Icon name="branch" size={12} /></span>
									</span>
								{/snippet}
								<span
									class="swap swap-label"
									style:width={labelWidth > 0 ? `${labelWidth}px` : undefined}
									aria-hidden="true"
								>
									<span class="face" data-shown={!forking} bind:offsetWidth={shipWidth}>Ship</span>
									<span class="face" data-shown={forking} bind:offsetWidth={forkWidth}>
										Slice, fork, ship
									</span>
								</span>
							</Button>
						</Tooltip>
					{/if}
				</span>
			{/if}
		</div>
	{/each}
</section>

<style>
	.swap {
		display: inline-grid;
		justify-content: start;
		justify-items: start;
		align-items: center;
	}

	.swap > .face {
		grid-area: 1 / 1;
		white-space: nowrap;
		transition:
			opacity 180ms var(--ease-out),
			filter 180ms var(--ease-out),
			translate 180ms var(--ease-out);
	}

	.swap > .face[data-shown='false'] {
		opacity: 0;
		filter: blur(2px);
		translate: 0 2px;
	}

	.swap-label {
		overflow: hidden;
		transition: width 240ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	@media (prefers-reduced-motion: reduce) {
		.swap > .face,
		.swap-label {
			transition: none;
		}
	}
</style>
