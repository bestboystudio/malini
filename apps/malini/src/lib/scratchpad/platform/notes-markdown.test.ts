import { describe, expect, it } from 'vitest';
import { markdownToNotes, notesSchema, notesToMarkdown } from './notes-markdown';

const NOTES = {
	type: 'doc',
	content: [
		{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Launch' }] },
		{
			type: 'paragraph',
			content: [
				{ type: 'text', text: 'Ship ' },
				{ type: 'text', marks: [{ type: 'bold' }], text: 'v2' },
				{ type: 'text', text: ' with *stars* and a_b' },
				{ type: 'hardBreak' },
				{ type: 'text', marks: [{ type: 'code' }], text: 'pnpm dist' },
			],
		},
		{
			type: 'taskList',
			content: [
				{
					type: 'taskItem',
					attrs: { checked: true },
					content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Write the ADR' }] }],
				},
				{
					type: 'taskItem',
					attrs: { checked: false },
					content: [
						{ type: 'paragraph', content: [{ type: 'text', text: 'Tell the team' }] },
						{
							type: 'taskList',
							content: [
								{
									type: 'taskItem',
									attrs: { checked: false },
									content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Slack' }] }],
								},
							],
						},
					],
				},
			],
		},
		{
			type: 'bulletList',
			content: [
				{
					type: 'listItem',
					content: [{ type: 'paragraph', content: [{ type: 'text', text: '[ ] not a task' }] }],
				},
			],
		},
		{
			type: 'orderedList',
			attrs: { start: 3, type: null },
			content: [
				{
					type: 'listItem',
					content: [{ type: 'paragraph', content: [{ type: 'text', text: 'c' }] }],
				},
				{
					type: 'listItem',
					content: [{ type: 'paragraph', content: [{ type: 'text', text: 'd' }] }],
				},
			],
		},
		{
			type: 'blockquote',
			content: [{ type: 'paragraph', content: [{ type: 'text', text: 'said' }] }],
		},
		{
			type: 'codeBlock',
			attrs: { language: 'sh' },
			content: [{ type: 'text', text: 'pnpm check' }],
		},
		{ type: 'horizontalRule' },
		{
			type: 'paragraph',
			content: [{ type: 'text', marks: [{ type: 'italic' }, { type: 'strike' }], text: 'old' }],
		},
	],
};

describe('notes as markdown', () => {
	it('writes CommonMark that GitHub renders with checkboxes', () => {
		expect(notesToMarkdown(JSON.stringify(NOTES))).toBe(
			[
				'## Launch',
				'',
				'Ship **v2** with \\*stars\\* and a_b\\',
				'`pnpm dist`',
				'',
				'- [x] Write the ADR',
				'- [ ] Tell the team',
				'  - [ ] Slack',
				'',
				'* \\[ \\] not a task',
				'',
				'3. c',
				'4. d',
				'',
				'> said',
				'',
				'```sh',
				'pnpm check',
				'```',
				'',
				'---',
				'',
				'*~~old~~*',
				'',
			].join('\n'),
		);
	});

	it('reads its own markdown back into the same document', () => {
		const text = notesToMarkdown(JSON.stringify(NOTES));
		expect(JSON.parse(markdownToNotes(text))).toEqual(notesSchema.nodeFromJSON(NOTES).toJSON());
		expect(notesToMarkdown(markdownToNotes(text))).toBe(text);
	});

	it('reads what a teammate writes on GitHub', () => {
		expect(JSON.parse(markdownToNotes('#### Deep\n\n- [X] done\n- [ ]\n\n1) one'))).toEqual({
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Deep' }] },
				{
					type: 'taskList',
					content: [
						{
							type: 'taskItem',
							attrs: { checked: true },
							content: [{ type: 'paragraph', content: [{ type: 'text', text: 'done' }] }],
						},
						{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] },
					],
				},
				{
					type: 'orderedList',
					attrs: { start: 1, type: null },
					content: [
						{
							type: 'listItem',
							content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
						},
					],
				},
			],
		});
	});

	it('keeps lists that touch apart', () => {
		const one = {
			type: 'listItem',
			content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
		};
		const content = JSON.stringify({
			type: 'doc',
			content: [
				{ type: 'orderedList', attrs: { start: 1 }, content: [one] },
				{ type: 'orderedList', attrs: { start: 1 }, content: [one] },
				{ type: 'bulletList', content: [one] },
				{ type: 'bulletList', content: [one] },
				{ type: 'orderedList', attrs: { start: 1 }, content: [one] },
			],
		});
		const text = notesToMarkdown(content);
		expect(text).toBe('1. a\n\n\n1) a\n\n- a\n\n\n* a\n\n1. a\n');
		expect(notesToMarkdown(markdownToNotes(text))).toBe(text);
	});

	it('treats no notes as an empty file', () => {
		expect(notesToMarkdown(null)).toBe('');
		expect(notesToMarkdown(JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }))).toBe(
			'',
		);
		expect(JSON.parse(markdownToNotes(''))).toEqual({
			type: 'doc',
			content: [{ type: 'paragraph' }],
		});
	});
});
