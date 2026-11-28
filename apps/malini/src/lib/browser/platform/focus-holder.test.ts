import { describe, expect, it } from 'vitest';
import { focusHolder, focusThief, viewChanges, type FocusScene } from './focus-holder';

const renderer = { name: 'renderer' };
const devtools = { name: 'devtools' };
const still = { name: 'still' };
const userTab = { name: 'user tab' };
const agentTab = { name: 'agent tab' };

function scene(focused: unknown, windowFocused = true): FocusScene {
	return {
		windowFocused,
		focused,
		renderer,
		devtools,
		isStill: (contents) => contents === still,
		heldByUser: (contents) => contents === userTab,
	};
}

describe('focusHolder', () => {
	it.each([
		['the renderer', scene(renderer), 'renderer'],
		['devtools, even in its own window', scene(devtools, false), 'devtools'],
		['another app', scene(renderer, false), 'app'],
		['no view', scene(null), 'none'],
		['a page still', scene(still), 'still'],
		['a tab the user pressed into', scene(userTab), 'user_view'],
		['a tab the user never pressed', scene(agentTab), 'view'],
	])('names %s', (_name, holding, holder) => {
		expect(focusHolder(holding)).toBe(holder);
	});
});

describe('focusThief', () => {
	it('blames stills, unheld tabs and no view, never the renderer, devtools or a held tab', () => {
		expect(focusThief('still', true)).toBe('still');
		expect(focusThief('view', true)).toBe('view');
		expect(focusThief('none', true)).toBe('none');
		expect(focusThief('renderer', false)).toBeNull();
		expect(focusThief('devtools', false)).toBeNull();
		expect(focusThief('user_view', false)).toBeNull();
	});

	it('blames another app only when the user did not just leave for it', () => {
		expect(focusThief('app', false)).toBe('app');
		expect(focusThief('app', true)).toBeNull();
	});
});

describe('viewChanges', () => {
	it('names the last change at or before a blur, with the milliseconds between', () => {
		let now = 100;
		const changes = viewChanges(() => now);
		expect(changes.before(100)).toBeNull();
		changes.note('still_added');
		now = 130;
		changes.note('still_shot');
		now = 190;
		changes.note('still_removed');
		expect(changes.before(150)).toEqual({ change: 'still_shot', ms: 20 });
		expect(changes.before(190)).toEqual({ change: 'still_removed', ms: 0 });
		expect(changes.before(99)).toBeNull();
	});
});
