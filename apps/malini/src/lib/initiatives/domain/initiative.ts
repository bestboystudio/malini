import type { Initiative, InitiativeDependency } from '$contract/initiatives';

export type { Initiative, InitiativeDependency, InitiativeWorkstream } from '$contract/initiatives';

export type WorkstreamDot = 'merged' | 'needs' | 'failed' | 'running' | 'idle' | 'archived';

export type WorkstreamStanding = Readonly<{
	dot: WorkstreamDot;
	label: string;
	name: string;
	repositoryFullName: string | null;
	pullRequestNumber: number | null;
	open: boolean;
}>;

export type StandingOf = (workstreamId: string) => WorkstreamStanding | null;

export type DependencyState = 'todo' | 'done' | 'merged' | 'needs' | 'failed' | 'running' | 'idle';

export type InitiativeProgress = Readonly<{ done: number; total: number; needsYou: number }>;

const OPEN_ORDER = ['needs', 'failed', 'running', 'idle'] as const;

export function dependencyState(
	dependency: InitiativeDependency,
	standingOf: StandingOf,
): DependencyState {
	const dots = dependency.workstreams
		.map(({ workstreamId }) => standingOf(workstreamId)?.dot ?? 'archived')
		.filter((dot) => dot !== 'archived');
	if (dots.length === 0) return dependency.done ? 'done' : 'todo';
	return OPEN_ORDER.find((dot) => dots.includes(dot)) ?? 'merged';
}

export function isFinished(state: DependencyState): boolean {
	return state === 'done' || state === 'merged';
}

export function initiativeProgress(
	initiative: Initiative,
	standingOf: StandingOf,
): InitiativeProgress {
	const states = initiative.dependencies.map((dependency) =>
		dependencyState(dependency, standingOf),
	);
	return {
		done: states.filter(isFinished).length,
		total: states.length,
		needsYou: states.filter((state) => state === 'needs').length,
	};
}

export function dependenciesFinished(initiative: Initiative, standingOf: StandingOf): boolean {
	const { done, total } = initiativeProgress(initiative, standingOf);
	return total > 0 && done === total;
}

export function initiativeFinished(initiative: Initiative, standingOf: StandingOf): boolean {
	return initiative.done || dependenciesFinished(initiative, standingOf);
}

export function localDay(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const dayOfMonth = String(date.getDate()).padStart(2, '0');
	return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

export function dateOf(day: string): Date {
	const [year = 0, month = 1, dayOfMonth = 1] = day.split('-').map(Number);
	return new Date(year, month - 1, dayOfMonth);
}

export function isDay(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && localDay(dateOf(value)) === value;
}
