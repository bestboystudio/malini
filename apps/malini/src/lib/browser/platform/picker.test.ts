import { describe, expect, it } from 'vitest';
import type { PageImage, Rectangle } from './page';
import { cropArea, pickElement, type PickerPage } from './picker';
import type { PickerCommand } from './picker-page';

const ELEMENT = {
	kind: 'element',
	domPath: 'main#app > button.buy',
	rect: { top: 100, left: 50, width: 200, height: 40 },
	scroll: { x: 0, y: 300 },
	html: '<button class="buy">Buy</button>',
	text: 'Buy',
	url: 'http://localhost:5173/pricing',
	viewport: { width: 1280, height: 800 },
};

const AREA = {
	kind: 'area',
	rect: { top: 20, left: 30, width: 300.4, height: 150.6 },
	scroll: { x: 10, y: 0 },
	url: 'http://localhost:5173/game',
	viewport: { width: 1280, height: 800 },
};

const PNG: PageImage = {
	isEmpty: () => false,
	getSize: () => ({ width: 10, height: 10 }),
	resize: () => PNG,
	toPNG: () => Buffer.from('pick png'),
	toJPEG: () => Buffer.from('pick jpeg'),
	toBitmap: () => Buffer.alloc(400),
};

const EMPTY: PageImage = { ...PNG, isEmpty: () => true };

interface Script {
	readonly selections: unknown[];
	readonly answers: Array<unknown | Promise<unknown>>;
	readonly source?: unknown;
	readonly image?: PageImage;
}

function scriptedPage(script: Script) {
	const commands: PickerCommand['kind'][] = [];
	const captures: Rectangle[] = [];
	const page: PickerPage = {
		run: async (command) => {
			commands.push(command.kind);
			if (command.kind === 'select') return script.selections.shift();
			if (command.kind === 'comment') return script.answers.shift();
			return null;
		},
		readSource: async () => script.source ?? null,
		capture: async (area) => {
			captures.push(area);
			return script.image ?? PNG;
		},
		zoomFactor: () => 2,
	};
	return { page, commands, captures };
}

const signal = (): AbortSignal => new AbortController().signal;

describe('pickElement', () => {
	it('hands back an element with its comment, its source, its page box and a padded crop', async () => {
		const { page, commands, captures } = scriptedPage({
			selections: [ELEMENT],
			answers: [{ kind: 'add', comment: '  Make it green  ' }],
			source: 'src/routes/pricing/+page.svelte:42',
		});

		await expect(pickElement(page, signal())).resolves.toEqual({
			reference: {
				url: 'http://localhost:5173/pricing',
				rect: { top: 400, left: 50, width: 200, height: 40 },
				domPath: 'main#app > button.buy',
				html: '<button class="buy">Buy</button>',
				text: 'Buy',
				source: 'src/routes/pricing/+page.svelte:42',
				comment: 'Make it green',
			},
			screenshot: { mediaType: 'image/png', base64: Buffer.from('pick png').toString('base64') },
		});
		expect(captures).toEqual([{ x: 84, y: 184, width: 432, height: 112 }]);
		expect(commands).toEqual(['select', 'comment', 'end']);
	});

	it('hands back an area with no markup and a crop of exactly what was dragged', async () => {
		const { page, captures } = scriptedPage({
			selections: [AREA],
			answers: [{ kind: 'add', comment: '' }],
			source: 'never read',
		});

		const pick = await pickElement(page, signal());

		expect(pick?.reference).toEqual({
			url: 'http://localhost:5173/game',
			rect: { top: 20, left: 40, width: 300.4, height: 150.6 },
		});
		expect(captures).toEqual([{ x: 60, y: 40, width: 601, height: 302 }]);
	});

	it('goes back to picking when the comment box is dismissed, and keeps the second pick', async () => {
		const { page, commands } = scriptedPage({
			selections: [ELEMENT, AREA],
			answers: [{ kind: 'reselect' }, { kind: 'add', comment: 'This one' }],
		});

		const pick = await pickElement(page, signal());

		expect(pick?.reference.url).toBe('http://localhost:5173/game');
		expect(pick?.reference.comment).toBe('This one');
		expect(commands).toEqual(['select', 'comment', 'select', 'comment', 'end']);
	});

	it('ends with nothing when the user leaves pick mode', async () => {
		const { page, commands } = scriptedPage({ selections: [null], answers: [] });

		await expect(pickElement(page, signal())).resolves.toBeNull();
		expect(commands).toEqual(['select', 'end']);
	});

	it('ends with nothing when the pick is cancelled while the comment box is open', async () => {
		const controller = new AbortController();
		const { page, commands } = scriptedPage({
			selections: [ELEMENT],
			answers: [new Promise(() => undefined)],
		});

		const picking = pickElement(page, controller.signal);
		await expect.poll(() => commands).toContain('comment');
		controller.abort();

		await expect(picking).resolves.toBeNull();
		expect(commands.at(-1)).toBe('end');
	});

	it('says so when the browser hands back an empty frame', async () => {
		const { page, commands } = scriptedPage({
			selections: [ELEMENT],
			answers: [{ kind: 'add', comment: '' }],
			image: EMPTY,
		});

		await expect(pickElement(page, signal())).rejects.toThrow(
			'The browser returned an empty frame for the pick.',
		);
		expect(commands).toEqual(['select', 'end']);
	});

	it('refuses a selection or a comment it cannot read', async () => {
		const broken = scriptedPage({
			selections: [{ ...ELEMENT, url: 'http://x/\nnext' }],
			answers: [],
		});
		await expect(pickElement(broken.page, signal())).rejects.toThrow(
			'The picker returned a selection Malini cannot read.',
		);

		const muddled = scriptedPage({ selections: [ELEMENT], answers: [{ kind: 'add' }] });
		await expect(pickElement(muddled.page, signal())).rejects.toThrow(
			'The picker returned a comment Malini cannot read.',
		);
	});
});

describe('cropArea', () => {
	const VIEWPORT = { width: 1280, height: 800 };

	it('pads a box and scales it to device pixels, rounding outward', () => {
		expect(cropArea({ top: 10.3, left: 20.6, width: 100, height: 50 }, VIEWPORT, 2, 8)).toEqual({
			x: 25,
			y: 4,
			width: 233,
			height: 133,
		});
	});

	it('keeps the crop inside the viewport', () => {
		expect(cropArea({ top: -40, left: 1200, width: 200, height: 100 }, VIEWPORT, 1, 8)).toEqual({
			x: 1192,
			y: 0,
			width: 88,
			height: 68,
		});
	});

	it('has nothing to crop for a box outside the viewport', () => {
		expect(cropArea({ top: 900, left: 10, width: 50, height: 50 }, VIEWPORT, 2, 0)).toBeUndefined();
	});
});
