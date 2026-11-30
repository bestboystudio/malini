import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	showInspector,
	type LaunchedApp,
} from './harness';

const ARCADE = `<!doctype html><title>Arcade</title>
<style>body{margin:0;padding:24px;font:16px sans-serif}canvas{display:block;margin-top:16px;background:#123}</style>
<main><h1>Arcade</h1><button class="start" type="button">Start</button>
<canvas id="game" width="320" height="180"></canvas></main>
<script>const draw = document.getElementById('game').getContext('2d'); draw.fillStyle = '#e94'; draw.fillRect(40, 40, 120, 60);</script>`;

type Point = Readonly<{ x: number; y: number }>;

type PageInput =
	| {
			type: 'mouseMove' | 'mouseDown' | 'mouseUp';
			x: number;
			y: number;
			button?: 'left';
			clickCount?: number;
			modifiers?: 'leftbuttondown'[];
	  }
	| { type: 'keyDown' | 'keyUp'; keyCode: string; modifiers: 'meta'[] };

interface Arcade {
	readonly origin: string;
	inPage(code: string): Promise<unknown>;
	input(events: readonly PageInput[]): Promise<void>;
	type(text: string): Promise<void>;
	centerOf(selector: string): Promise<Point>;
	control(role: string, name: string): Promise<Point | null>;
}

