import type { Initiative, InitiativeDependency } from '$contract/initiatives';
import { dependencyState, initiativeFinished, isFinished, type StandingOf } from './initiative';

export type ChecklistRow = Readonly<{
	id: string;
	title: string;
	depth: 0 | 1;
	done: boolean;
	mixed: boolean;
	locked: boolean;
	initiativeId: string;
	dependencyId: string | null;
}>;

export type Draft = Readonly<{ parentId: string | null; after: string | undefined }>;

export type DropTarget =
	| Readonly<{ kind: 'outcome'; index: number; line: number }>
	| Readonly<{ kind: 'dependency'; initiativeId: string; index: number; line: number }>;

export type Block = Readonly<{ at: number; span: number }>;

export const DRAFT_ID = 'draft';

export function checklistRows(
	initiatives: readonly Initiative[],
	standingOf: StandingOf,
): ChecklistRow[] {
	const outcomes = initiatives.map((initiative) => ({
		initiative,
		done: initiativeFinished(initiative, standingOf),
	}));
	return finishedFirst(outcomes).flatMap(({ initiative, done }) => {
		const steps = finishedFirst(
			initiative.dependencies.map((dependency) => {
				const state = dependencyState(dependency, standingOf);
				return {
					dependency,
					done: isFinished(state),
					locked: state !== 'todo' && state !== 'done',
				};
			}),
		);
		return [
			{
				id: initiative.id,
				title: initiative.title,
				depth: 0,
				done,
				mixed: !done && steps.some((step) => step.done),
				locked: done && !initiative.done,
				initiativeId: initiative.id,
				dependencyId: null,
			} satisfies ChecklistRow,
			...steps.map(({ dependency, done: stepDone, locked }): ChecklistRow => ({
				id: dependency.id,
				title: dependency.title,
				depth: 1,
				done: stepDone,
				mixed: false,
				locked,
				initiativeId: initiative.id,
				dependencyId: dependency.id,
			})),
		];
	});
}

export function withDraft(rows: readonly ChecklistRow[], draft: Draft | null): ChecklistRow[] {
	if (draft === null) return [...rows];
	const row: ChecklistRow = {
		id: DRAFT_ID,
		title: '',
		depth: draft.parentId === null ? 0 : 1,
		done: false,
		mixed: false,
		locked: false,
		initiativeId: draft.parentId ?? '',
		dependencyId: null,
	};
	const at = draftIndex(rows, draft);
	return [...rows.slice(0, at), row, ...rows.slice(at)];
}

export function foldAt(rows: readonly ChecklistRow[]): number {
	const first = rows.findIndex((row) => row.depth === 0 && !row.done);
	return first === -1 ? rows.length : first;
}

export function subtreeSpan(rows: readonly ChecklistRow[], index: number): number {
	const depth = rows[index]?.depth ?? 1;
	let span = 1;
	while (depth === 0 && rows[index + span]?.depth === 1) span += 1;
	return span;
}

export function siblingIndex(rows: readonly ChecklistRow[], id: string): number {
	const index = rows.findIndex((row) => row.id === id);
	const row = rows[index];
	if (!row) return -1;
	if (row.depth === 0) return rows.slice(0, index).filter((other) => other.depth === 0).length;
	return rows
		.slice(0, index)
		.filter((other) => other.depth === 1 && other.initiativeId === row.initiativeId).length;
}

export function dragBlocks(rows: readonly ChecklistRow[], id: string): Block[] {
	const row = rows.find((other) => other.id === id);
	if (!row || row.done) return [];
	const span = (at: number): number => (row.depth === 0 ? subtreeSpan(rows, at) : 1);
	const blocks: Block[] = [];
	for (let at = foldAt(rows) + row.depth; at < rows.length; at += span(at)) {
		blocks.push({ at, span: span(at) });
	}
	return blocks;
}

export function dropLine(blocks: readonly Block[], from: number, to: number): number | null {
	const block = blocks[to];
	if (!block || to === from) return null;
	return to < from ? block.at : block.at + block.span;
}

export function dropTarget(
	rows: readonly ChecklistRow[],
	fromId: string,
	line: number,
): DropTarget | null {
	const from = rows.findIndex((row) => row.id === fromId);
	const row = rows[from];
	if (!row || row.done) return null;
	const span = subtreeSpan(rows, from);
	const lines = dropLines(rows, row.depth);
	const snapped = lines.reduce(
		(best, candidate) => (Math.abs(candidate - line) < Math.abs(best - line) ? candidate : best),
		lines[0] ?? -1,
	);
	if (snapped < 0 || (snapped >= from && snapped <= from + span)) return null;
	const before = rows.slice(0, snapped);
	if (row.depth === 0) {
		const index = before.filter((other) => other.depth === 0 && other.id !== fromId).length;
		return { kind: 'outcome', index, line: snapped };
	}
	const above = rows[snapped - 1];
	if (!above) return null;
	const initiativeId = above.initiativeId;
	const index = before.filter(
		(other) => other.depth === 1 && other.initiativeId === initiativeId && other.id !== fromId,
	).length;
	return { kind: 'dependency', initiativeId, index, line: snapped };
}

function dropLines(rows: readonly ChecklistRow[], depth: 0 | 1): number[] {
	const fold = foldAt(rows);
	const lines: number[] = [];
	for (let line = fold; line <= rows.length; line += 1) {
		const next = rows[line];
		if (depth === 0 && next && next.depth !== 0) continue;
		if (depth === 1 && line === fold) continue;
		lines.push(line);
	}
	return lines;
}

function draftIndex(rows: readonly ChecklistRow[], draft: Draft): number {
	if (draft.parentId === null) {
		if (draft.after === undefined) return rows.length;
		const at = rows.findIndex((row) => row.id === draft.after);
		return at === -1 ? rows.length : at + subtreeSpan(rows, at);
	}
	const parent = rows.findIndex((row) => row.id === draft.parentId);
	if (parent === -1) return rows.length;
	if (draft.after === undefined) return parent + subtreeSpan(rows, parent);
	const at = rows.findIndex((row) => row.id === draft.after);
	return at === -1 ? parent + subtreeSpan(rows, parent) : at + 1;
}

function finishedFirst<T extends Readonly<{ done: boolean }>>(list: readonly T[]): T[] {
	return [...list.filter((item) => item.done), ...list.filter((item) => !item.done)];
}

export type { Initiative, InitiativeDependency };
