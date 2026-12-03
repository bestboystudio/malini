import { describe, expect, it } from 'vitest';
import type { Initiative, InitiativeDependency } from '$contract/initiatives';
import {
	checklistRows,
	dragBlocks,
	dropLine,
	dropTarget,
	foldAt,
	siblingIndex,
	subtreeSpan,
	withDraft,
} from './checklist';
import type { StandingOf } from './initiative';

const standingOf: StandingOf = (workstreamId) =>
	workstreamId === 'merged-ws'
		? {
				dot: 'merged',
				label: 'Merged',
				name: 'ws',
				repositoryFullName: null,
				pullRequestNumber: 1,
				open: false,
			}
		: null;

function step(
	id: string,
	done = false,
	workstreamIds: readonly string[] = [],
): InitiativeDependency {
	return {
		id,
		title: id,
		done,
		note: null,
		workstreams: workstreamIds.map((workstreamId) => ({ workstreamId, needs: null })),
		assignee: null,
	};
}

function outcome(id: string, done: boolean, dependencies: InitiativeDependency[] = []): Initiative {
	return {
		id,
		repositoryFullName: 'acme/web',
		title: id,
		dueOn: null,
		done,
		note: null,
		dependencies,
	};
}

const plan = [
	outcome('launch', false, [step('docs', true), step('demo'), step('blog')]),
	outcome('shipped', true, [step('old', true)]),
	outcome('pricing', false),
];

const ids = (rows: readonly { id: string }[]): string[] => rows.map(({ id }) => id);

describe('checklistRows', () => {
	it('puts finished outcomes and steps first, keeps the rest in order, and marks a half-done outcome mixed', () => {
		const rows = checklistRows(plan, standingOf);
		expect(ids(rows)).toEqual(['shipped', 'old', 'launch', 'docs', 'demo', 'blog', 'pricing']);
		expect(rows.map(({ depth }) => depth)).toEqual([0, 1, 0, 1, 1, 1, 0]);
		expect(rows[2]).toMatchObject({ done: false, mixed: true, locked: false });
		expect(foldAt(rows)).toBe(2);
		expect(subtreeSpan(rows, 2)).toBe(4);
		expect(siblingIndex(rows, 'pricing')).toBe(2);
		expect(siblingIndex(rows, 'blog')).toBe(2);
	});

	it('locks a step a workstream owns and an outcome finished by merges alone', () => {
		const rows = checklistRows(
			[outcome('ship', false, [step('merge', false, ['merged-ws'])])],
			standingOf,
		);
		expect(rows[0]).toMatchObject({ done: true, locked: true });
		expect(rows[1]).toMatchObject({ done: true, locked: true });
	});

	it('places a draft after a row, after a subtree or at the end', () => {
		const rows = checklistRows(plan, standingOf);
		expect(ids(withDraft(rows, { parentId: null, after: 'launch' }))[6]).toBe('draft');
		expect(ids(withDraft(rows, { parentId: 'launch', after: 'docs' }))[4]).toBe('draft');
		expect(ids(withDraft(rows, { parentId: 'launch', after: undefined }))[6]).toBe('draft');
		expect(ids(withDraft(rows, { parentId: null, after: undefined })).at(-1)).toBe('draft');
		expect(withDraft(rows, null)).toEqual(rows);
	});
});

describe('dragBlocks', () => {
	const rows = checklistRows(plan, standingOf);

	it('gives an outcome the open subtrees, a step every open row after the first outcome, and a done row nothing', () => {
		expect(dragBlocks(rows, 'pricing')).toEqual([
			{ at: 2, span: 4 },
			{ at: 6, span: 1 },
		]);
		expect(dragBlocks(rows, 'demo').map(({ at }) => at)).toEqual([3, 4, 5, 6]);
		expect(dragBlocks(rows, 'shipped')).toEqual([]);
	});

	it('lands a block before the one it passed going up and after the one it passed going down', () => {
		const blocks = dragBlocks(rows, 'pricing');
		expect(dropLine(blocks, 1, 0)).toBe(2);
		expect(dropLine(blocks, 0, 1)).toBe(7);
		expect(dropLine(blocks, 1, 1)).toBeNull();
		expect(dropLine(dragBlocks(rows, 'demo'), 1, 3)).toBe(7);
	});
});

describe('dropTarget', () => {
	const rows = checklistRows(plan, standingOf);

	it('snaps an outcome to outcome boundaries below the fold and skips its own slot', () => {
		expect(dropTarget(rows, 'pricing', 3)).toEqual({ kind: 'outcome', index: 1, line: 2 });
		expect(dropTarget(rows, 'pricing', 0)).toEqual({ kind: 'outcome', index: 1, line: 2 });
		expect(dropTarget(rows, 'pricing', 7)).toBeNull();
		expect(dropTarget(rows, 'launch', 7)).toEqual({ kind: 'outcome', index: 2, line: 7 });
		expect(dropTarget(rows, 'launch', 4)).toBeNull();
		expect(dropTarget(rows, 'shipped', 7)).toBeNull();
	});

	it('drops a step under the outcome above the line, at the index the line names', () => {
		expect(dropTarget(rows, 'blog', 3)).toEqual({
			kind: 'dependency',
			initiativeId: 'launch',
			index: 0,
			line: 3,
		});
		expect(dropTarget(rows, 'demo', 6)).toEqual({
			kind: 'dependency',
			initiativeId: 'launch',
			index: 2,
			line: 6,
		});
		expect(dropTarget(rows, 'docs', 6)).toBeNull();
		expect(dropTarget(rows, 'demo', 7)).toEqual({
			kind: 'dependency',
			initiativeId: 'pricing',
			index: 0,
			line: 7,
		});
		expect(dropTarget(rows, 'demo', 2)).toEqual({
			kind: 'dependency',
			initiativeId: 'launch',
			index: 0,
			line: 3,
		});
		expect(dropTarget(rows, 'demo', 4)).toBeNull();
	});
});
