<script lang="ts">
	import { untrack } from 'svelte';
	import { INITIATIVE_TITLE_MAX_LENGTH } from '$contract/initiatives';
	import { Button } from '$hyper-ui/components/button';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { Icon } from '$hyper-ui/icons';
	import { DRAFT_ID, type ChecklistRow } from '$lib/initiatives/domain/checklist';
	import { focusFromUser } from '$shared/shell/unclaimed-focus';
	import Check from './Check.svelte';

	interface Props {
		row: ChecklistRow;
		index: number;
		rowHeight: number;
		gutter: number;
		indent: number;
		dense: boolean;
		fresh: boolean;
		moving: boolean;
		lift: number | null;
		shift: number | null;
		settling: boolean;
		focused: boolean;
		label: string;
		placeholder: string;
		ontick: () => void;
		onkeydown: (event: KeyboardEvent, value: string) => void;
		onleave: (value: string) => void;
		ongrip: (event: PointerEvent) => void;
		onfocused: () => void;
		onstart: (() => void) | null;
	}

	let {
		row,
		index,
		rowHeight,
		gutter,
		indent,
		dense,
		fresh,
		moving,
		lift,
		shift,
		settling,
		focused,
		label,
		placeholder,
		ontick,
		onkeydown,
		onleave,
		ongrip,
		onfocused,
		onstart,
	}: Props = $props();

	let value: string = $state(untrack(() => row.title));
	let editing = false;

	const draft = $derived(row.id === DRAFT_ID);
	const reveal = 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100';
	const type = $derived([
		dense ? 'text-xs' : row.depth === 0 ? 'text-[15px]' : 'text-sm',
		row.depth === 0 && 'font-medium',
	]);

	$effect.pre(() => {
		const title = row.title;
		untrack(() => {
			if (!editing) value = title;
		});
	});

	function grab(field: HTMLElement): void {
		focusFromUser(field);
		field.scrollIntoView({ block: 'nearest' });
		onfocused();
	}

	function leave(): void {
		editing = false;
		if (!draft && value.trim() === '') value = row.title;
		onleave(value);
	}
</script>

<div
	class={[
		'group absolute inset-x-0 top-0 flex items-center gap-2 rounded-md pr-1.5',
		lift === null ? 'hover:bg-surface-root-hover' : 'bg-surface-root z-10 shadow-md',
		moving && 'glide',
		(shift !== null || (lift !== null && settling)) && 'shift',
	]}
	style:height={`${rowHeight}px`}
	style:transform={`translateY(${index * rowHeight + (lift ?? shift ?? 0)}px)`}
	style:padding-left={`${row.depth * indent}px`}
>
	<div class="grid shrink-0 place-items-center" style:width={`${gutter}px`}>
		{#if !draft && !row.done}
			<Button
				bare
				iconOnly
				ariaLabel={`Move ${row.title}`}
				tabindex={-1}
				class={[
					'text-fg-quaternary grid cursor-grab touch-none place-items-center rounded-md active:cursor-grabbing',
					dense ? 'size-5' : 'size-6',
					reveal,
				]}
				onpointerdown={ongrip}
			>
				<Icon name="grip" size={14} />
			</Button>
		{/if}
	</div>
	<Check
		label={draft ? placeholder : row.title}
		done={row.done}
		mixed={row.mixed}
		{fresh}
		locked={draft || row.locked}
		small={dense || row.depth === 1}
		onchange={ontick}
	/>
	<div class="relative flex min-w-0 flex-1 items-center">
		<TextInput
			bind:value
			bare
			ariaLabel={label}
			placeholder={draft ? placeholder : ''}
			maxlength={INITIATIVE_TITLE_MAX_LENGTH}
			autocomplete="off"
			class="min-w-0 flex-1"
			inputClass={['truncate', type, (row.done || fresh) && 'opacity-50']}
			onkeydown={(event) => onkeydown(event, value)}
			onfocus={() => (editing = true)}
			onblur={leave}
			{@attach focused ? grab : undefined}
		/>
		{#if row.done || fresh}
			<span
				aria-hidden="true"
				class={[
					'strike pointer-events-none absolute inset-y-0 left-0 flex max-w-full items-center select-none',
					type,
				]}
				data-fresh={fresh ? 'true' : undefined}
			>
				<span class="truncate">
					{value}
				</span>
			</span>
		{/if}
	</div>
	{#if onstart}
		<IconButton
			bare
			ariaLabel="Start workstream"
			class={[
				'text-fg-tertiary hover:text-fg-default focus-visible:ring-border-default/50 ml-1 grid shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2',
				dense ? 'size-5' : 'size-6',
				reveal,
			]}
			onclick={onstart}
		>
			<Icon name="send" size={dense ? 12 : 14} />
		</IconButton>
	{/if}
</div>

<style>
	.glide {
		transition: transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	.shift {
		transition: transform 150ms ease-out;
	}

	.strike > span {
		-webkit-text-fill-color: transparent;
		text-decoration: underline 1px color-mix(in oklab, var(--color-fg-default) 40%, transparent);
		text-decoration-skip-ink: none;
		text-underline-offset: -0.5ex;
	}

	.strike[data-fresh] {
		animation: draw 460ms cubic-bezier(0.32, 0.72, 0, 1) 80ms both;
	}

	@keyframes draw {
		from {
			clip-path: inset(0 100% 0 0);
		}

		to {
			clip-path: inset(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.shift {
			transition: none;
		}

		.strike[data-fresh] {
			animation: none;
		}
	}
</style>
