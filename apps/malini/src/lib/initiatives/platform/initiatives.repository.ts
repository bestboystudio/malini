import { randomUUID } from 'node:crypto';
import type {
	CreateInitiativeArgs,
	Initiative,
	InitiativeDependency,
	InitiativeWorkstream,
} from '$contract/initiatives';
import type { MaliniDatabase } from '$main/db/driver';
import { all, get, intToBool, nowIso8601, run } from '$main/db/rows';
import { MaliniError, SHARED_ERROR_VERDICTS, type ErrorVerdicts } from '$main/errors';
import { latestWorkstreamTurn } from '$lib/chat/chat.platform';

const INITIATIVE_ERROR_VERDICTS = {
	...SHARED_ERROR_VERDICTS,
	'not-found': 'bug',
	'public-repository': 'expected',
	'not-on-github': 'expected',
	'no-plan-repository': 'expected',
	'plan-race': 'expected',
} as const satisfies ErrorVerdicts;

type InitiativeErrorKind = keyof typeof INITIATIVE_ERROR_VERDICTS;

export class InitiativeError extends MaliniError<InitiativeErrorKind> {
	constructor(kind: InitiativeErrorKind, message: string) {
		super('InitiativeError', INITIATIVE_ERROR_VERDICTS, kind, message);
	}
}

type InitiativeRow = {
	id: string;
	repository_full_name: string;
	title: string;
	due_on: string | null;
	done: number;
	note: string | null;
};
type DependencyRow = {
	id: string;
	initiative_id: string;
	title: string;
	done: number;
	note: string | null;
	assignee: string | null;
};
type LinkRow = { dependency_id: string; workstream_id: string };
type OrderRow = { id: string; done: number };

const INITIATIVE_COLUMNS = 'id, repository_full_name, title, due_on, done, note';

export type InitiativeChange = Readonly<{
	title?: string;
	dueOn?: string | null;
	done?: boolean;
	note?: string | null;
}>;
export type DependencyChange = Readonly<{ title?: string; done?: boolean; note?: string | null }>;

export function listInitiatives(db: MaliniDatabase): Initiative[] {
	const links = all<LinkRow>(
		db,
		`SELECT dependency_id, workstream_id FROM initiative_dependency_workstreams
		 ORDER BY created_at, rowid`,
	);
	const needs = new Map(
		[...new Set(links.map((link) => link.workstream_id))].map((workstreamId) => [
			workstreamId,
			latestWorkstreamTurn(db, workstreamId)?.need ?? null,
		]),
	);
	const workstreams = groupBy(links, 'dependency_id', (link): InitiativeWorkstream => ({
		workstreamId: link.workstream_id,
		needs: needs.get(link.workstream_id) ?? null,
	}));
	const dependencies = groupBy(
		all<DependencyRow>(
			db,
			`SELECT id, initiative_id, title, done, note, assignee
			 FROM initiative_dependencies ORDER BY position, rowid`,
		),
		'initiative_id',
		(row): InitiativeDependency => ({
			id: row.id,
			title: row.title,
			done: intToBool(row.done),
			note: row.note,
			workstreams: workstreams.get(row.id) ?? [],
			assignee: row.assignee,
		}),
	);
	return all<InitiativeRow>(
		db,
		`SELECT ${INITIATIVE_COLUMNS} FROM initiatives ORDER BY position, created_at, rowid`,
	).map((row) => ({
		id: row.id,
		repositoryFullName: row.repository_full_name,
		title: row.title,
		dueOn: row.due_on,
		done: intToBool(row.done),
		note: row.note,
		dependencies: dependencies.get(row.id) ?? [],
	}));
}

export function createInitiative(db: MaliniDatabase, initiative: CreateInitiativeArgs): void {
	const now = nowIso8601();
	const id = randomUUID();
	db.transaction(() => {
		run(
			db,
			`INSERT INTO initiatives (id, repository_full_name, title, position, created_at, updated_at)
			 SELECT ?, ?, ?, COUNT(*), ?, ? FROM initiatives WHERE repository_full_name = ? COLLATE NOCASE`,
			id,
			initiative.repositoryFullName,
			initiative.title,
			now,
			now,
			initiative.repositoryFullName,
		);
		if (initiative.after !== undefined) {
			const order = outcomeOrder(db, initiative.repositoryFullName);
			placeOutcomes(db, moved(order, id, ids(order).indexOf(initiative.after) + 1));
		}
	});
}

export function updateInitiative(db: MaliniDatabase, id: string, change: InitiativeChange): void {
	const current = initiativeRow(db, id);
	db.transaction(() => {
		run(
			db,
			'UPDATE initiatives SET title = ?, due_on = ?, done = ?, note = ?, updated_at = ? WHERE id = ?',
			change.title ?? current.title,
			change.dueOn === undefined ? current.due_on : change.dueOn,
			change.done ?? intToBool(current.done),
			change.note === undefined ? current.note : change.note,
			nowIso8601(),
			id,
		);
		if (change.done === undefined || change.done === intToBool(current.done)) return;
		run(db, 'UPDATE initiative_dependencies SET done = ? WHERE initiative_id = ?', change.done, id);
		placeOutcomes(db, toBoundary(outcomeOrder(db, current.repository_full_name), id));
	});
}

