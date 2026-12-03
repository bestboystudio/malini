import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	CONTEXT_ROOT,
	createSourceRepo,
	expectAssistantReply,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
} from './harness';

const CELLS = Array.from({ length: 16 }, (_, at) => {
	const id = `cell-${String(Math.floor(at / 4) + 1)}-${String((at % 4) + 1)}`;
	return `<button id="${id}">${id}</button>`;
}).join('');

const BOARD = `<!doctype html><title>Pinch board</title>
<style>
body { margin: 0; display: grid; grid-template-columns: repeat(4, 90px); }
button { width: 90px; height: 90px; font: 13px system-ui; }
</style>
${CELLS}
<p id="result"></p>
<script>
for (const button of document.querySelectorAll('button')) {
	button.addEventListener('click', () => {
		document.getElementById('result').textContent = 'Clicked ' + button.id;
	});
}
</script>`;

async function agentBrowser(
	page: Page,
	request: { readonly action: string } & Record<string, unknown>,
	answer: string,
): Promise<void> {
	const encoded = Buffer.from(JSON.stringify(request)).toString('base64url');
	const answers = page.getByText(answer);
	const before = await answers.count();
	await sendPrompt(page, `Browser ${request.action} BROWSER_REQUEST:${encoded}`);
	await expect(answers).toHaveCount(before + 1, { timeout: 20_000 });
}

function inPage(electronApp: ElectronApplication, origin: string, code: string): Promise<unknown> {
	return electronApp.evaluate(
		({ webContents }, { code, origin }) =>
			webContents
				.getAllWebContents()
				.find((contents) => contents.getURL().startsWith(origin))
				?.executeJavaScript(code),
		{ code, origin },
	);
}

async function capturePage(
	electronApp: ElectronApplication,
	origin: string,
	name: string,
): Promise<void> {
	const png = await electronApp.evaluate(async ({ webContents }, origin) => {
		const contents = webContents
			.getAllWebContents()
			.find((candidate) => candidate.getURL().startsWith(origin));
		if (!contents) throw new Error(`no page at ${origin}`);
		return (await contents.capturePage()).toPNG().toString('base64');
	}, origin);
	writeFileSync(join(CONTEXT_ROOT, `e2e-${name}.png`), Buffer.from(png, 'base64'));
}

function pinch(
	electronApp: ElectronApplication,
	origin: string,
	scaleFactor: number,
): Promise<void> {
	return electronApp.evaluate(
		async ({ webContents }, { origin, scaleFactor }) => {
			const contents = webContents
				.getAllWebContents()
				.find((candidate) => candidate.getURL().startsWith(origin));
			if (!contents) throw new Error(`no page at ${origin}`);
			const attached = contents.debugger.isAttached();
			if (!attached) contents.debugger.attach('1.3');
			try {
				await contents.debugger.sendCommand('Input.synthesizePinchGesture', {
					x: 45,
					y: 45,
					scaleFactor,
					gestureSourceType: 'mouse',
				});
			} finally {
				if (!attached) contents.debugger.detach();
			}
		},
		{ origin, scaleFactor },
	);
}

const SECTIONS = [
	'#3e6df3',
	'#f2a03d',
	'#2bb673',
	'#d9456b',
	'#8e5cf0',
	'#18a7b5',
	'#e8663a',
	'#5c6b7a',
]
	.map(
		(color, at) =>
			`<section style="background:${color}"><h2>Section ${String(at + 1)}</h2><p>Plain words about part ${String(at + 1)} of the field notes.</p></section>`,
	)
	.join('');

const LONG_PAGE = `<!doctype html><title>Field notes</title>
<style>
body { margin: 0; font: 15px/22px system-ui; color: #f7f5f3; background: #161413; }
header { padding: 18px 20px; font-weight: 650; }
section { height: 260px; margin: 0 20px 16px; padding: 18px; border-radius: 12px; }
h2 { margin: 0 0 6px; font-size: 22px; }
p { margin: 0; }
</style>
<header>Field notes</header>
${SECTIONS}`;

const MAP_TITLE = 'Page map';
const MAP_INSET = 10;
const MAP_WIDTH = 124;
const BASE_CAPTURE_MS = 1_500;

function inMap(electronApp: ElectronApplication, code: string): Promise<unknown> {
	return electronApp.evaluate(
		({ webContents }, { code, title }) =>
			webContents
				.getAllWebContents()
				.find((contents) => contents.getTitle() === title)
				?.executeJavaScript(code),
		{ code, title: MAP_TITLE },
	);
}

function mapInput(
	electronApp: ElectronApplication,
	events: ReadonlyArray<Electron.MouseInputEvent | Electron.MouseWheelInputEvent>,
): Promise<void> {
	return electronApp.evaluate(
		({ webContents }, { events, title }) => {
			const contents = webContents.getAllWebContents().find((each) => each.getTitle() === title);
			if (!contents) throw new Error('no page map');
			for (const event of events) contents.sendInputEvent(event);
		},
		{ events, title: MAP_TITLE },
	);
}