function arcade(electronApp: ElectronApplication, origin: string): Arcade {
	const inPage = (code: string): Promise<unknown> =>
		electronApp.evaluate(
			({ webContents }, { code, origin }) =>
				webContents
					.getAllWebContents()
					.find((contents) => contents.getURL().startsWith(origin))
					?.executeJavaScript(code),
			{ code, origin },
		);
	const input = (events: readonly PageInput[]): Promise<void> =>
		electronApp.evaluate(
			async ({ webContents }, { events, origin }) => {
				const contents = webContents
					.getAllWebContents()
					.find((candidate) => candidate.getURL().startsWith(origin));
				if (!contents) throw new Error(`no page at ${origin}`);
				for (const event of events) {
					contents.sendInputEvent(event);
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
			},
			{ events, origin },
		);
	const type = (text: string): Promise<void> =>
		electronApp.evaluate(
			async ({ webContents }, { text, origin }) => {
				const contents = webContents
					.getAllWebContents()
					.find((candidate) => candidate.getURL().startsWith(origin));
				if (!contents) throw new Error(`no page at ${origin}`);
				await contents.insertText(text);
			},
			{ text, origin },
		);
	const centerOf = (selector: string): Promise<Point> =>
		electronApp.evaluate(
			async ({ webContents }, { selector, origin }): Promise<Point> => {
				const contents = webContents
					.getAllWebContents()
					.find((candidate) => candidate.getURL().startsWith(origin));
				if (!contents) throw new Error(`no page at ${origin}`);
				return contents.executeJavaScript(`(() => {
					const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
					return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
				})()`);
			},
			{ selector, origin },
		);
	const control = (role: string, name: string): Promise<Point | null> =>
		electronApp.evaluate(
			async ({ webContents }, { role, name, origin }) => {
				const contents = webContents
					.getAllWebContents()
					.find((candidate) => candidate.getURL().startsWith(origin));
				if (!contents) throw new Error(`no page at ${origin}`);
				const devtools = contents.debugger;
				const ours = !devtools.isAttached();
				if (ours) devtools.attach('1.3');
				try {
					const { root } = (await devtools.sendCommand('DOM.getDocument', {
						depth: -1,
						pierce: true,
					})) as { root: { nodeId: number } };
					const { nodes } = (await devtools.sendCommand('Accessibility.queryAXTree', {
						nodeId: root.nodeId,
						role,
						accessibleName: name,
					})) as { nodes: { ignored: boolean; backendDOMNodeId?: number }[] };
					const node = nodes.find((candidate) => !candidate.ignored && candidate.backendDOMNodeId);
					if (!node) return null;
					const { model } = (await devtools.sendCommand('DOM.getBoxModel', {
						backendNodeId: node.backendDOMNodeId,
					})) as { model: { border: number[] } };
					const [left = 0, top = 0, , , right = 0, bottom = 0] = model.border;
					return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
				} finally {
					if (ours) devtools.detach();
				}
			},
			{ role, name, origin },
		);
	return { origin, inPage, input, type, centerOf, control };
}

function click(point: Point): PageInput[] {
	return [
		{ type: 'mouseMove', ...point },
		{ type: 'mouseDown', ...point, button: 'left', clickCount: 1 },
		{ type: 'mouseUp', ...point, button: 'left', clickCount: 1 },
	];
}

function key(keyCode: string, modifiers: 'meta'[] = []): PageInput[] {
	return [
		{ type: 'keyDown', keyCode, modifiers },
		{ type: 'keyUp', keyCode, modifiers },
	];
}

async function pressControl(page: Arcade, role: string, name: string): Promise<void> {
	let point: Point | null = null;
	await expect
		.poll(async () => {
			point = await page.control(role, name);
			return point;
		})
		.not.toBeNull();
	if (point) await page.input(click(point));
}

async function openArcade(app: LaunchedApp, origin: string, id: string): Promise<Arcade> {
	const { page, electronApp } = app;
	const seeded = await seedWorkstream(page, await createSourceRepo(app.root), id, 'Arcade');
	await openWorkstream(page, seeded.workstreamId);
	await showInspector(page);
	const inspector = page.getByRole('region', { name: 'Inspector' });
	await expect(inspector.getByRole('tab', { name: 'Files' })).toBeVisible({ timeout: 20_000 });
	await page.getByRole('button', { name: 'New browser tab' }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await address.fill(`${origin}/`);
	await address.press('Enter');
	await expect(inspector.getByRole('tab', { name: 'Arcade', selected: true })).toBeVisible();
	const game = arcade(electronApp, origin);
	await expect.poll(() => game.inPage(`document.readyState`)).toBe('complete');
	return game;
}

async function startPicking(page: Page, game: Arcade): Promise<void> {
	const pick = page.getByRole('button', { name: 'Pick an element' });
	await expect(pick).toBeEnabled();
	await pick.click();
	await expect(pick).toHaveAttribute('aria-pressed', 'true');
	await expect
		.poll(() => game.inPage(`Boolean(document.querySelector('malini-picker'))`))
		.toBe(true);
}

function pickChips(page: Page) {
	return page.getByTestId('chat-composer-input').locator('[data-chip-kind="element"]');
}

async function servedArcade(): Promise<{ origin: string; close: () => void }> {
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(ARCADE);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
	return { origin, close: () => server.close() };
}

test('a picked element and a dragged area go to the composer with their comments, and the agent gets both with their screenshots', async () => {
	test.setTimeout(180_000);
	const served = await servedArcade();
	const app = await launchMalini();
	try {
		const { page } = app;
		const game = await openArcade(app, served.origin, 'e2e-browser-picker-ws');
		const pick = page.getByRole('button', { name: 'Pick an element' });

		await startPicking(page, game);
		await game.input(click(await game.centerOf('button.start')));
		await expect.poll(() => game.control('dialog', 'Comment on button.start')).not.toBeNull();
		await expect
			.poll(() => game.inPage(`document.activeElement?.localName ?? null`))
			.toBe('malini-picker');
		await game.type('Make it green');
		await captureFlow(app, 'browser-picker-comment');
		await pressControl(game, 'button', 'Add to chat');

		const composer = page.getByTestId('chat-composer-input');
		await expect(composer.getByLabel('Page pick: button.start · Make it green')).toBeVisible();
		await expect(pick).toHaveAttribute('aria-pressed', 'false');
		await expect
			.poll(() => game.inPage(`Boolean(document.querySelector('malini-picker'))`))
			.toBe(false);

		await startPicking(page, game);
		const canvas = await game.centerOf('canvas');
		const from = { x: canvas.x - 120, y: canvas.y - 60 };
		const to = { x: canvas.x + 40, y: canvas.y + 30 };
		await game.input([
			{ type: 'mouseMove', ...from },
			{ type: 'mouseDown', ...from, button: 'left', clickCount: 1 },
			{ type: 'mouseMove', x: from.x + 40, y: from.y + 20, modifiers: ['leftbuttondown'] },
			{ type: 'mouseMove', ...to, modifiers: ['leftbuttondown'] },
			{ type: 'mouseUp', ...to, button: 'left', clickCount: 1 },
		]);
		await expect.poll(() => game.control('dialog', 'Comment on the area')).not.toBeNull();
		await game.type('Lag here');
		await game.input(key('Enter', ['meta']));
		await expect(composer.getByLabel('Page pick: Area 160 × 90 · Lag here')).toBeVisible();
		await expect(pickChips(page)).toHaveCount(2);
		await expect(composer.getByLabel(/^Attached file:/u)).toHaveCount(0);
		await captureFlow(app, 'browser-picker-in-chat');

		await sendPrompt(page, 'Fix these ECHO_PICKS');
		const reply = page.locator('pre').filter({ hasText: 'Pick 2, an area' });
		await expect(reply).toBeVisible({ timeout: 20_000 });
		const text = (await reply.textContent()) ?? '';
		expect(text).toContain(`Pick 1, an element on "${served.origin}/"`);
		expect(text).toContain('selector: "body > main > button.start"');
		expect(text).toContain('tag: button');
		expect(text).toContain('text: "Start"');
		expect(text).toContain('comment: "Make it green"');
		expect(text).toMatch(/box: x=\d+ y=\d+ width=160 height=90/u);
		expect(text).toContain('comment: "Lag here"');
		await expect(page.getByText(/^Shot \d+x\d+$/u)).toHaveCount(2);
		await expect(page.getByText('Shot missing')).toHaveCount(0);
		await expect(page.getByTestId('chat-message-element-reference-chip')).toHaveCount(2);
		await expect(pickChips(page)).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
		served.close();
	}
});

test('Escape steps back from the comment and then out of pick mode, and removing a pick chip leaves the agent without it', async () => {
	test.setTimeout(180_000);
	const served = await servedArcade();
	const app = await launchMalini();
	try {
		const { page } = app;
		const game = await openArcade(app, served.origin, 'e2e-browser-picker-cancel-ws');
		const pick = page.getByRole('button', { name: 'Pick an element' });

		await startPicking(page, game);
		await game.input(click(await game.centerOf('h1')));
		await expect.poll(() => game.control('dialog', 'Comment on h1')).not.toBeNull();
		await game.input(key('Escape'));
		await expect.poll(() => game.control('dialog', 'Comment on h1')).toBeNull();
		await expect(pick).toHaveAttribute('aria-pressed', 'true');
		await game.input(key('Escape'));
		await expect(pick).toHaveAttribute('aria-pressed', 'false');
		await expect
			.poll(() => game.inPage(`Boolean(document.querySelector('malini-picker'))`))
			.toBe(false);
		await expect(pickChips(page)).toHaveCount(0);

		await startPicking(page, game);
		await game.input(click(await game.centerOf('h1')));
		await pressControl(game, 'button', 'Add to chat');
		await expect(page.getByTestId('chat-composer-input').getByLabel('Page pick: h1')).toBeVisible();
		await page.getByRole('button', { name: 'Remove h1' }).click();
		await expect(pickChips(page)).toHaveCount(0);

		await sendPrompt(page, 'Anything ECHO_PICKS');
		await expect(page.getByText('No page picks')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByTestId('chat-message-element-reference-chip')).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
		served.close();
	}
});
