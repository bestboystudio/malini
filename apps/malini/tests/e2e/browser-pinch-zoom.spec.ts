import { writeFileSync } from 'node:fs';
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
