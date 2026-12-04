import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { Node, Schema } from '@tiptap/pm/model';
import {
	defaultMarkdownSerializer,
	MarkdownParser,
	MarkdownSerializer,
	type MarkdownSerializerState,
} from 'prosemirror-markdown';
import { ScratchpadError } from './scratchpad-error';

const HEADING_LEVELS = 3;

const TASK_MARK = /^\[([ xX])\](?: |$)/u;

const BULLETS = ['-', '*'] as const;

const ORDERED_DELIMITERS = ['.', ')'] as const;

const BULLET_LISTS = new Set(['bulletList', 'taskList']);

const ORDERED_LISTS = new Set(['orderedList']);

export const notesSchema = new Schema({
	nodes: {
		doc: { content: 'block+' },
		paragraph: { content: 'inline*', group: 'block' },
		text: { group: 'inline' },
		hardBreak: { group: 'inline', inline: true, selectable: false },
		heading: {
			attrs: { level: { default: 1 } },
			content: 'inline*',
			group: 'block',
			defining: true,
		},
		bulletList: { content: 'listItem+', group: 'block list' },
		orderedList: {
			attrs: { start: { default: 1 }, type: { default: null } },
			content: 'listItem+',
			group: 'block list',
		},
		listItem: { content: 'paragraph block*', defining: true },
		taskList: { content: 'taskItem+', group: 'block list' },
		taskItem: {
			attrs: { checked: { default: false } },
			content: 'paragraph block*',
			defining: true,
		},
		blockquote: { content: 'block+', group: 'block', defining: true },
		codeBlock: {
			attrs: { language: { default: null } },
			content: 'text*',
			marks: '',
			group: 'block',
			code: true,
			defining: true,
		},
		horizontalRule: { group: 'block' },
	},
	marks: { bold: {}, italic: {}, strike: {}, code: { excludes: '_' } },
});

