import type { ChainedCommands, Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import type { IconName } from '$hyper-ui/icons';

export type SlashBlock = Readonly<{
	id: string;
	label: string;
	keywords: string;
	shortcut: string;
	icon: IconName;
	apply: (chain: ChainedCommands, editor: Editor) => ChainedCommands;
}>;

export type SlashRange = Readonly<{ from: number; to: number; query: string }>;

const SLASH_QUERY = /^\/(\w[\w ]*)?$/u;

export const SLASH_BLOCKS: readonly SlashBlock[] = [
	{
		id: 'heading-1',
		label: 'Heading 1',
		keywords: 'title h1',
		shortcut: '#',
		icon: 'hash',
		apply: (chain) => chain.setHeading({ level: 1 }),
	},
	{
		id: 'heading-2',
		label: 'Heading 2',
		keywords: 'subtitle h2',
		shortcut: '##',
		icon: 'hash',
		apply: (chain) => chain.setHeading({ level: 2 }),
	},
	{
		id: 'heading-3',
		label: 'Heading 3',
		keywords: 'h3',
		shortcut: '###',
		icon: 'hash',
		apply: (chain) => chain.setHeading({ level: 3 }),
	},
	{
		id: 'checklist',
		label: 'Checklist',
		keywords: 'task todo checkbox',
		shortcut: '[]',
		icon: 'checklist',
		apply: (chain, editor) => (editor.isActive('taskList') ? chain : chain.toggleTaskList()),
	},
	{
		id: 'code-block',
		label: 'Code block',
		keywords: 'pre snippet',
		shortcut: '```',
		icon: 'terminal',
		apply: (chain) => chain.setCodeBlock(),
	},
	{
		id: 'bullet-list',
		label: 'Bullet list',
		keywords: 'bullets unordered',
		shortcut: '-',
		icon: 'list-bullets',
		apply: (chain, editor) => (editor.isActive('bulletList') ? chain : chain.toggleBulletList()),
	},
	{
		id: 'numbered-list',
		label: 'Numbered list',
		keywords: 'ordered numbers',
		shortcut: '1.',
		icon: 'list-numbers',
		apply: (chain, editor) => (editor.isActive('orderedList') ? chain : chain.toggleOrderedList()),
	},
	{
		id: 'quote',
		label: 'Quote',
		keywords: 'blockquote citation',
		shortcut: '>',
		icon: 'quote',
		apply: (chain, editor) => (editor.isActive('blockquote') ? chain : chain.toggleBlockquote()),
	},
	{
		id: 'divider',
		label: 'Divider',
		keywords: 'rule line separator',
		shortcut: '---',
		icon: 'minus',
		apply: (chain) => chain.setHorizontalRule(),
	},
];

export function slashRange(state: EditorState): SlashRange | null {
	const { $from, empty } = state.selection;
	if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code === true) return null;
	const typed = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
	const match = SLASH_QUERY.exec(typed);
	if (match === null) return null;
	return { from: $from.pos - typed.length, to: $from.pos, query: match[1] ?? '' };
}

export function matchingBlocks(query: string): readonly SlashBlock[] {
	const needle = query.trim().toLowerCase();
	return SLASH_BLOCKS.filter(({ label, keywords }) =>
		`${label} ${keywords}`.toLowerCase().includes(needle),
	);
}

export function insertSlashBlock(editor: Editor, range: SlashRange, block: SlashBlock): boolean {
	const chain = editor.chain().focus().deleteRange({ from: range.from, to: range.to });
	return block.apply(chain, editor).run();
}
