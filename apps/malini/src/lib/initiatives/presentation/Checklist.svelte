<script lang="ts">
	import { untrack } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { SvelteSet } from 'svelte/reactivity';
	import { INITIATIVE_TITLE_MAX_LENGTH } from '$contract/initiatives';
	import { ScrollableDiv } from '$hyper-ui/components/scrollable-div';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { motionOff } from '$hyper-ui/motion/motion-off';
	import { addInitiativeDependencyCommand } from '$lib/initiatives/application/commands/add-initiative-dependency.command';
	import { createInitiativeCommand } from '$lib/initiatives/application/commands/create-initiative.command';
	import { deleteInitiativeDependencyCommand } from '$lib/initiatives/application/commands/delete-initiative-dependency.command';
	import { deleteInitiativeCommand } from '$lib/initiatives/application/commands/delete-initiative.command';
	import { indentInitiativeCommand } from '$lib/initiatives/application/commands/indent-initiative.command';
	import { moveInitiativeDependencyCommand } from '$lib/initiatives/application/commands/move-initiative-dependency.command';
	import { moveInitiativeCommand } from '$lib/initiatives/application/commands/move-initiative.command';
	import { outdentInitiativeDependencyCommand } from '$lib/initiatives/application/commands/outdent-initiative-dependency.command';
	import { updateInitiativeDependencyCommand } from '$lib/initiatives/application/commands/update-initiative-dependency.command';
	import { updateInitiativeCommand } from '$lib/initiatives/application/commands/update-initiative.command';
	import {
		DRAFT_ID,
		checklistRows,
		dragBlocks,
		dropLine,
		dropTarget,
		foldAt,
		siblingIndex,
		subtreeSpan,
		withDraft,
		type Block,
		type ChecklistRow as Row,
		type Draft,
	} from '$lib/initiatives/domain/checklist';
	import type {
		Initiative,
		InitiativeDependency,
		StandingOf,
	} from '$lib/initiatives/domain/initiative';
	import {
		reorderIndex,
		reorderShift,
		settledOffset,
		type ReorderSlot,
	} from '$shared/shell/reorder';
	import { focusFromUser } from '$shared/shell/unclaimed-focus';
	import ChecklistRow from './ChecklistRow.svelte';

	interface Props {
		repositoryFullName: string;
		initiatives: readonly Initiative[];
		standingOf: StandingOf;
		dense?: boolean;
		class?: ClassValue;
		onstart: (initiative: Initiative, dependency: InitiativeDependency) => void;
	}

	type Drag = Readonly<{
		id: string;
		blocks: readonly Block[];
		slots: readonly ReorderSlot[];
		from: number;
		to: number;
		offset: number;
		phase: 'lifted' | 'settling' | 'dropped';
	}>;

	let {
		repositoryFullName,
		initiatives,
		standingOf,
		dense = false,
		class: className,
		onstart,
	}: Props = $props();

	const OVERSCAN = 8;
	const PATIENCE_MS = 460;
	const GLIDE = 'glide';
	const ADDING = 'adding';
	const GLIDE_MS = 420;
	const GLIDE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
	const REORDER_MS = 600;
	const SETTLE_MS = 150;
	const DRAG_THRESHOLD_PX = 4;
	const INDENT = 16;

	const ROW = $derived(dense ? 28 : 32);
	const FADE = $derived(dense ? 32 : 48);
	const GUTTER = $derived(dense ? 24 : 32);

	let viewport: HTMLDivElement | null = $state(null);
	let content: HTMLDivElement | null = $state(null);
	let scrollTop = $state(0);
	let height = $state(0);
	let draft: Draft | null = $state(null);
	let draftKey = $state(0);
	let focusId: string | null = $state(null);
	let drag: Drag | null = $state(null);
	let adding = $state('');

	const fresh = new SvelteSet<string>();
	const moving = new SvelteSet<string>();
	const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; row: Row }>();
	let positions = new Map<string, number>();
	let settled: ReadonlyMap<string, number> = $state.raw(new Map());
	let tops = new Map<string, number>();
	let focusBefore: Element | null = null;
	let seenFold: number | null = null;
	let committing = false;

	const rows = $derived(withDraft(checklistRows(initiatives, standingOf), draft));
	const fold = $derived(foldAt(rows));
	const folded = $derived(fold * ROW);
	const pinned = $derived.by(() => {
		const ids = [...fresh, ...moving, drag?.id, focusId, DRAFT_ID];
		return new Set(ids.filter((id): id is string => typeof id === 'string'));
	});
	const shown = $derived.by(() => {
		const first = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
		const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW) + OVERSCAN);
		const list = rows.slice(first, last).map((row, offset) => ({ row, index: first + offset }));
		for (const id of pinned) {
			const index = rows.findIndex((row) => row.id === id);
			const row = rows[index];
			if (row && (index < first || index >= last)) list.push({ row, index });
		}
		const rank = ({ row, index }: { row: Row; index: number }): number =>
			settled.get(row.id) ?? index;
		return list.sort((a, b) => rank(a) - rank(b));
	});

	$effect(() => {
		if (!viewport) return;
		const target = viewport;
		const observer = new ResizeObserver(() => (height = target.clientHeight));
		observer.observe(target);
		return () => observer.disconnect();
	});

	$effect(() => {
		const target = viewport;
		const at = fold;
		const top = folded;
		if (!target || height === 0) return;
		untrack(() => {
			if (seenFold === null) target.scrollTop = top;
			else if (at !== seenFold) {
				target.scrollTop = Math.max(0, target.scrollTop + (at - seenFold) * ROW);
			}
			seenFold = at;
		});
	});

	$effect.pre(() => {
		const next = new Map(rows.map((row, index) => [row.id, index]));
		untrack(() => {
			tops = rowTops();
			if (next.size !== positions.size) tops.delete(ADDING);
			if (!motionOff()) {
				for (const [id, index] of next) {
					const before = positions.get(id);
					if (before === undefined || before === index || id === DRAFT_ID) continue;
					moving.add(id);
					setTimeout(() => moving.delete(id), GLIDE_MS);
				}
			}
			positions = next;
		});
	});

	$effect(() => {
		void rows;
		return untrack(() => {
			if (drag?.phase === 'dropped') drag = null;
			else glide(tops);
			const order = positions;
			if (motionOff()) {
				settled = order;
				return undefined;
			}
			const timer = setTimeout(() => (settled = order), REORDER_MS);
			return () => clearTimeout(timer);
		});
	});

	$effect.pre(() => {
		void shown;
		focusBefore = document.activeElement;
	});

	$effect(() => {
		void shown;
		untrack(() => {
			const field = focusBefore;
			if (document.activeElement !== document.body || !(field instanceof HTMLElement)) return;
			if (field.isConnected && content?.contains(field)) focusFromUser(field);
		});
	});

	$effect(() => flush);

	function initiativeOf(row: Row): Initiative | undefined {
		return initiatives.find((initiative) => initiative.id === row.initiativeId);
	}

	function startOf(row: Row): (() => void) | null {
		if (row.dependencyId === null || row.done || row.locked) return null;
		const initiative = initiativeOf(row);
		const dependency = initiative?.dependencies.find(({ id }) => id === row.dependencyId);
		return initiative && dependency ? () => onstart(initiative, dependency) : null;
	}

	function labelOf(row: Row): string {
		if (row.id !== DRAFT_ID) return `Rename ${row.title}`;
		const parent = initiativeOf(row);
		return parent ? `New dependency of ${parent.title}` : 'New outcome';
	}

	function blockOf(index: number): number {
		return drag?.blocks.findIndex(({ at, span }) => index >= at && index < at + span) ?? -1;
	}

	function liftOf(index: number): number | null {
		return drag && blockOf(index) === drag.from ? drag.offset : null;
	}

	function shiftOf(index: number): number | null {
		const block = blockOf(index);
		if (!drag || block === -1 || block === drag.from) return null;
		return reorderShift(drag.slots, drag.from, drag.to, block);
	}

	function rowElements(): HTMLElement[] {
		return content ? [...content.querySelectorAll<HTMLElement>('[data-row]')] : [];
	}

	function rowTops(): Map<string, number> {
		return new Map(
			rowElements().map((element) => [
				element.dataset['row'] ?? '',
				element.getBoundingClientRect().top,
			]),
		);
	}

	function glide(before: ReadonlyMap<string, number>): void {
		if (before.size === 0 || motionOff()) return;
		const elements = rowElements();
		for (const element of elements) {
			for (const animation of element.getAnimations())
				if (animation.id === GLIDE) animation.cancel();
		}
		const moves = elements.flatMap((element) => {
			const from = before.get(element.dataset['row'] ?? '');
			const by = from === undefined ? 0 : from - element.getBoundingClientRect().top;
			return Math.abs(by) < 0.5 ? [] : [{ element, by }];
		});
		for (const { element, by } of moves) {
			const zIndex = by > 0 ? 1 : 0;
			element.animate(
				[
					{ translate: `0 ${by}px`, zIndex },
					{ translate: '0 0', zIndex },
				],
				{ id: GLIDE, duration: GLIDE_MS, easing: GLIDE_EASE },
			);
		}
	}

	function tick(row: Row): void {
		if (row.id === DRAFT_ID || row.locked) return;
		const waiting = pending.get(row.id);
		if (waiting) {
			clearTimeout(waiting.timer);
			pending.delete(row.id);
			fresh.delete(row.id);
			return;
		}
		if (row.done || motionOff()) {
			void settle(row);
			return;
		}
		fresh.add(row.id);
		const timer = setTimeout(() => {
			pending.delete(row.id);
			void settle(row);
		}, PATIENCE_MS);
		pending.set(row.id, { timer, row });
	}

	function flush(): void {
		for (const { timer, row } of pending.values()) {
			clearTimeout(timer);
			void settle(row);
		}
		pending.clear();
	}

	async function settle(row: Row): Promise<void> {
		if (row.dependencyId === null) await updateInitiativeCommand(row.id, { done: !row.done });
		else await updateInitiativeDependencyCommand(row.id, { done: !row.done });
		fresh.delete(row.id);
	}

	function openDraft(next: Draft): void {
		draft = next;
		draftKey += 1;
		focusId = DRAFT_ID;
	}

	function draftAfter(row: Row): Draft {
		if (row.depth === 1) return { parentId: row.initiativeId, after: row.id };
		const index = rows.findIndex(({ id }) => id === row.id);
		return subtreeSpan(rows, index) > 1
			? { parentId: row.id, after: undefined }
			: { parentId: null, after: row.id };
	}

	async function commitDraft(title: string, more: boolean): Promise<void> {
		const pending = draft;
		if (!pending || committing) return;
		const text = title.trim();
		if (text === '') {
			draft = null;
			return;
		}
		committing = true;
		try {
			const id =
				pending.parentId === null
					? await createInitiativeCommand(repositoryFullName, text, pending.after)
					: await addInitiativeDependencyCommand(pending.parentId, text, pending.after);
			if (id === null) return;
			if (more) openDraft({ parentId: pending.parentId, after: id });
			else draft = null;
		} finally {
			committing = false;
		}
	}

	function rename(row: Row, value: string): void {
		const title = value.trim();
		if (title === '' || title === row.title) return;
		if (row.dependencyId === null) void updateInitiativeCommand(row.id, { title });
		else void updateInitiativeDependencyCommand(row.id, { title });
	}

	function remove(row: Row, index: number): void {
		focusId = rows[index - 1]?.id ?? null;
		if (row.dependencyId !== null) deleteInitiativeDependencyCommand(row.id);
		else if (subtreeSpan(rows, index) === 1) deleteInitiativeCommand(row.id);
	}

	function nest(row: Row, index: number, deeper: boolean): void {
		if (row.id === DRAFT_ID) {
			const above = rows[index - 1];
			if (deeper && row.depth === 0 && above) {
				draft = {
					parentId: above.initiativeId,
					after: above.depth === 1 ? above.id : undefined,
				};
			} else if (!deeper && row.depth === 1) {
				draft = { parentId: null, after: row.initiativeId };
			}
			return;
		}
		if (deeper && row.depth === 0 && index > fold && subtreeSpan(rows, index) === 1) {
			void indentInitiativeCommand(row.id);
		} else if (!deeper && row.depth === 1) {
			void outdentInitiativeDependencyCommand(row.id);
		}
	}

	function shift(row: Row, direction: -1 | 1): void {
		if (row.id === DRAFT_ID || row.done) return;
		const at = siblingIndex(rows, row.id);
		const siblings = rows.filter(
			(other) =>
				other.depth === row.depth && (row.depth === 0 || other.initiativeId === row.initiativeId),
		);
		const floor = siblings.filter((other) => other.done).length;
		const to = at + direction;
		if (to < floor || to >= siblings.length) return;
		focusId = row.id;
		if (row.dependencyId === null) void moveInitiativeCommand(row.id, to);
		else void moveInitiativeDependencyCommand(row.id, row.initiativeId, to);
	}

	function onRowKeydown(row: Row, index: number, event: KeyboardEvent, value: string): void {
		if (event.isComposing) return;
		const field = event.currentTarget;
		switch (event.key) {
			case 'Enter':
				event.preventDefault();
				if (event.metaKey || event.ctrlKey) tick(row);
				else if (row.id === DRAFT_ID) void commitDraft(value, true);
				else {
					rename(row, value);
					openDraft(draftAfter(row));
				}
				return;
			case 'Tab':
				event.preventDefault();
				nest(row, index, !event.shiftKey);
				return;
			case 'Backspace':
				if (value !== '') return;
				event.preventDefault();
				if (row.id === DRAFT_ID) {
					draft = null;
					focusId = rows[index - 1]?.id ?? null;
				} else remove(row, index);
				return;
			case 'ArrowUp':
			case 'ArrowDown': {
				event.preventDefault();
				const direction = event.key === 'ArrowUp' ? -1 : 1;
				if (event.altKey) shift(row, direction);
				else focusId = rows[index + direction]?.id ?? null;
				return;
			}
			case 'Escape':
				event.preventDefault();
				if (row.id === DRAFT_ID && value.trim() === '') {
					draft = null;
					focusId = rows[index - 1]?.id ?? null;
				} else if (field instanceof HTMLElement) field.blur();
				return;
			default:
				return;
		}
	}

	function onRowLeave(row: Row, value: string): void {
		if (!rows.includes(row)) return;
		if (row.id === DRAFT_ID) void commitDraft(value, false);
		else rename(row, value);
	}

	function lift(row: Row): Drag | null {
		const blocks = dragBlocks(rows, row.id);
		const at = rows.findIndex(({ id }) => id === row.id);
		const from = blocks.findIndex((block) => block.at === at);
		if (from === -1 || blocks.length < 2) return null;
		return {
			id: row.id,
			blocks,
			slots: blocks.map(({ at: start, span }) => ({
				start: start * ROW,
				end: (start + span) * ROW,
			})),
			from,
			to: from,
			offset: 0,
			phase: 'lifted',
		};
	}

	function onGrip(row: Row, event: PointerEvent): void {
		if (event.button !== 0 || drag || row.id === DRAFT_ID) return;
		event.preventDefault();
		const { pointerId, clientY: startY } = event;
		const track = (move: PointerEvent): void => {
			if (move.pointerId !== pointerId) return;
			const offset = move.clientY - startY;
			if (!drag) {
				if (Math.abs(offset) < DRAG_THRESHOLD_PX) return;
				const lifted = lift(row);
				if (!lifted) return disarm();
				drag = lifted;
			}
			if (drag.phase !== 'lifted') return;
			drag = { ...drag, offset, to: reorderIndex(drag.slots, drag.from, offset) };
		};
		const release = (end: PointerEvent): void => {
			if (end.pointerId !== pointerId) return;
			disarm();
			settleDrag(end.type === 'pointerup');
		};
		const cancel = (key: KeyboardEvent): void => {
			if (key.key !== 'Escape' || !drag) return;
			key.preventDefault();
			key.stopPropagation();
			settleDrag(false);
		};
		function disarm(): void {
			window.removeEventListener('pointermove', track);
			window.removeEventListener('pointerup', release);
			window.removeEventListener('pointercancel', release);
			window.removeEventListener('keydown', cancel, true);
		}
		window.addEventListener('pointermove', track);
		window.addEventListener('pointerup', release);
		window.addEventListener('pointercancel', release);
		window.addEventListener('keydown', cancel, true);
	}

	function settleDrag(commit: boolean): void {
		const current = drag;
		if (!current || current.phase !== 'lifted') return;
		const to = commit ? current.to : current.from;
		const offset = settledOffset(current.slots, current.from, to);
		drag = { ...current, to, offset, phase: 'settling' };
		setTimeout(
			() => void drop(current.id, dropLine(current.blocks, current.from, to)),
			motionOff() ? 0 : SETTLE_MS,
		);
	}

	async function drop(id: string, line: number | null): Promise<void> {
		const target = line === null ? null : dropTarget(rows, id, line);
		if (!drag || !target) {
			drag = null;
			return;
		}
		drag = { ...drag, phase: 'dropped' };
		if (target.kind === 'outcome') await moveInitiativeCommand(id, target.index);
		else await moveInitiativeDependencyCommand(id, target.initiativeId, target.index);
		drag = null;
	}

	function onAddKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		const title = adding.trim();
		if (title === '') return;
		void (async () => {
			if ((await createInitiativeCommand(repositoryFullName, title)) !== null) adding = '';
		})();
	}