type Placement = Readonly<{
	page: Electron.Rectangle;
	map: Electron.Rectangle | null;
	mapVisible: boolean;
}>;

function placement(electronApp: ElectronApplication, origin: string): Promise<Placement> {
	return electronApp.evaluate(
		({ BrowserWindow, WebContentsView }, { origin, title }) => {
			const views = (BrowserWindow.getAllWindows()[0]?.contentView.children ?? []).filter(
				(view) => view instanceof WebContentsView,
			);
			const pageView = views.find((view) => view.webContents.getURL().startsWith(origin));
			const mapView = views.find((view) => view.webContents.getTitle() === title);
			if (!pageView) throw new Error(`no page at ${origin}`);
			return {
				page: pageView.getBounds(),
				map: mapView?.getBounds() ?? null,
				mapVisible: mapView?.getVisible() ?? false,
			};
		},
		{ origin, title: MAP_TITLE },
	);
}

async function captureWithMap(
	electronApp: ElectronApplication,
	origin: string,
	name: string,
): Promise<void> {
	const png = await electronApp.evaluate(
		async ({ BrowserWindow, WebContentsView, nativeImage }, { origin, title }) => {
			const views = (BrowserWindow.getAllWindows()[0]?.contentView.children ?? []).filter(
				(view) => view instanceof WebContentsView,
			);
			const pageView = views.find((view) => view.webContents.getURL().startsWith(origin));
			const mapView = views.find(
				(view) => view.webContents.getTitle() === title && view.getVisible(),
			);
			if (!pageView || !mapView) throw new Error('no page or map to capture');
			const pageBounds = pageView.getBounds();
			const mapBounds = mapView.getBounds();
			const shot = await pageView.webContents.capturePage();
			const size = shot.getSize();
			const scale = size.width / pageBounds.width;
			const canvas = shot.toBitmap();
			const map = (await mapView.webContents.capturePage()).resize({
				width: Math.round(mapBounds.width * scale),
				height: Math.round(mapBounds.height * scale),
			});
			const mapSize = map.getSize();
			const pixels = map.toBitmap();
			const left = Math.round((mapBounds.x - pageBounds.x) * scale);
			const top = Math.round((mapBounds.y - pageBounds.y) * scale);
			for (let y = 0; y < mapSize.height; y += 1) {
				for (let x = 0; x < mapSize.width; x += 1) {
					const from = (y * mapSize.width + x) * 4;
					const to = ((top + y) * size.width + left + x) * 4;
					const keep = 1 - (pixels[from + 3] ?? 0) / 255;
					for (let channel = 0; channel < 4; channel += 1) {
						canvas[to + channel] = Math.round(
							(pixels[from + channel] ?? 0) + (canvas[to + channel] ?? 0) * keep,
						);
					}
				}
			}
			return nativeImage.createFromBitmap(canvas, size).toPNG().toString('base64');
		},
		{ origin, title: MAP_TITLE },
	);
	writeFileSync(join(CONTEXT_ROOT, `e2e-${name}.png`), Buffer.from(png, 'base64'));
}

test('a trackpad pinch zooms a browser page in and out on every page it loads, and the agent still clicks what it aims at', async () => {
	test.setTimeout(120_000);
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(BOARD);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	const origin = `http://localhost:${String((server.address() as AddressInfo).port)}`;
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-browser-pinch-ws',
			'Pinch zoom',
		);
		await openWorkstream(page, seeded.workstreamId);
		await sendPrompt(page, `Open the board BROWSER_OPEN:${origin}/board`);
		await expectAssistantReply(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Pinch board', selected: true })).toBeVisible({
			timeout: 20_000,
		});
		const scale = () => inPage(electronApp, origin, 'visualViewport.scale');

		await pinch(electronApp, origin, 2.5);
		await expect.poll(scale).toBeGreaterThan(2);
		await capturePage(electronApp, origin, 'browser-pinch-zoomed');
		await pinch(electronApp, origin, 0.5);
		await expect.poll(scale).toBeLessThan(1.5);
		await pinch(electronApp, origin, 0.25);
		await expect.poll(scale).toBe(1);

		await pinch(electronApp, origin, 2.5);
		await expect.poll(scale).toBeGreaterThan(2);
		await agentBrowser(page, { action: 'click', selector: '#cell-3-4' }, 'Clicked `#cell-3-4`');
		await expect
			.poll(() => inPage(electronApp, origin, `document.getElementById('result').textContent`))
			.toBe('Clicked cell-3-4');

		await electronApp.evaluate(async ({ webContents }, origin) => {
			const contents = webContents
				.getAllWebContents()
				.find((candidate) => candidate.getURL().startsWith(origin));
			await contents?.loadURL(`${origin}/next`);
		}, origin);
		await expect.poll(scale).toBe(1);
		await pinch(electronApp, origin, 2.5);
		await expect.poll(scale).toBeGreaterThan(2);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});

