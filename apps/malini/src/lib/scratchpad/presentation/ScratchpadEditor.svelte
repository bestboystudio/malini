<script lang="ts">
	import { Editor } from '@tiptap/core';
	import type { ResolvedPos } from '@tiptap/pm/model';
	import { TextSelection } from '@tiptap/pm/state';
	import type { EditorView } from '@tiptap/pm/view';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { DropdownItem } from '$hyper-ui/components/dropdown';
	import { DropdownLayer } from '$hyper-ui/components/dropdown-layer';
	import { EnterShortcut } from '$hyper-ui/components/enter-shortcut';
	import { IconButton } from '$hyper-ui/components/icon-button';
	import { Tooltip } from '$hyper-ui/components/tooltip';
	import { Icon } from '$hyper-ui/icons';
	import type { ScratchpadStart } from '$lib/scratchpad/domain/scratchpad';
	import StateBlock from '$shared/errors/StateBlock.svelte';
	import {
		isBlankScratchpad,
		readScratchpadDocument,
	} from './scratchpad-editor/scratchpad-document';
	import { scratchpadExtensions } from './scratchpad-editor/scratchpad-extensions';
	import {
		noteAt,
		scratchpadNotes,
		type ScratchpadNote,
	} from './scratchpad-editor/scratchpad-notes';
	import {
		insertSlashBlock,
		matchingBlocks,
		slashRange,
		type SlashBlock,
		type SlashRange,
	} from './scratchpad-editor/slash-menu';

	interface Props {
		content: string | null;
		label: string;
		placeholder?: string;
		compact?: boolean;
		spot?: number | null;
		onchange: (content: string, blank: boolean) => void;
		onstart: ((start: ScratchpadStart) => void) | null;
		onspot?: (pos: number) => void;
	}

	type GutterRow = ScratchpadNote & Readonly<{ top: number; height: number; lineHeight: number }>;

	const PLACEHOLDER = 'Jot down an idea. Command Return turns it into a workstream.';
	const START_LABEL = 'Move into a new workstream';
	const HOVER_SLACK_PX = 12;

	let {
		content,
		label,
		placeholder,
		compact = false,
		spot = null,
		onchange,
		onstart,
		onspot,
	}: Props = $props();

	const opened = readScratchpadDocument(untrack(() => content));
	const uid = $props.id();

	let surface: HTMLDivElement | null = $state(null);
	let host: HTMLDivElement | null = $state(null);
	let rows = $state.raw<readonly GutterRow[]>([]);
	let hoveredPos = $state<number | null>(null);
	let empty = $state(false);
	let slash = $state.raw<SlashRange | null>(null);
	let slashAnchor: HTMLSpanElement | null = $state(null);
	let caretBox = $state({ top: 0, left: 0, height: 0 });
	let activeBlock = $state(0);
	let dismissedAt: number | null = null;
	let editor: Editor | null = null;
	let resizeObserver: ResizeObserver | null = null;
	let scrollParent: HTMLElement | null = null;
	let shown = untrack(() => content);

	const blocks = $derived(slash === null ? [] : matchingBlocks(slash.query));
	const active = $derived(Math.min(activeBlock, Math.max(0, blocks.length - 1)));
	const menuOpen = $derived(blocks.length > 0);

	onMount(() => {
		if (!host || opened.kind === 'unreadable') return;
		editor = new Editor({
			element: host,
			extensions: scratchpadExtensions(),
			content: opened.json,
			autofocus:
				opened.json === null && untrack(() => onstart !== null && !compact) ? 'end' : false,
			editorProps: {
				attributes: {
					class: 'scratchpad-editor text-fg-default outline-none select-text',
					role: 'textbox',
					'aria-multiline': 'true',
					'aria-label': label,
					'aria-placeholder': untrack(() => placeholder) ?? PLACEHOLDER,
					'data-testid': 'scratchpad-editor',
				},
				handleKeyDown: (view, event) =>
					onSlashKey(event) || (isStartShortcut(event) && startAtCaret(view)),
			},
			onCreate: ({ editor: created }) => (empty = isBlankScratchpad(created.state.doc)),
			onUpdate: ({ editor: updated }) => {
				empty = isBlankScratchpad(updated.state.doc);
				shown = JSON.stringify(updated.getJSON());
				onchange(shown, empty);
			},
			onTransaction: ({ transaction }) => {
				if (transaction.docChanged) measure();
				trackSlash();
			},
			onSelectionUpdate: ({ editor: updated }) => {
				if (updated.isFocused) onspot?.(updated.state.selection.head);
			},
			onBlur: () => dismissSlash(),
		});
		resizeObserver = new ResizeObserver(measure);
		resizeObserver.observe(editor.view.dom);
		measure();
		scrollParent = scrollParentOf(host);
		scrollParent?.addEventListener('scrollend', onScroll);
		const remembered = untrack(() => spot);
		if (remembered !== null) requestAnimationFrame(() => showSpot(remembered));
	});

	$effect(() => {
		const next = content;
		if (!editor || next === shown || (next === null && empty)) return;
		const changed = readScratchpadDocument(next);
		if (changed.kind === 'unreadable') return;
		shown = next;
		const caret = editor.state.selection.from;
		editor.commands.setContent(changed.json ?? '', { emitUpdate: false });
		const { doc, tr } = editor.state;
		editor.view.dispatch(
			tr.setSelection(TextSelection.near(doc.resolve(Math.min(caret, doc.content.size)))),
		);
		empty = isBlankScratchpad(editor.state.doc);
	});

	$effect(() => {
		const dom = editor?.view.dom;
		const block = menuOpen ? blocks[active] : undefined;
		if (!dom) return;
		if (block) dom.setAttribute('aria-activedescendant', `${uid}-${block.id}`);
		else dom.removeAttribute('aria-activedescendant');
	});

	onDestroy(() => {
		resizeObserver?.disconnect();
		scrollParent?.removeEventListener('scrollend', onScroll);
		editor?.destroy();
		editor = null;
	});

	function scrollParentOf(element: HTMLElement): HTMLElement | null {
		for (let node = element.parentElement; node; node = node.parentElement) {
			const { overflowY } = getComputedStyle(node);
			if (overflowY === 'auto' || overflowY === 'scroll') return node;
		}
		return null;
	}

	function showSpot(pos: number): void {
		if (!editor || !scrollParent) return;
		const { doc } = editor.state;
		const resolved = doc.resolve(Math.min(pos, doc.content.size));
		const index = Math.min(resolved.index(0), doc.childCount - 1);
		const block = editor.view.nodeDOM(resolved.posAtIndex(index, 0));
		if (!(block instanceof HTMLElement)) return;
		const frame = scrollParent.getBoundingClientRect();
		const box = block.getBoundingClientRect();
		const scale = frame.height / scrollParent.offsetHeight;
		scrollParent.scrollTop += (box.top - frame.top - (frame.height - box.height) / 2) / scale;
	}

	function onScroll(): void {
		if (!editor || !scrollParent) return;
		const box = editor.view.dom.getBoundingClientRect();
		const frame = scrollParent.getBoundingClientRect();
		const top = Math.max(box.top, frame.top);
		const bottom = Math.min(box.bottom, frame.bottom);
		if (bottom <= top) return;
		const found = editor.view.posAtCoords({ left: box.left + 1, top: (top + bottom) / 2 });
		if (found) onspot?.(found.pos);
	}

	function start(pos: number): void {
		if (!editor || !onstart) return;
		const note = noteAt(editor.state.doc.resolve(pos + 1));
		if (!note || note.prompt.length === 0) return;
		onstart({ prompt: note.prompt, onStarted: () => cut(note) });
	}

	function cut(note: ScratchpadNote): void {
		editor?.view.dispatch(editor.state.tr.delete(note.from, note.to));
	}

	function startAtCaret(view: EditorView): boolean {
		const note = noteAt(caret(view));
		if (!note || !onstart) return false;
		start(note.pos);
		return true;
	}

	function caret(view: EditorView): ResolvedPos {
		const selection = view.dom.ownerDocument.getSelection();
		const anchor = selection?.anchorNode;
		if (!selection || !anchor || !view.dom.contains(anchor)) return view.state.selection.$from;
		return view.state.doc.resolve(view.posAtDOM(anchor, selection.anchorOffset));
	}

	function isStartShortcut(event: KeyboardEvent): boolean {
		return (
			event.key === 'Enter' &&
			(event.metaKey || event.ctrlKey) &&
			!event.shiftKey &&
			!event.altKey &&
			!event.isComposing
		);
	}

	function trackSlash(): void {
		if (!editor || !surface) return;
		const range = slashRange(editor.state);
		if (range === null) dismissedAt = null;
		if (range === null || range.from === dismissedAt) {
			slash = null;
			return;
		}
		if (range.from !== slash?.from || range.query !== slash.query) activeBlock = 0;
		const coords = editor.view.coordsAtPos(range.from);
		const origin = surface.getBoundingClientRect();
		caretBox = {
			top: coords.top - origin.top,
			left: coords.left - origin.left,
			height: coords.bottom - coords.top,
		};
		slash = range;
	}

	function onSlashKey(event: KeyboardEvent): boolean {
		if (!menuOpen || event.isComposing) return false;
		if (event.key === 'ArrowDown') {
			activeBlock = (active + 1) % blocks.length;
			return true;
		}
		if (event.key === 'ArrowUp') {
			activeBlock = (active + blocks.length - 1) % blocks.length;
			return true;
		}
		if (event.key === 'Enter' || event.key === 'Tab') {
			const block = blocks[active];
			if (block) pickBlock(block);
			return true;
		}
		if (event.key === 'Escape') {
			event.stopPropagation();
			dismissSlash();
			return true;
		}
		return false;
	}

	function pickBlock(block: SlashBlock): void {
		if (!editor || !slash) return;
		insertSlashBlock(editor, slash, block);
	}

	function dismissSlash(): void {
		if (slash === null) return;
		dismissedAt = slash.from;
		slash = null;
	}

	function measure(): void {
		if (!editor || !surface) return;
		const view = editor.view;
		const origin = surface.getBoundingClientRect();
		rows = scratchpadNotes(editor.state.doc).flatMap((note) => {
			const element = view.nodeDOM(note.pos);
			if (!(element instanceof HTMLElement)) return [];
			const box = element.getBoundingClientRect();
			const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
			return [
				{
					...note,
					top: box.top - origin.top,
					height: box.height,
					lineHeight: Number.isFinite(lineHeight) ? lineHeight : box.height,
				},
			];
		});
	}

	function onPointerMove(event: PointerEvent): void {
		if (!surface) return;
		const y = event.clientY - surface.getBoundingClientRect().top;
		hoveredPos = null;
		for (const row of rows) {
			if (row.top > y) break;
			if (y < row.top + row.height + HOVER_SLACK_PX) hoveredPos = row.pos;
		}
	}
