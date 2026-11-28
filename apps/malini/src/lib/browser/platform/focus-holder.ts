import type { FocusLeftWindow, FocusThief, ViewChange } from '$contract/system';

export type FocusHolder = 'renderer' | 'devtools' | 'user_view' | FocusThief;

export type FocusScene = Readonly<{
	windowFocused: boolean;
	focused: unknown;
	renderer: unknown;
	devtools: unknown;
	isStill(contents: unknown): boolean;
	heldByUser(contents: unknown): boolean;
}>;

const KEPT_CHANGES = 32;

export function focusHolder(scene: FocusScene): FocusHolder {
	const { focused } = scene;
	if (focused !== null && focused === scene.devtools) return 'devtools';
	if (!scene.windowFocused) return 'app';
	if (focused === null) return 'none';
	if (focused === scene.renderer) return 'renderer';
	if (scene.isStill(focused)) return 'still';
	return scene.heldByUser(focused) ? 'user_view' : 'view';
}

export function focusThief(holder: FocusHolder, userMayHaveLeft: boolean): FocusThief | null {
	if (holder === 'still' || holder === 'view' || holder === 'none') return holder;
	return holder === 'app' && !userMayHaveLeft ? 'app' : null;
}

export type ViewChanges = Readonly<{
	note(change: ViewChange): void;
	before(at: number): FocusLeftWindow['after'];
}>;

export function viewChanges(now: () => number = Date.now): ViewChanges {
	const changes: Array<Readonly<{ change: ViewChange; at: number }>> = [];
	return {
		note(change) {
			changes.push({ change, at: now() });
			if (changes.length > KEPT_CHANGES) changes.shift();
		},
		before(at) {
			for (let index = changes.length - 1; index >= 0; index -= 1) {
				const entry = changes[index];
				if (entry && entry.at <= at) return { change: entry.change, ms: at - entry.at };
			}
			return null;
		},
	};
}