test('a zoomed page shows a map of the page at 100% in its top right corner that moves the view and resets the zoom', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-browser-minimap-ws',
			'Page map',
		);
		mkdirSync(join(seeded.worktree, '.context'), { recursive: true });
		writeFileSync(join(seeded.worktree, '.context', 'notes.html'), LONG_PAGE);
		const origin = `malini-worktree://${seeded.workstreamId.toLowerCase()}/`;
		await openWorkstream(page, seeded.workstreamId);
		await sendPrompt(page, 'Open the notes BROWSER_OPEN:./.context/notes.html');
		await expectAssistantReply(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Field notes', selected: true })).toBeVisible({
			timeout: 20_000,
		});
		await expect.poll(() => inPage(electronApp, origin, 'document.readyState')).toBe('complete');
		await page.waitForTimeout(BASE_CAPTURE_MS);
		const viewport = async () =>
			(await inPage(
				electronApp,
				origin,
				'({ scale: visualViewport.scale, x: visualViewport.pageLeft, y: visualViewport.pageTop, width: visualViewport.width, height: visualViewport.height, layoutWidth: document.documentElement.clientWidth, layoutHeight: document.documentElement.clientHeight })',
			)) as {
				scale: number;
				x: number;
				y: number;
				width: number;
				height: number;
				layoutWidth: number;
				layoutHeight: number;
			};
		expect((await placement(electronApp, origin)).map).toBeNull();

		await pinch(electronApp, origin, 2.5);
		await expect.poll(async () => (await placement(electronApp, origin)).mapVisible).toBe(true);
		await expect
			.poll(() => inMap(electronApp, `document.querySelector('.zoom')?.textContent`))
			.toBe('250%');
		const { page: pageBounds, map } = await placement(electronApp, origin);
		expect(map).toMatchObject({
			x: pageBounds.x + pageBounds.width - MAP_WIDTH - MAP_INSET,
			y: pageBounds.y + MAP_INSET,
			width: MAP_WIDTH,
		});
		const { layoutWidth } = await viewport();
		await expect
			.poll(() =>
				inMap(
					electronApp,
					`[...document.querySelectorAll('.doc img')].some((image) => image.complete && image.naturalWidth > 0 && parseFloat(image.style.width) >= ${String(layoutWidth - 1)})`,
				),
			)
			.toBe(true);
		await expect.poll(() => inMap(electronApp, 'document.getAnimations().length')).toBe(0);
		await captureWithMap(electronApp, origin, 'browser-minimap');

		const thumb = (await inMap(
			electronApp,
			`(() => { const box = document.querySelector('.thumb').getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; })()`,
		)) as { x: number; y: number; width: number; height: number };
		const before = await viewport();
		const scale = thumb.width / before.layoutWidth;
		const at = {
			x: Math.round(thumb.x + thumb.width * 0.75),
			y: Math.round(thumb.y + thumb.height * 0.8),
		};
		await mapInput(electronApp, [
			{ type: 'mouseMove', x: at.x, y: at.y },
			{ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 },
			{ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 },
		]);
		const aim = {
			x: Math.min((at.x - thumb.x) / scale - before.width / 2, before.layoutWidth - before.width),
			y: Math.min(
				(at.y - thumb.y) / scale - before.height / 2,
				before.layoutHeight - before.height,
			),
		};
		await expect.poll(async () => Math.abs((await viewport()).x - aim.x)).toBeLessThan(1.5);
		await expect.poll(async () => Math.abs((await viewport()).y - aim.y)).toBeLessThan(1.5);
		await captureWithMap(electronApp, origin, 'browser-minimap-moved');

		await page.waitForTimeout(2_000);
		expect((await placement(electronApp, origin)).mapVisible).toBe(true);
		await mapInput(electronApp, [{ type: 'mouseLeave', x: -1, y: -1 }]);
		await expect.poll(async () => (await placement(electronApp, origin)).mapVisible).toBe(false);

		await inPage(electronApp, origin, 'window.scrollBy(0, 40)');
		await expect.poll(async () => (await placement(electronApp, origin)).mapVisible).toBe(true);
		const scrolled = await viewport();
		await mapInput(electronApp, [
			{
				type: 'mouseWheel',
				x: 20,
				y: 20,
				deltaX: 0,
				deltaY: -120,
				canScroll: true,
				hasPreciseScrollingDeltas: true,
			},
		]);
		await expect.poll(async () => (await viewport()).y).toBeGreaterThan(scrolled.y + 20);

		const reset = (await inMap(
			electronApp,
			`(() => { const box = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Reset').getBoundingClientRect(); return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }; })()`,
		)) as { x: number; y: number };
		await mapInput(electronApp, [
			{ type: 'mouseMove', x: reset.x, y: reset.y },
			{ type: 'mouseDown', x: reset.x, y: reset.y, button: 'left', clickCount: 1 },
			{ type: 'mouseUp', x: reset.x, y: reset.y, button: 'left', clickCount: 1 },
		]);
		await expect.poll(async () => (await viewport()).scale).toBe(1);
		await expect.poll(async () => (await placement(electronApp, origin)).mapVisible).toBe(false);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