</script>

{#if opened.kind === 'unreadable'}
	<StateBlock
		layout="inline"
		live="alert"
		tone="critical"
		heading="This scratchpad could not be read"
		detail="It was saved in a shape this version of Malini does not know, so it stays untouched."
		remedy="Update Malini, then open it again."
		testId="scratchpad-unreadable"
	>
		{#snippet icon()}
			<Icon name="alert" size={14} />
		{/snippet}
	</StateBlock>
{/if}

<div
	bind:this={surface}
	class={['relative', opened.kind === 'unreadable' && 'hidden']}
	role="presentation"
	onpointermove={onPointerMove}
	onpointerleave={() => (hoveredPos = null)}
>
	{#if empty}
		<p class="scratchpad-hint pointer-events-none absolute inset-x-0 top-0" aria-hidden="true">
			{#if placeholder}
				{placeholder}
			{:else}
				Jot down an idea. <EnterShortcut mod size={14} /> turns it into a workstream.
			{/if}
		</p>
	{/if}
	<div bind:this={host} class={['scratchpad-host', compact && 'scratchpad-host-compact']}></div>
	<span
		bind:this={slashAnchor}
		class="pointer-events-none absolute w-px"
		style:top={`${caretBox.top}px`}
		style:left={`${caretBox.left}px`}
		style:height={`${caretBox.height}px`}
		aria-hidden="true"
	></span>
	<DropdownLayer
		open={menuOpen}
		anchor={slashAnchor}
		onclose={dismissSlash}
		side="bottom"
		align="start"
		offset={6}
		role={null}
		keyboardNavigation={false}
		closeOnEscape={false}
		restoreFocusToAnchor={false}
		backdrop={false}
		panelClass="border-surface-elevated-border bg-surface-elevated w-56 rounded-xl border-[0.5px] p-1.5"
		testId="scratchpad-slash-menu"
		owner="scratchpad"
	>
		<div role="listbox" aria-label="Insert a block" class="space-y-0.5">
			{#each blocks as block, index (block.id)}
				<DropdownItem
					id={`${uid}-${block.id}`}
					role="option"
					aria-selected={index === active}
					selected={index === active}
					focusOnHover={false}
					highlightOnHover={false}
					class="gap-2.5"
					onmousedown={(event) => event.preventDefault()}
					onpointermove={(event) => {
						if (event.movementX !== 0 || event.movementY !== 0) activeBlock = index;
					}}
					onclick={() => pickBlock(block)}
				>
					<Icon name={block.icon} class="text-fg-tertiary shrink-0" size={15} />
					<span class="min-w-0 flex-1 truncate">{block.label}</span>
					<kbd class="text-2xs text-fg-tertiary font-mono">{block.shortcut}</kbd>
				</DropdownItem>
			{/each}
		</div>
	</DropdownLayer>
	<div class={['absolute inset-y-0', compact ? '-left-7 w-7' : '-left-9 w-9']}>
		{#each rows as row (row.pos)}
			{#if onstart && row.pos === hoveredPos && row.prompt.length > 0}
				<div
					class="absolute left-0 flex w-7 items-center justify-center"
					style:top={`${row.top}px`}
					style:height={`${row.lineHeight}px`}
				>
					<Tooltip content={startHint} placement="left">
						<IconButton
							variant="ghost"
							size="sm"
							ariaLabel={START_LABEL}
							ariaKeyshortcuts="Meta+Enter"
							data-testid="scratchpad-start-workstream"
							onclick={() => start(row.pos)}
						>
							<Icon name="send" size={14} />
						</IconButton>
					</Tooltip>
				</div>
			{/if}
		{/each}
	</div>
</div>

{#snippet startHint()}
	{START_LABEL} · <EnterShortcut mod />
{/snippet}

<style>
	.scratchpad-hint,
	.scratchpad-host :global(.scratchpad-editor) {
		font-family: 'Inter Variable', var(--font-sans);
		font-optical-sizing: auto;
		font-size: var(--text-sm);
		line-height: 1.5rem;
		text-rendering: optimizeLegibility;
		-webkit-font-smoothing: antialiased;
	}

	.scratchpad-hint {
		color: var(--color-fg-placeholder);
	}

	.scratchpad-host :global(.scratchpad-editor) {
		--scratchpad-well: color-mix(in srgb, var(--color-surface-100) 50%, var(--color-surface-50));
		color: var(--color-fg-default);
		min-height: 40vh;
		overflow-wrap: anywhere;
		padding-bottom: 30vh;
		white-space: pre-wrap;
	}

	.scratchpad-host :global(.scratchpad-editor > :first-child) {
		margin-top: 0;
	}

	.scratchpad-host :global(.scratchpad-editor p) {
		margin: 0 0 1.375rem;
	}

	.scratchpad-host :global(.scratchpad-editor :is(h1, h2, h3)) {
		color: var(--color-fg-agent-message-strong);
		font-weight: 550;
		line-height: 1.5rem;
	}

	.scratchpad-host :global(.scratchpad-editor h1) {
		font-size: 1.0625rem;
		font-weight: 600;
		letter-spacing: -0.011em;
		margin: 3rem 0 1.125rem;
	}

	.scratchpad-host :global(.scratchpad-editor h2) {
		font-size: 0.9375rem;
		letter-spacing: -0.006em;
		margin: 3rem 0 1.125rem;
	}

	.scratchpad-host :global(.scratchpad-editor h3) {
		font-size: inherit;
		margin: 2rem 0 0.625rem;
	}

	.scratchpad-host :global(.scratchpad-editor :is(ul, ol)) {
		margin: 0 0 1.375rem;
		padding-left: 2rem;
	}

	.scratchpad-host :global(.scratchpad-editor ul) {
		list-style: disc;
		padding-left: 1.3125rem;
	}

	.scratchpad-host :global(.scratchpad-editor ol) {
		list-style: decimal;
	}

	.scratchpad-host :global(.scratchpad-editor li) {
		margin-bottom: 0.4375rem;
		padding-left: 2px;
	}

	.scratchpad-host :global(.scratchpad-editor li > p) {
		margin: 0;
	}

	.scratchpad-host :global(.scratchpad-editor li::marker) {
		color: var(--color-fg-agent-message-strong);
		font-weight: 600;
	}

	.scratchpad-host :global(.scratchpad-editor ol > li::marker) {
		font-size: 0.82em;
	}

	.scratchpad-host :global(.scratchpad-editor ul > li::marker) {
		color: var(--color-fg-tertiary);
	}

	.scratchpad-host :global(.scratchpad-editor li > :is(ul, ol)) {
		margin-top: 0.4375rem;
	}

	.scratchpad-host :global(.scratchpad-editor li > :is(ul, ol, pre, blockquote):last-child) {
		margin-bottom: 0;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList']) {
		list-style: none;
		margin: 0 0 1.375rem;
		padding-left: 0;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li) {
		display: flex;
		align-items: flex-start;
		gap: 0.625rem;
		margin-bottom: 0.4375rem;
		padding-left: 0;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > label) {
		--box: 16px;
		--radius: 5px;
		position: relative;
		flex: 0 0 auto;
		display: block;
		width: var(--box);
		height: var(--box);
		margin-top: 4px;
		cursor: pointer;
		user-select: none;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > label > span) {
		display: none;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > label > input) {
		appearance: none;
		position: absolute;
		inset: 0;
		margin: 0;
		width: var(--box);
		height: var(--box);
		border-radius: var(--radius);
		border: 1.5px solid var(--color-button-secondary-border);
		box-shadow: inset 0 0 0 var(--box) transparent;
		background: transparent;
		cursor: pointer;
		outline: none;
		transition:
			border-color 120ms ease,
			box-shadow 120ms ease,
			transform 100ms ease-out;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input::before) {
		content: '';
		position: absolute;
		inset: -1.5px;
		border-radius: inherit;
		background: linear-gradient(
			180deg,
			color-mix(in oklab, var(--color-brand), var(--color-grey-50) 18%),
			var(--color-brand)
		);
		opacity: 0;
		pointer-events: none;
		transition: opacity 120ms ease;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input::after) {
		content: '';
		position: absolute;
		inset: -1.5px;
		mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.25 8.25l3 3 6.5-6.5'/%3E%3C/svg%3E")
			center / 12px 12px no-repeat;
		background: var(--color-surface-root);
		opacity: 0;
		pointer-events: none;
		transition: opacity 120ms ease;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label:hover > input:not(:checked)) {
		border-color: color-mix(
			in oklab,
			var(--color-button-secondary-border),
			var(--color-fg-default) 30%
		);
	}

	.scratchpad-host
		:global(
			.scratchpad-editor ul[data-type='taskList'] > li > label:hover > input:not(:checked)::after
		) {
		background: var(--color-fg-quaternary);
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label:active > input) {
		transform: scale(0.9);
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input:focus-visible) {
		box-shadow:
			inset 0 0 0 var(--box) transparent,
			0 0 0 2px color-mix(in srgb, var(--color-border-default) 50%, transparent);
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input:checked) {
		border-color: var(--color-fg-quaternary);
		box-shadow: inset 0 0 0 var(--box) var(--color-fg-quaternary);
		animation: scratchpad-pop 340ms cubic-bezier(0.2, 0, 0, 1);
		transition:
			border-color 320ms ease 460ms,
			box-shadow 320ms ease 460ms,
			transform 100ms ease-out;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input:checked::before) {
		animation: scratchpad-brand 780ms cubic-bezier(0.2, 0, 0, 1) both;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input:checked::after) {
		opacity: 1;
		animation: scratchpad-ink 780ms cubic-bezier(0.2, 0, 0, 1) both;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li > label:has(input:checked)::after) {
		content: '';
		position: absolute;
		inset: -1.5px;
		border-radius: var(--radius);
		pointer-events: none;
		animation: scratchpad-ring 560ms cubic-bezier(0.2, 0, 0, 1) both;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > div) {
		flex: 1 1 auto;
		min-width: 0;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > div > p) {
		margin: 0;
		text-decoration: line-through;
		text-decoration-thickness: 1px;
		text-decoration-color: transparent;
		transition:
			color 320ms ease,
			text-decoration-color 320ms ease;
	}

	.scratchpad-host
		:global(.scratchpad-editor ul[data-type='taskList'] > li[data-checked='true'] > div > p) {
		color: var(--color-fg-tertiary);
		text-decoration-color: color-mix(in srgb, var(--color-fg-tertiary) 70%, transparent);
		transition-delay: 460ms;
	}

	.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > div > :is(ul, ol)) {
		margin: 0.4375rem 0 0;
	}

	@keyframes scratchpad-pop {
		0% {
			transform: scale(0.9);
		}
		40% {
			transform: scale(1.14);
		}
		100% {
			transform: scale(1);
		}
	}

	@keyframes scratchpad-brand {
		0%,
		58% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@keyframes scratchpad-ink {
		0%,
		58% {
			opacity: 0.55;
		}
		100% {
			opacity: 1;
		}
	}

	@keyframes scratchpad-ring {
		from {
			box-shadow: 0 0 0 0 color-mix(in oklab, var(--color-brand) 55%, transparent);
		}
		to {
			box-shadow: 0 0 0 7px color-mix(in oklab, var(--color-brand) 0%, transparent);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > label > input),
		.scratchpad-host
			:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input::before),
		.scratchpad-host
			:global(.scratchpad-editor ul[data-type='taskList'] > li > label > input::after),
		.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > label::after),
		.scratchpad-host :global(.scratchpad-editor ul[data-type='taskList'] > li > div > p) {
			animation: none;
			transition: none;
		}
	}

	.scratchpad-host :global(.scratchpad-editor blockquote) {
		color: var(--color-fg-secondary);
		font-family: 'STIX Two Text Variable', ui-serif, Georgia, serif;
		font-size: 1.24em;
		font-style: italic;
		line-height: 1.875rem;
		margin: 0 0 1.625rem;
		padding: 0.5rem 0 0.5rem 1.125rem;
		position: relative;
	}

	.scratchpad-host :global(.scratchpad-editor blockquote::before) {
		background: var(--color-surface-invert);
		border-radius: 999px;
		bottom: 0.3125rem;
		content: '';
		left: 0;
		position: absolute;
		top: 0.3125rem;
		width: 3px;
	}

	.scratchpad-host :global(.scratchpad-editor blockquote p) {
		margin: 0;
	}

	.scratchpad-host :global(.scratchpad-editor blockquote p + p) {
		margin-top: 0.625rem;
	}

	.scratchpad-host :global(.scratchpad-editor blockquote em) {
		font-family: inherit;
		font-size: inherit;
	}

	.scratchpad-host :global(.scratchpad-editor hr) {
		border: 0;
		border-top: 1px solid var(--color-border-default);
		margin: 2.25rem 0;
	}

	.scratchpad-host :global(.scratchpad-editor hr.ProseMirror-selectednode) {
		border-top-color: var(--color-fg-tertiary);
	}

	.scratchpad-host :global(.scratchpad-editor strong) {
		font-weight: 600;
	}

	.scratchpad-host :global(.scratchpad-editor em) {
		font-family: Georgia, 'Times New Roman', serif;
		font-size: 0.98em;
		font-style: italic;
	}

	.scratchpad-host :global(.scratchpad-editor :not(pre) > code) {
		background: var(--scratchpad-well);
		border: 1px solid var(--color-border-default);
		border-radius: 3px;
		font-family: var(--font-mono);
		font-size: 0.86em;
		line-height: 1;
		padding: 1px 6px;
	}

	.scratchpad-host :global(.scratchpad-editor pre) {
		background: var(--scratchpad-well);
		border-radius: 0.5rem;
		box-shadow: inset 0 0 0 0.5px var(--color-border-default);
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-variant-ligatures: none;
		line-height: 1.25rem;
		margin: 0 0 1.375rem;
		overflow-x: auto;
		padding: 0.875rem 1rem;
		white-space: pre;
	}

	.scratchpad-host :global(.scratchpad-editor pre code) {
		font: inherit;
	}

	.scratchpad-host :global(.ProseMirror-gapcursor::after) {
		border-top-color: var(--color-fg-default);
	}

	.scratchpad-host-compact :global(.scratchpad-editor) {
		min-height: 4.5rem;
		padding-bottom: 0;
	}

	.scratchpad-host-compact :global(.scratchpad-editor :is(p, ul, ol, pre, blockquote)) {
		margin-bottom: 0.625rem;
	}

	.scratchpad-host-compact :global(.scratchpad-editor ul[data-type='taskList']) {
		margin-bottom: 0.625rem;
	}

	.scratchpad-host-compact :global(.scratchpad-editor :is(h1, h2)) {
		margin: 1.25rem 0 0.5rem;
	}

	.scratchpad-host-compact :global(.scratchpad-editor h3) {
		margin: 1rem 0 0.375rem;
	}

	.scratchpad-host-compact :global(.scratchpad-editor hr) {
		margin: 1rem 0;
	}

	.scratchpad-host-compact :global(.scratchpad-editor > :last-child) {
		margin-bottom: 0;
	}
</style>