const serializer = new MarkdownSerializer(
	{
		doc: (state, node) => state.renderContent(node),
		paragraph: defaultNode('paragraph'),
		heading: defaultNode('heading'),
		blockquote: defaultNode('blockquote'),
		hardBreak: defaultNode('hard_break'),
		listItem: defaultNode('list_item'),
		taskItem: defaultNode('list_item'),
		text: defaultNode('text'),
		horizontalRule(state, node) {
			state.write('---');
			state.closeBlock(node);
		},
		codeBlock(state, node) {
			const runs = node.textContent.match(/`{3,}/gmu);
			const fence = runs ? `${runs.sort().slice(-1)[0]}\`` : '```';
			state.write(
				`${fence}${typeof node.attrs['language'] === 'string' ? node.attrs['language'] : ''}\n`,
			);
			state.text(node.textContent, false);
			state.write('\n');
			state.write(fence);
			state.closeBlock(node);
		},
		bulletList(state, node, parent, index) {
			const bullet = BULLETS[listParity(parent, index, BULLET_LISTS)];
			state.renderList(node, '  ', () => `${bullet} `);
		},
		taskList(state, node, parent, index) {
			const bullet = BULLETS[listParity(parent, index, BULLET_LISTS)];
			state.renderList(node, '  ', (item) =>
				node.child(item).attrs['checked'] === true ? `${bullet} [x] ` : `${bullet} [ ] `,
			);
		},
		orderedList(state, node, parent, index) {
			const delimiter = ORDERED_DELIMITERS[listParity(parent, index, ORDERED_LISTS)];
			const start = typeof node.attrs['start'] === 'number' ? node.attrs['start'] : 1;
			const width = String(start + node.childCount - 1).length;
			state.renderList(node, state.repeat(' ', width + 2), (item) => {
				const number = String(start + item);
				return `${state.repeat(' ', width - number.length)}${number}${delimiter} `;
			});
		},
	},
	{
		bold: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
		italic: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
		strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
		code: defaultMark('code'),
	},
	serializerOptions(),
);

const tokenizer = new MarkdownIt('commonmark', { html: false })
	.enable('strikethrough')
	.disable(['reference', 'link', 'image', 'autolink']);

tokenizer.core.ruler.before('inline', 'task_list', (state) => {
	state.tokens.forEach((token, index) => {
		if (token.type === 'bullet_list_open') markTaskList(state.tokens, index);
	});
});

const parser = new MarkdownParser(notesSchema, tokenizer, {
	paragraph: { block: 'paragraph' },
	heading: {
		block: 'heading',
		getAttrs: (token) => ({ level: Math.min(HEADING_LEVELS, Number(token.tag.slice(1))) }),
	},
	blockquote: { block: 'blockquote' },
	code_block: { block: 'codeBlock', noCloseToken: true },
	fence: {
		block: 'codeBlock',
		getAttrs: (token) => ({ language: token.info.trim() || null }),
		noCloseToken: true,
	},
	hr: { node: 'horizontalRule' },
	bullet_list: { block: 'bulletList' },
	ordered_list: {
		block: 'orderedList',
		getAttrs: (token) => ({ start: Number(token.attrGet('start') ?? 1) }),
	},
	list_item: { block: 'listItem' },
	task_list: { block: 'taskList' },
	task_item: {
		block: 'taskItem',
		getAttrs: (token) => ({ checked: token.attrGet('checked') === 'true' }),
	},
	hardbreak: { node: 'hardBreak' },
	em: { mark: 'italic' },
	strong: { mark: 'bold' },
	s: { mark: 'strike' },
	code_inline: { mark: 'code', noCloseToken: true },
});

export function notesToMarkdown(content: string | null): string {
	if (content === null) return '';
	const doc = Node.fromJSON(notesSchema, JSON.parse(content));
	const text = serializer.serialize(doc);
	return text.length === 0 ? '' : `${text}\n`;
}

export function markdownToNotes(text: string): string {
	return JSON.stringify(parser.parse(text).toJSON());
}

function serializerOptions(): MarkdownSerializerState['options'] {
	return { hardBreakNodeName: 'hardBreak', tightLists: true };
}

function listParity(parent: Node, index: number, family: ReadonlySet<string>): 0 | 1 {
	let parity: 0 | 1 = 0;
	for (let previous = index - 1; previous >= 0; previous -= 1) {
		if (!family.has(parent.child(previous).type.name)) break;
		parity = parity === 0 ? 1 : 0;
	}
	return parity;
}

function markTaskList(tokens: Token[], open: number): void {
	const list = tokens[open];
	if (list === undefined) return;
	const items: number[] = [];
	let close = open + 1;
	for (; close < tokens.length; close += 1) {
		const token = tokens[close];
		if (token === undefined) return;
		if (token.type === 'bullet_list_close' && token.level === list.level) break;
		if (token.type === 'list_item_open' && token.level === list.level + 1) items.push(close);
	}
	if (items.length === 0 || !items.every((item) => isTaskItem(tokens, item))) return;
	setType(tokens[open], 'task_list_open');
	setType(tokens[close], 'task_list_close');
	for (const item of items) {
		const inline = tokens[item + 2];
		const mark = inline?.content.match(TASK_MARK);
		if (inline === undefined || mark === null || mark === undefined) continue;
		inline.content = inline.content.slice(mark[0].length);
		setType(tokens[item], 'task_item_open');
		tokens[item]?.attrSet('checked', String(mark[1] !== ' '));
		const itemClose = tokens.findIndex(
			(token, index) =>
				index > item && token.type === 'list_item_close' && token.level === tokens[item]?.level,
		);
		setType(tokens[itemClose], 'task_item_close');
	}
}

function isTaskItem(tokens: readonly Token[], item: number): boolean {
	const inline = tokens[item + 2];
	return (
		tokens[item + 1]?.type === 'paragraph_open' &&
		inline?.type === 'inline' &&
		TASK_MARK.test(inline.content)
	);
}

function setType(token: Token | undefined, type: string): void {
	if (token !== undefined) token.type = type;
}

function defaultNode(name: string): NonNullable<(typeof defaultMarkdownSerializer.nodes)[string]> {
	const node = defaultMarkdownSerializer.nodes[name];
	if (!node) throw new ScratchpadError('invariant', `the default serializer has no ${name} node`);
	return node;
}

function defaultMark(name: string): NonNullable<(typeof defaultMarkdownSerializer.marks)[string]> {
	const mark = defaultMarkdownSerializer.marks[name];
	if (!mark) throw new ScratchpadError('invariant', `the default serializer has no ${name} mark`);
	return mark;
}
