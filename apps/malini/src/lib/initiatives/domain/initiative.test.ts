import { describe, expect, it } from 'vitest';
import {
	dependenciesFinished,
	dependencyState,
	initiativeFinished,
	initiativeProgress,
	isDay,
	type Initiative,
	type InitiativeDependency,
	type StandingOf,
	type WorkstreamDot,
} from './initiative';

const dots: Readonly<Record<string, WorkstreamDot>> = {
	merged: 'merged',
	needs: 'needs',
	running: 'running',
	archived: 'archived',
};

const standingOf: StandingOf = (workstreamId) => {
	const dot = dots[workstreamId];
	return dot
		? {
				dot,
				label: dot,
				name: workstreamId,
				repositoryFullName: null,
				pullRequestNumber: null,
				open: true,
			}
		: null;
};

function dependency(workstreamIds: readonly string[], done = false): InitiativeDependency {
	return {
		id: workstreamIds.join('+') || 'none',
		title: 'Step',
		done,
		note: null,
		workstreams: workstreamIds.map((workstreamId) => ({ workstreamId, needs: null })),
		assignee: null,
	};
}

function initiative(
	dueOn: string | null,
	dependencies: readonly InitiativeDependency[],
	done = false,
): Initiative {
	return {
		id: `i-${dueOn}`,
		repositoryFullName: 'bestboyhq/grip',
		title: 'Outcome',
		dueOn,
		done,
		note: null,
		dependencies,
	};
}

describe('dependencyState', () => {
	it('is ticked by hand only while no workstream counts', () => {
		expect(dependencyState(dependency([]), standingOf)).toBe('todo');
		expect(dependencyState(dependency([], true), standingOf)).toBe('done');
		expect(dependencyState(dependency(['archived', 'gone'], true), standingOf)).toBe('done');
	});

	it('is merged once every counted workstream merges', () => {
		expect(dependencyState(dependency(['merged', 'archived']), standingOf)).toBe('merged');
		expect(dependencyState(dependency(['merged', 'running']), standingOf)).toBe('running');
		expect(dependencyState(dependency(['running', 'needs'], true), standingOf)).toBe('needs');
	});
});

describe('progress', () => {
	it('counts finished dependencies and the ones that need you', () => {
		const launch = initiative('2026-11-20', [
			dependency(['merged']),
			dependency(['needs']),
			dependency([], true),
		]);
		expect(initiativeProgress(launch, standingOf)).toEqual({
			done: 2,
			total: 3,
			needsYou: 1,
		});
	});
});

describe('initiativeFinished', () => {
	it('is finished by its own tick, or once it has dependencies and all of them are done', () => {
		expect(initiativeFinished(initiative(null, []), standingOf)).toBe(false);
		expect(initiativeFinished(initiative(null, [], true), standingOf)).toBe(true);
		expect(initiativeFinished(initiative(null, [dependency([])], true), standingOf)).toBe(true);
		expect(initiativeFinished(initiative(null, [dependency(['running'])]), standingOf)).toBe(false);
		const merged = initiative(null, [dependency(['merged']), dependency([], true)]);
		expect(initiativeFinished(merged, standingOf)).toBe(true);
		expect(dependenciesFinished(merged, standingOf)).toBe(true);
		expect(dependenciesFinished(initiative(null, [], true), standingOf)).toBe(false);
	});
});

describe('days', () => {
	it('refuses dates that do not exist', () => {
		expect(isDay('2026-02-30')).toBe(false);
		expect(isDay('2026-11-20')).toBe(true);
	});
});