export function deleteInitiative(db: MaliniDatabase, id: string): void {
	initiativeRow(db, id);
	run(db, 'DELETE FROM initiatives WHERE id = ?', id);
}

export function moveInitiative(db: MaliniDatabase, id: string, index: number): void {
	const current = initiativeRow(db, id);
	placeOutcomes(db, moved(outcomeOrder(db, current.repository_full_name), id, index));
}

export function indentInitiative(db: MaliniDatabase, id: string): void {
	const current = initiativeRow(db, id);
	const order = ids(outcomeOrder(db, current.repository_full_name));
	const parent = order[order.indexOf(id) - 1];
	if (parent === undefined) {
		throw new InitiativeError('invalid-argument', 'the first outcome has nothing to nest under');
	}
	if (dependencyOrder(db, id).length > 0) {
		throw new InitiativeError('invalid-argument', 'an outcome with dependencies stays an outcome');
	}
	db.transaction(() => {
		run(db, 'DELETE FROM initiatives WHERE id = ?', id);
		run(
			db,
			`INSERT INTO initiative_dependencies (id, initiative_id, title, done, note, position, created_at)
			 SELECT ?, ?, ?, ?, ?, COUNT(*), ? FROM initiative_dependencies WHERE initiative_id = ?`,
			id,
			parent,
			current.title,
			current.done,
			current.note,
			nowIso8601(),
			parent,
		);
		settleOutcome(db, parent);
	});
}

export function addDependency(
	db: MaliniDatabase,
	initiativeId: string,
	title: string,
	after?: string,
): void {
	initiativeRow(db, initiativeId);
	const id = randomUUID();
	db.transaction(() => {
		run(
			db,
			`INSERT INTO initiative_dependencies (id, initiative_id, title, done, position, created_at)
			 SELECT ?, ?, ?, 0, COUNT(*), ? FROM initiative_dependencies WHERE initiative_id = ?`,
			id,
			initiativeId,
			title,
			nowIso8601(),
			initiativeId,
		);
		if (after !== undefined) {
			const order = dependencyOrder(db, initiativeId);
			placeDependencies(db, moved(order, id, ids(order).indexOf(after) + 1));
		}
		settleOutcome(db, initiativeId);
	});
}

export function updateDependency(db: MaliniDatabase, id: string, change: DependencyChange): void {
	const current = dependencyRow(db, id);
	db.transaction(() => {
		run(
			db,
			'UPDATE initiative_dependencies SET title = ?, done = ?, note = ? WHERE id = ?',
			change.title ?? current.title,
			change.done ?? intToBool(current.done),
			change.note === undefined ? current.note : change.note,
			id,
		);
		if (change.done !== undefined && change.done !== intToBool(current.done)) {
			settleDependency(db, id);
		}
		touch(db, current.initiative_id);
	});
}

export function settleDependency(db: MaliniDatabase, id: string): void {
	const { initiative_id: initiativeId } = dependencyRow(db, id);
	placeDependencies(db, toBoundary(dependencyOrder(db, initiativeId), id));
	settleOutcome(db, initiativeId);
}

export function deleteDependency(db: MaliniDatabase, id: string): void {
	const current = dependencyRow(db, id);
	db.transaction(() => {
		run(db, 'DELETE FROM initiative_dependencies WHERE id = ?', id);
		settleOutcome(db, current.initiative_id);
		touch(db, current.initiative_id);
	});
}

export function moveDependency(
	db: MaliniDatabase,
	id: string,
	initiativeId: string,
	index: number,
): void {
	const current = dependencyRow(db, id);
	initiativeRow(db, initiativeId);
	db.transaction(() => {
		run(db, 'UPDATE initiative_dependencies SET initiative_id = ? WHERE id = ?', initiativeId, id);
		placeDependencies(db, moved(dependencyOrder(db, initiativeId), id, index));
		settleOutcome(db, initiativeId);
		if (current.initiative_id !== initiativeId) settleOutcome(db, current.initiative_id);
	});
}

