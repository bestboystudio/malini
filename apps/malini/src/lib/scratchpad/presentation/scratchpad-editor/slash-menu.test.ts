import type { JSONContent } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { scratchpadSchema } from './scratchpad-extensions';
import { matchingBlocks, slashRange } from './slash-menu';

function stateAt(content: JSONContent[], pos: number): EditorState {
	const doc = scratchpadSchema.nodeFromJSON({ type: 'doc', content });
	return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
}

function paragraph(text: string): JSONContent {
	return { type: 'paragraph', content: text ? [{ type: 'text', text }] : [] };
}

describe('slashRange', () => {
	it('reads the query after a slash that starts the line', () => {
		expect(slashRange(stateAt([paragraph('/che')], 5))).toEqual({ from: 1, to: 5, query: 'che' });
		expect(slashRange(stateAt([paragraph('/')], 2))).toEqual({ from: 1, to: 2, query: '' });
		expect(slashRange(stateAt([paragraph('/heading 2')], 11))?.query).toBe('heading 2');
	});

	it('finds the slash inside a list item and after other blocks', () => {
		const list = { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('/')] }] };
		expect(slashRange(stateAt([paragraph('Ship'), list], 10))).toEqual({
			from: 9,
			to: 10,
			query: '',
		});
	});

	it('ignores a slash that is not the first character, text after the caret, and code', () => {
		expect(slashRange(stateAt([paragraph('Ship /che')], 10))).toBeNull();
		expect(slashRange(stateAt([paragraph('/che')], 4))?.query).toBe('ch');
		expect(slashRange(stateAt([paragraph('/ ')], 3))).toBeNull();
		expect(slashRange(stateAt([paragraph('/Users/me')], 10))).toBeNull();
		const code = { type: 'codeBlock', content: [{ type: 'text', text: '/' }] };
		expect(slashRange(stateAt([code], 2))).toBeNull();
	});
});

describe('matchingBlocks', () => {
	it('lists every block for an empty query and narrows by label or keyword', () => {
		expect(matchingBlocks('').map(({ label }) => label)).toEqual([
			'Heading 1',
			'Heading 2',
			'Heading 3',
			'Checklist',
			'Code block',
			'Bullet list',
			'Numbered list',
			'Quote',
			'Divider',
		]);
		expect(matchingBlocks('HEAD').map(({ label }) => label)).toEqual([
			'Heading 1',
			'Heading 2',
			'Heading 3',
		]);
		expect(matchingBlocks('heading 2').map(({ label }) => label)).toEqual(['Heading 2']);
		expect(matchingBlocks('list').map(({ label }) => label)).toEqual([
			'Checklist',
			'Bullet list',
			'Numbered list',
		]);
		const single = {
			todo: 'Checklist',
			code: 'Code block',
			bullet: 'Bullet list',
			number: 'Numbered list',
			quote: 'Quote',
			divider: 'Divider',
		};
		for (const [query, label] of Object.entries(single)) {
			expect(matchingBlocks(query).map((block) => block.label)).toEqual([label]);
		}
		expect(matchingBlocks('zzz')).toEqual([]);
	});
});