</script>

<svelte:window onpagehide={flush} />

<div class={['fade h-full min-h-0', className]} style:--fade={`${FADE}px`}>
	<ScrollableDiv
		class="h-full"
		bind:viewportRef={viewport}
		onscroll={(event) => (scrollTop = event.currentTarget.scrollTop)}
	>
		<div
			bind:this={content}
			class={dense ? 'pb-2' : 'pb-24'}
			style:padding-top={`${FADE - 8}px`}
			style:min-height={`${folded + height}px`}
		>
			<div
				class={['relative', drag && 'cursor-grabbing select-none']}
				style:height={`${rows.length * ROW}px`}
			>
				{#each shown as { row, index } (row.id === DRAFT_ID ? `${DRAFT_ID}:${draftKey}` : row.id)}
					<ChecklistRow
						{row}
						{index}
						rowHeight={ROW}
						gutter={GUTTER}
						indent={INDENT}
						{dense}
						fresh={fresh.has(row.id)}
						lift={liftOf(index)}
						shift={shiftOf(index)}
						settling={drag !== null && drag.phase !== 'lifted'}
						focused={focusId === row.id}
						label={labelOf(row)}
						placeholder={row.depth === 0 ? 'Name an outcome' : 'Name a dependency'}
						ontick={() => tick(row)}
						onkeydown={(event, value) => onRowKeydown(row, index, event, value)}
						onleave={(value) => onRowLeave(row, value)}
						ongrip={(event) => onGrip(row, event)}
						onfocused={() => (focusId = null)}
						onstart={startOf(row)}
					/>
				{/each}
			</div>
			<div class="flex items-center gap-2" style:height={`${ROW}px`} data-row={ADDING}>
				<div class="shrink-0" style:width={`${GUTTER}px`}></div>
				<span class="grid size-5 shrink-0 place-items-center" aria-hidden="true">
					<span
						class={[
							'border-button-secondary-border border-[1.5px] border-dashed',
							dense ? 'size-3.5 rounded-[4px]' : 'size-4 rounded-[5px]',
						]}
					></span>
				</span>
				<TextInput
					bind:value={adding}
					bare
					ariaLabel="Name an outcome"
					placeholder="Name an outcome"
					maxlength={INITIATIVE_TITLE_MAX_LENGTH}
					autocomplete="off"
					class="min-w-0 flex-1"
					inputClass={dense ? 'text-xs' : 'text-[15px] font-medium'}
					onkeydown={onAddKeydown}
				/>
			</div>
		</div>
	</ScrollableDiv>
</div>

<style>
	.fade {
		mask-image: linear-gradient(to bottom, transparent, black var(--fade));
	}
</style>