export function outdentDependency(db: MaliniDatabase, id: string): void {
	const current = dependencyRow(db, id);
	const parent = initiativeRow(db, current.initiative_id);
	const siblings = ids(dependencyOrder(db, parent.id));
	const following = siblings.slice(siblings.indexOf(id) + 1);
	db.transaction(() => {
		const now = nowIso8601();
		run(
			db,
			`INSERT INTO initiatives (id, repository_full_name, title, done, note, position, created_at,
			 updated_at) SELECT ?, ?, ?, ?, ?, COUNT(*), ?, ? FROM initiatives
			 WHERE repository_full_name = ? COLLATE NOCASE`,
			id,
			parent.repository_full_name,
			current.title,
			current.done,
			current.note,
			now,
			now,
			parent.repository_full_name,
		);
		run(db, 'DELETE FROM initiative_dependencies WHERE id = ?', id);
		for (const dependency of following) {
			run(db, 'UPDATE initiative_dependencies SET initiative_id = ? WHERE id = ?', id, dependency);
		}
		placeDependencies(db, following);
		const order = outcomeOrder(db, parent.repository_full_name);
		placeOutcomes(db, moved(order, id, ids(order).indexOf(parent.id) + 1));
		settleOutcome(db, parent.id);
		settleOutcome(db, id);
	});
}

export function initiativeRepository(db: MaliniDatabase, id: string): string {
	return initiativeRow(db, id).repository_full_name;
}

export function dependencyRepository(db: MaliniDatabase, id: string): string {
	return initiativeRepository(db, dependencyRow(db, id).initiative_id);
}

export function linkWorkstream(
	db: MaliniDatabase,
	dependencyId: string,
	workstreamId: string,
): void {
	const current = dependencyRow(db, dependencyId);
	run(
		db,
		`INSERT OR IGNORE INTO initiative_dependency_workstreams (dependency_id, workstream_id, created_at)
		 VALUES (?, ?, ?)`,
		dependencyId,
		workstreamId,
		nowIso8601(),
	);
	touch(db, current.initiative_id);
}

function settleOutcome(db: MaliniDatabase, initiativeId: string): void {
	const dependencies = dependencyOrder(db, initiativeId);
	const current = initiativeRow(db, initiativeId);
	if (dependencies.length === 0) return;
	const done = dependencies.every((dependency) => dependency.done === 1);
	if (done === intToBool(current.done)) return;
	run(
		db,
		'UPDATE initiatives SET done = ?, updated_at = ? WHERE id = ?',
		done,
		nowIso8601(),
		initiativeId,
	);
	placeOutcomes(db, toBoundary(outcomeOrder(db, current.repository_full_name), initiativeId));
}

function outcomeOrder(db: MaliniDatabase, repositoryFullName: string): OrderRow[] {
	return all<OrderRow>(
		db,
		`SELECT id, done FROM initiatives WHERE repository_full_name = ? COLLATE NOCASE
		 ORDER BY position, created_at, rowid`,
		repositoryFullName,
	);
}

function dependencyOrder(db: MaliniDatabase, initiativeId: string): OrderRow[] {
	return all<OrderRow>(
		db,
		'SELECT id, done FROM initiative_dependencies WHERE initiative_id = ? ORDER BY position, rowid',
		initiativeId,
	);
}

function placeOutcomes(db: MaliniDatabase, order: readonly string[]): void {
	order.forEach((id, position) => {
		run(db, 'UPDATE initiatives SET position = ? WHERE id = ?', position, id);
	});
}

function placeDependencies(db: MaliniDatabase, order: readonly string[]): void {
	order.forEach((id, position) => {
		run(db, 'UPDATE initiative_dependencies SET position = ? WHERE id = ?', position, id);
	});
}

function ids(order: readonly OrderRow[]): string[] {
	return order.map(({ id }) => id);
}

function moved(order: readonly OrderRow[], id: string, index: number): string[] {
	const rest = ids(order).filter((other) => other !== id);
	rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
	return rest;
}

function toBoundary(order: readonly OrderRow[], id: string): string[] {
	const boundary = order.filter((row) => row.id !== id && row.done === 1).length;
	return moved(order, id, boundary);
}

function initiativeRow(db: MaliniDatabase, id: string): InitiativeRow {
	const row = get<InitiativeRow>(
		db,
		`SELECT ${INITIATIVE_COLUMNS} FROM initiatives WHERE id = ?`,
		id,
	);
	if (!row) throw unknownInitiative(id);
	return row;
}

function dependencyRow(db: MaliniDatabase, id: string): DependencyRow {
	const row = get<DependencyRow>(
		db,
		`SELECT id, initiative_id, title, done, note, assignee
		 FROM initiative_dependencies WHERE id = ?`,
		id,
	);
	if (!row) throw new InitiativeError('not-found', `no initiative dependency ${id}`);
	return row;
}

function touch(db: MaliniDatabase, initiativeId: string): void {
	run(db, 'UPDATE initiatives SET updated_at = ? WHERE id = ?', nowIso8601(), initiativeId);
}

function unknownInitiative(id: string): InitiativeError {
	return new InitiativeError('not-found', `no initiative ${id}`);
}

function groupBy<Row, Key extends keyof Row, Item>(
	rows: readonly Row[],
	key: Key,
	item: (row: Row) => Item,
): Map<Row[Key], Item[]> {
	const groups = new Map<Row[Key], Item[]>();
	for (const row of rows) {
		const group = groups.get(row[key]);
		if (group) group.push(item(row));
		else groups.set(row[key], [item(row)]);
	}
	return groups;
}
