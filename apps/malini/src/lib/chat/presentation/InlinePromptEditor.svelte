<script lang="ts">
	import { Editor } from '@tiptap/core';
	import { closeHistory } from '@tiptap/pm/history';
	import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
	import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
	import type { EditorView } from '@tiptap/pm/view';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { secretsIn } from '$lib/chat/domain/pasted-secrets';
	import { isPromptChipKind, type PromptChipRef } from '$lib/chat/domain/prompt-chip';
	import { DropdownLayer } from '$hyper-ui/components/dropdown-layer';
	import { claimFocus } from '$hyper-ui/overlay';
	import { sensitiveMasking } from '$hyper-ui/components/sensitive';
	import { ScrollableDiv } from '$hyper-ui/components/scrollable-div';
	import { promptEditorExtensions } from './prompt-editor/minimal-extensions';
	import {
		addPendingChip,
		dropPendingChips,
		landPendingChip,
		pendingChipsOf,
		type PendingChip,
	} from './prompt-editor/pending-chips';
	import { PROMPT_CHIP_NODE_NAME, type PromptChipOpener } from './prompt-editor/prompt-chip-node';
	import type { PromptChipPreview } from './prompt-editor/prompt-chip-preview';
	import PromptChipPreviewCard from './prompt-editor/PromptChipPreviewCard.svelte';
	import { secretMarksKey, type SecretMark } from './prompt-editor/secret-marks';
	import { sensitiveMaskKey } from './prompt-editor/sensitive-mask';
	import {
		markdownToPromptDoc,
		promptDocToMarkdown,
		replaceChipMarkersInSlice,
	} from './prompt-editor/prompt-markdown';
	import {
		clipboardAttachmentCandidates,
		type ClipboardAttachmentCandidate,
	} from './prompt-editor/clipboard-attachments';

	export type PromptChipDescriptor = PromptChipRef & { label: string };

	interface Props {
		value: string;
		chips: readonly PromptChipDescriptor[];
		placeholder: string;
		placeholderHidden?: boolean;
		disabled?: boolean;
		compact?: boolean;
		ariaLabel?: string;
		ariaActiveDescendant?: string | undefined;
		testId?: string;
		resolvePreview: (ref: PromptChipRef) => PromptChipPreview;
		chipOpener?: PromptChipOpener;
		onvaluechange: (value: string) => void;
		onchipremove: (ref: PromptChipRef) => void | Promise<void>;
		staging?: readonly string[];
		onattachfiles: (candidates: readonly ClipboardAttachmentCandidate[]) => string | null;
		onpastesecrets?: (text: string) => string | null;
		secretMarks?: readonly SecretMark[];
		onkeydown: (event: KeyboardEvent) => void;
		ontriggerquery?: (query: string | null) => void;
	}

	let {
		value,
		chips,
		placeholder,
		placeholderHidden = false,
		disabled = false,
		compact = false,
		ariaLabel = 'Chat prompt',
		ariaActiveDescendant,
		testId = 'chat-composer-input',
		resolvePreview,
		chipOpener,
		onvaluechange,
		onchipremove,
		staging = [],
		onattachfiles,
		onpastesecrets,
		secretMarks = [],
		onkeydown,
		ontriggerquery,
	}: Props = $props();

	let host: HTMLDivElement | null = $state(null);

	let editor = $state<Editor | null>(null);
	let shownPlaceholder = untrack(() => placeholder);

	$effect(() => {
		const next = placeholder;
		if (next === shownPlaceholder || !editor) return;
		shownPlaceholder = next;
		editor.view.dispatch(editor.state.tr);
	});
	let editorFocused = $state(false);

	let knownRefKeys = new Set<string>();
	let pendingRemovalKeys = $state<Set<string>>(new Set());

	let trigger: Readonly<{ at: number; char: string }> | null = null;

	function refKey(ref: PromptChipRef): string {
		return `${ref.kind}\u0000${ref.id}`;
	}

	function documentRefKeys(): Set<string> {
		const keys = new Set<string>();
		if (!editor) return keys;
		editor.state.doc.descendants((node) => {
			if (node.type.name !== PROMPT_CHIP_NODE_NAME) return true;
			keys.add(refKey({ kind: node.attrs.kind, id: node.attrs.id }));
			return false;
		});
		return keys;
	}

	function currentMarkdown(): string {
		return editor ? promptDocToMarkdown(editor.state.doc) : '';
	}

	function reportRemovals(): void {
		const present = documentRefKeys();
		for (const chip of chips) {
			const key = refKey(chip);
			if (!knownRefKeys.has(key) || present.has(key) || pendingRemovalKeys.has(key)) continue;
			const ref: PromptChipRef = { kind: chip.kind, id: chip.id };
			markRemovalPending(key, true);
			void Promise.resolve(onchipremove(ref))
				.catch(() => {})
				.finally(() => {
					markRemovalPending(key, false);
					insertNewChips();
				});
		}
		knownRefKeys = present;
	}

	function markRemovalPending(key: string, pending: boolean): void {
		const next = new Set(pendingRemovalKeys);
		if (pending) next.add(key);
		else next.delete(key);
		pendingRemovalKeys = next;
	}

	function insertNewChips(): void {
		if (!editor || disabled) return;
		const present = documentRefKeys();
		const missing = chips.filter((chip) => {
			const key = refKey(chip);
			return !present.has(key) && !knownRefKeys.has(key) && !pendingRemovalKeys.has(key);
		});
		if (missing.length === 0) return;

		const landing = pendingChipsOf(editor.state).find(
			(pending) => !pending.secret && !staging.includes(pending.key),
		);
		if (landing) {
			landChips(landing, missing);
			return;
		}

		editor.view.dispatch(closeHistory(editor.state.tr));
		for (const chip of missing) {
			const { from } = editor.state.selection;
			const before = editor.state.doc.textBetween(Math.max(0, from - 1), from, '', '');
			if (before && !/\s/u.test(before)) editor.commands.insertContent(' ');
			editor.commands.insertPromptChip({ kind: chip.kind, id: chip.id, label: chip.label });
			knownRefKeys.add(refKey(chip));
		}
		editor.view.dispatch(closeHistory(editor.state.tr));
		editor.commands.focus();
	}

	function landChips(landing: PendingChip, missing: readonly PromptChipDescriptor[]): void {
		if (!editor) return;
		const { doc, schema } = editor.state;
		const chipType = schema.nodes[PROMPT_CHIP_NODE_NAME];
		if (!chipType) return;
		const at = landing.pos;
		const before = doc.textBetween(Math.max(0, at - 1), at, '', '');
		const after = doc.textBetween(at, Math.min(doc.content.size, at + 1), '', '');
		const nodes: ProseMirrorNode[] = before && !/\s/u.test(before) ? [schema.text(' ')] : [];
		missing.forEach((chip, index) => {
			nodes.push(chipType.create({ kind: chip.kind, id: chip.id, label: chip.label }));
			if (index < missing.length - 1 || !/^\s/u.test(after)) nodes.push(schema.text(' '));
			knownRefKeys.add(refKey(chip));
		});
		const content = Fragment.fromArray(nodes);
		const transaction = editor.state.tr.insert(at, content);
		editor.view.dispatch(
			closeHistory(landPendingChip(transaction, landing.key, at + content.size)),
		);
		editor.view.dispatch(closeHistory(editor.state.tr));
	}

	function dropSettledPendingChips(): void {
		if (!editor) return;
		const settled = pendingChipsOf(editor.state)
			.filter((pending) => !staging.includes(pending.key))
			.map((pending) => pending.key);
		if (settled.length === 0) return;
		editor.view.dispatch(dropPendingChips(editor.state.tr, settled).setMeta('addToHistory', false));
	}

	function showPendingChips(
		pos: number,
		candidates: readonly ClipboardAttachmentCandidate[],
	): void {
		const key = onattachfiles(candidates);
		if (!editor || key === null) return;
		const labels = candidates.map((candidate) => candidate.fileName);
		editor.view.dispatch(
			addPendingChip(editor.state.tr, { key, pos, labels }).setMeta('addToHistory', false),
		);
	}

	function holdSecretPaste(view: EditorView, text: string): boolean {
		const labels = secretsIn(text).map((found) => found.label);
		if (labels.length === 0 || !onpastesecrets) return false;
		const key = onpastesecrets(text);
		if (key === null) return false;
		const transaction = view.state.tr.deleteSelection();
		const pos = transaction.selection.from;
		view.dispatch(addPendingChip(transaction, { key, pos, labels, secret: true }));
		return true;
	}

	function landSecretPaste(key: string, text: string): boolean {
		if (!editor) return false;
		const held = pendingChipsOf(editor.state).find((pending) => pending.key === key);
		if (!held) return false;
		const transaction = editor.state.tr.setSelection(
			TextSelection.create(editor.state.doc, held.pos),
		);
		editor.view.dispatch(dropPendingChips(transaction, [key]).setMeta('addToHistory', false));
		editor.view.pasteText(text);
		return true;
	}

	function syncLabels(): void {
		if (!editor) return;
		const byKey = new Map(chips.map((chip) => [refKey(chip), chip.label]));
		let transaction = editor.state.tr;
		let changed = false;
		editor.state.doc.descendants((node, pos) => {
			if (node.type.name !== PROMPT_CHIP_NODE_NAME) return true;
			const label = byKey.get(refKey({ kind: node.attrs.kind, id: node.attrs.id }));
			if (!label || label === node.attrs.label) return false;
			transaction = transaction.setNodeMarkup(pos, undefined, { ...node.attrs, label });
			changed = true;
			return false;
		});
		if (changed) editor.view.dispatch(transaction.setMeta('addToHistory', false));
	}

	function applyValue(next: string): void {
		if (!editor || currentMarkdown() === next) return;
		const { from, to } = editor.state.selection;
		const keepsPlace = editor.isFocused && to !== TextSelection.atEnd(editor.state.doc).to;
		editor.commands.setContent(markdownToPromptDoc(next).toJSON(), { emitUpdate: false });
		const end = editor.state.doc.content.size;
		editor.commands.setTextSelection(
			keepsPlace ? { from: Math.min(from, end), to: Math.min(to, end) } : end,
		);
		knownRefKeys = documentRefKeys();
	}

	let previewRef = $state<PromptChipRef | null>(null);
	let previewAnchor = $state<HTMLElement | null>(null);
	let previewTimer: ReturnType<typeof setTimeout> | null = null;

	const preview = $derived(previewRef ? resolvePreview(previewRef) : null);

	function chipUnderPointer(target: EventTarget | null): HTMLElement | null {
		if (!(target instanceof Element)) return null;
		return target.closest<HTMLElement>('[data-prompt-chip]');
	}

	function openPreview(chip: HTMLElement): void {
		const kind = chip.dataset.chipKind;
		const id = chip.dataset.chipId;
		if (!kind || id === undefined || !isPromptChipKind(kind)) return;
		previewAnchor = chip;
		previewRef = { kind, id };
	}

	function closePreview(): void {
		if (previewTimer) clearTimeout(previewTimer);
		previewTimer = null;
		previewRef = null;
		previewAnchor = null;
	}

	function onPointerOver(event: PointerEvent): void {
		const chip = chipUnderPointer(event.target);
		if (!chip) return;
		if (chip === previewAnchor) return;
		if (previewTimer) clearTimeout(previewTimer);

		previewTimer = setTimeout(() => openPreview(chip), 160);
	}

	function onPointerOut(event: PointerEvent): void {
		const chip = chipUnderPointer(event.target);
		if (!chip) return;
		const next = event.relatedTarget;
		if (next instanceof Node && chip.contains(next)) return;
		closePreview();
	}

	function focusEditor(options?: { scrollIntoView?: boolean }): void {
		if (!editor) return;
		editor.view.focus();
		if (options?.scrollIntoView ?? true) editor.commands.scrollIntoView();
	}

	function focusNow(options?: { atEnd?: boolean }): void {
		if (!editor) return;
		if (options?.atEnd) editor.commands.setTextSelection(editor.state.doc.content.size);
		editor.view.focus();
	}

	function insertChip(chip: PromptChipDescriptor): void {
		if (!editor) return;
		knownRefKeys.add(refKey(chip));
		editor.commands.insertPromptChip(chip);
		editor.commands.focus();
	}

	function insertText(text: string): void {
		if (!editor) return;
		editor.commands.insertContent({ type: 'text', text });
		editor.view.focus();
	}

	function paste(event: ClipboardEvent): void {
		if (!editor) return;
		const html = event.clipboardData?.getData('text/html') ?? '';
		const text = event.clipboardData?.getData('text/plain') ?? '';
		const pasted = html ? editor.view.pasteHTML(html, event) : editor.view.pasteText(text, event);
		if (pasted) event.preventDefault();
	}

	function beginTrigger(char: string): void {
		if (!editor) return;
		trigger = { at: editor.state.selection.from, char };
		insertText(char);
	}

	function endTrigger(): void {
		trigger = null;
	}

	function removeTrigger(): void {
		if (!editor || !trigger) return;
		const from = trigger.at;
		trigger = null;
		editor.commands.deleteRange({ from, to: editor.state.selection.from });
		editor.view.focus();
	}

	function triggerQuery(state: EditorState, at: number, char: string): string | null {
		const { empty, from } = state.selection;
		if (!empty || from <= at || state.doc.resolve(at).parent !== state.doc.resolve(from).parent) {
			return null;
		}
		const typed = state.doc.textBetween(at, from, '\n', '\ufffc');
		if (!typed.startsWith(char) || /[\n\ufffc]/u.test(typed)) return null;
		return typed.slice(char.length);
	}

	function trackTrigger(transactions: readonly Transaction[]): void {
		if (!editor || !trigger) return;
		const at = transactions.reduce(
			(pos, transaction) => transaction.mapping.map(pos, -1),
			trigger.at,
		);
		const query = triggerQuery(editor.state, at, trigger.char);
		trigger = query === null ? null : { at, char: trigger.char };
		ontriggerquery?.(query);
	}

	export {
		beginTrigger,
		endTrigger,
		focusEditor,
		focusNow,
		insertChip,
		insertText,
		landSecretPaste,
		paste,
		removeTrigger,
	};

	onMount(() => {
		if (!host) return;
		editor = new Editor({
			element: host,
			extensions: promptEditorExtensions({
				placeholder: () => shownPlaceholder,
				chipOpener: (ref) => chipOpener?.(ref),
			}),
			editable: !disabled,
			enableCoreExtensions: { tabindex: false },
			content: markdownToPromptDoc(value).toJSON(),
			editorProps: {
				attributes: {
					class: [
						'inline-prompt-editor min-w-0 w-full overflow-x-hidden break-words border-0 bg-transparent text-fg-default outline-none transition-[color,border-color] select-text',
						compact
							? 'min-h-14 px-2.5 py-1.5 text-xs leading-5'
							: 'min-h-18 p-3 pr-4 text-[15px] leading-6',
					].join(' '),
					role: 'textbox',
					'aria-multiline': 'true',
					'aria-label': ariaLabel,
					'aria-disabled': String(disabled),
					'data-testid': testId,
				},
				handleKeyDown: (_view, event) => {
					onkeydown(event);
					return event.defaultPrevented;
				},

				transformPasted: (slice) => replaceChipMarkersInSlice(slice),
				handlePaste: (view, event) => {
					const candidates = clipboardAttachmentCandidates(
						event.clipboardData,
						String(chips.length),
					);
					if (candidates.length > 0) {
						event.preventDefault();
						showPendingChips(view.state.selection.from, candidates);
						return true;
					}
					if (!holdSecretPaste(view, event.clipboardData?.getData('text/plain') ?? '')) {
						return false;
					}
					event.preventDefault();
					return true;
				},
				handleDrop: (view, event, _slice, _moved) => {
					if (!(event instanceof DragEvent)) return false;
					const candidates = clipboardAttachmentCandidates(
						event.dataTransfer,
						String(chips.length),
					);
					if (candidates.length === 0) return false;
					event.preventDefault();
					showPendingChips(
						view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ??
							view.state.selection.from,
						candidates,
					);
					return true;
				},
				handleTextInput: (view, _from, _to, text, insert) => {
					if (/^[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]+$/u.test(text))
						return true;
					if (text.length === 1) return false;
					view.dispatch(insert());
					return true;
				},
			},
			onTransaction: ({ transaction, appendedTransactions }) => {
				trackTrigger([transaction, ...appendedTransactions]);
			},
			onUpdate: () => {
				onvaluechange(currentMarkdown());
				reportRemovals();
			},
			onFocus: () => {
				editorFocused = true;
			},
			onBlur: () => {
				queueMicrotask(() => {
					editorFocused = editor?.isFocused ?? false;
				});
			},
		});
		editor.commands.setTextSelection(editor.state.doc.content.size);
		knownRefKeys = documentRefKeys();

		editor.view.dom.addEventListener('pointerover', onPointerOver);
		editor.view.dom.addEventListener('pointerout', onPointerOut);
	});

	onDestroy(() => {
		if (previewTimer) clearTimeout(previewTimer);
		editor?.destroy();
		editor = null;
	});

	$effect(() => {
		void value;
		if (!editor) return;
		applyValue(value);
	});

	$effect(() => {
		void chips;
		void staging;
		if (!editor) return;
		syncLabels();
		insertNewChips();
		dropSettledPendingChips();
	});

	let focusedWhenLocked = false;

	$effect.pre(() => {
		if (disabled && untrack(() => editor?.isFocused)) focusedWhenLocked = true;
	});

	$effect(() => {
		const editable = !disabled;
		if (!editor) return;

		editor.view.dom.setAttribute('tabindex', editable ? '0' : '-1');
		editor.setEditable(editable, false);
		editor.view.dom.setAttribute('aria-disabled', String(!editable));
		if (!editable || !focusedWhenLocked) return;
		focusedWhenLocked = false;
		if (!editor.isFocused) claimFocus(editor.view);
	});

	$effect(() => {
		const masked = sensitiveMasking.on && !editorFocused;
		if (!editor) return;
		editor.view.dispatch(
			editor.state.tr.setMeta(sensitiveMaskKey, masked).setMeta('addToHistory', false),
		);
	});

	$effect(() => {
		const marks = secretMarks;
		if (!editor) return;
		editor.view.dispatch(
			editor.state.tr.setMeta(secretMarksKey, marks).setMeta('addToHistory', false),
		);
	});

	$effect(() => {
		const dom = editor?.view.dom;
		if (!dom) return;
		if (ariaActiveDescendant) dom.setAttribute('aria-activedescendant', ariaActiveDescendant);
		else dom.removeAttribute('aria-activedescendant');
	});
</script>

<ScrollableDiv
	class="max-h-[50vh] w-full"
	viewportClass="max-h-[50vh]"
	orientation="y"
	testId={`${testId}-scroller`}
>
	<div
		bind:this={host}
		class="prompt-editor-host w-full"
		data-placeholder-hidden={placeholderHidden ? '' : undefined}
	></div>
</ScrollableDiv>

<DropdownLayer
	open={Boolean(preview)}
	anchor={previewAnchor}
	onclose={closePreview}
	side="top"
	align="center"
	offset={8}
	keyboardNavigation={false}
	closeOnEscape={false}
	restoreFocusToAnchor={false}
	backdrop={false}
	panelClass="pointer-events-none"
	testId={`${testId}-chip-preview-layer`}
	owner="prompt-chip-preview"
>
	<PromptChipPreviewCard {preview} />
</DropdownLayer>

<style>
	.prompt-editor-host :global(.ProseMirror) {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.prompt-editor-host :global(.ProseMirror p) {
		margin: 0;
	}

	.prompt-editor-host :global(.ProseMirror p + p) {
		margin-top: 0.5rem;
	}

	.prompt-editor-host :global(.ProseMirror p.is-editor-empty:first-child::before) {
		color: var(--color-fg-placeholder);
		content: attr(data-placeholder);
		float: left;
		font-size: var(--text-sm);
		font-weight: var(--font-weight-normal);
		height: 0;
		pointer-events: none;

		transition:
			color var(--default-transition-duration),
			opacity var(--default-transition-duration);
	}

	.prompt-editor-host[data-placeholder-hidden]
		:global(.ProseMirror p.is-editor-empty:first-child::before),
	.prompt-editor-host
		:global(.ProseMirror[data-pending-chips] p.is-editor-empty:first-child::before) {
		opacity: 0;
	}

	.prompt-editor-host :global(.ProseMirror:focus p.is-editor-empty:first-child::before) {
		color: var(--color-fg-composer-placeholder-focus);
	}

	.prompt-editor-host :global(.ProseMirror [data-prompt-chip]) {
		max-width: calc(100% - 0.5rem);
	}

	.prompt-editor-host :global(.ProseMirror [data-prompt-chip].ProseMirror-selectednode) {
		background: color-mix(in oklab, var(--color-primary) 14%, var(--color-chip));
		border-color: var(--color-primary);
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--color-primary) 32%, transparent);
		outline: none;
	}

	.prompt-editor-host
		:global(.ProseMirror [data-prompt-chip].ProseMirror-selectednode .prompt-chip__label) {
		color: var(--color-fg-default);
	}

	.prompt-editor-host
		:global(.ProseMirror [data-prompt-chip].ProseMirror-selectednode .prompt-chip__glyph) {
		opacity: 0;
	}

	.prompt-editor-host
		:global(.ProseMirror [data-prompt-chip].ProseMirror-selectednode .prompt-chip__cross) {
		color: var(--color-fg-default);
		opacity: 1;
	}

	.prompt-editor-host :global(.ProseMirror code) {
		background: var(--color-surface-50);
		border-radius: var(--radius-sm);
		font-family: var(--font-mono);
		font-size: 0.9em;
		padding: 0.1em 0.3em;
	}

	.prompt-editor-host :global(.ProseMirror pre) {
		background: var(--color-surface-50);
		border-radius: var(--radius-md);
		font-family: var(--font-mono);
		font-size: var(--text-xs);
		line-height: var(--leading-code);
		margin: 0.375rem 0;
		overflow-x: auto;
		padding: 0.5rem 0.625rem;
	}

	.prompt-editor-host :global(.ProseMirror pre code) {
		background: none;
		padding: 0;
	}
</style>
