import { createServer } from 'node:http';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	launchMalini,
	listEvents,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
} from './harness';

const EMAIL = 'jane.doe@example.com';
const PHONE = '+1 415 555 0132';
const STREET = '221B Baker Street';
const SHOP = 'shop.example';
const HIDE = 'Hide personal data from agents';

const ORDER_PAGE = `<!doctype html><title>Order for ${EMAIL}</title>
<style>body{margin:0;padding:16px;font:16px sans-serif}input{display:block;margin:8px 0;font:16px sans-serif}</style>
<p>Questions? Write to <span id="email">${EMAIL}</span> or call ${PHONE}.</p>
<label>Street address <input id="street" autocomplete="street-address" value="${STREET}"></label>
<label>Customer name: <input id="customer" name="custname" value="Jane Doe"></label>
<label>Coupon <input id="coupon" value="SPRING"></label>
<script>console.info('signed in as ${EMAIL}');</script>`;

interface Box {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
	readonly page: number;
}

async function browserAnswers(page: Page): Promise<string[]> {
	const sessionId = currentSessionId(page);
	if (sessionId === null) throw new Error('no chat is open');
	return (await listEvents(page, sessionId)).flatMap(({ event }) => {
		const summary = event.type === 'run.completed' ? event.summary : null;
		return typeof summary === 'string' && summary.startsWith('browser:')
			? [summary.slice('browser:'.length)]
			: [];
	});
}

async function agentAnswer(
	page: Page,
	request: { readonly action: string } & Record<string, unknown>,
): Promise<string> {
	const before = (await browserAnswers(page)).length;
	const encoded = Buffer.from(JSON.stringify(request)).toString('base64url');
	await sendPrompt(page, `Browser ${request.action} BROWSER_REQUEST:${encoded}`);
	let answer = '';
	await expect
		.poll(
			async () => {
				answer = (await browserAnswers(page))[before] ?? '';
				return answer;
			},
			{ timeout: 20_000 },
		)
		.not.toBe('');
	return answer;
}

async function openForAgent(page: Page, url: string): Promise<void> {
	await sendPrompt(page, `Open the order BROWSER_OPEN:${url}`);
	await expect(
		page
			.getByRole('region', { name: 'Inspector' })
			.getByRole('tab', { name: `Order for ${EMAIL}`, selected: true }),
	).toBeVisible({ timeout: 20_000 });
}

function boxOf(electronApp: ElectronApplication, origin: string, selector: string): Promise<Box> {
	return electronApp.evaluate(
		({ webContents }, { origin, selector }) =>
			webContents.getAllWebContents().find((contents) => contents.getURL().startsWith(origin))
				?.executeJavaScript(`(() => {
					const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
					return { x: box.x, y: box.y, width: box.width, height: box.height, page: innerWidth };
				})()`),
		{ origin, selector },
	);
}

async function colorsInShot(
	electronApp: ElectronApplication,
	worktree: string,
	answer: string,
	origin: string,
	selector: string,
): Promise<number> {
	const saved = /saved to (\S+\.png)\./u.exec(answer)?.[1] ?? 'missing.png';
	const box = await boxOf(electronApp, origin, selector);
	return electronApp.evaluate(
		({ nativeImage }, { path, box }) => {
			const image = nativeImage.createFromPath(path);
			const { width } = image.getSize();
			const bitmap = image.toBitmap();
			const scale = width / box.page;
			const colors = new Set<number>();
			for (
				let y = Math.ceil(box.y * scale) + 1;
				y < Math.floor((box.y + box.height) * scale) - 1;
				y++
			) {
				for (
					let x = Math.ceil(box.x * scale) + 1;
					x < Math.floor((box.x + box.width) * scale) - 1;
					x++
				) {
					colors.add(bitmap.readUInt32LE((y * width + x) * 4));
				}
			}
			return colors.size;
		},
		{ path: join(worktree, saved), box },
	);
}

test('the agent sees no personal data on a web site, sees it on a local address, and sees it once you show it for that site, after a restart too', async () => {
	test.setTimeout(240_000);
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(ORDER_PAGE);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	if (address === null || typeof address === 'string') throw new Error('the shop has no port');
	const port = address.port;
	const shop = `http://${SHOP}:${port}`;
	const local = `http://localhost:${port}`;
	const first = await launchMalini({ hosts: [SHOP] });
	let workstreamId = '';
	try {
		const { page, electronApp } = first;
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(first.root),
			'e2e-browser-personal-data-ws',
			'Personal data',
		);
		workstreamId = seeded.workstreamId;
		await openWorkstream(page, workstreamId);
		const inspector = page.getByRole('region', { name: 'Inspector' });

		await openForAgent(page, `${shop}/order`);
		await expectAssistantReply(page);
		await expect(inspector.getByRole('button', { name: HIDE })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		const opened = await agentAnswer(page, { action: 'open', url: `${shop}/order` });
		expect(opened).toContain('Order for [email hidden]');
		const snapshot = await agentAnswer(page, { action: 'snapshot' });
		expect(snapshot).toContain('[email hidden]');
		expect(snapshot).toContain('[phone hidden]');
		expect(snapshot).toContain('value "[address hidden]"');
		expect(snapshot).toContain('value "SPRING"');
		expect(snapshot).toContain('value "[name hidden]"');
		expect(snapshot).not.toContain(EMAIL);
		expect(snapshot).not.toContain(STREET);
		const evaluated = await agentAnswer(page, {
			action: 'evaluate',
			script: `document.getElementById('street').value + ' | ' + document.getElementById('email').textContent`,
		});
		expect(evaluated).toContain('[address hidden] | [email hidden]');
		expect(evaluated).not.toContain(STREET);
		const consoleLines = await agentAnswer(page, { action: 'console' });
		expect(consoleLines).toContain('signed in as [email hidden]');
		const hiddenShot = await agentAnswer(page, { action: 'screenshot', fullPage: false });
		expect(hiddenShot).toContain('Gray boxes cover the personal data on it');
		expect(await colorsInShot(electronApp, seeded.worktree, hiddenShot, shop, '#email')).toBe(1);
		expect(await colorsInShot(electronApp, seeded.worktree, hiddenShot, shop, '#street')).toBe(1);
		const hiddenPage = await agentAnswer(page, { action: 'screenshot', fullPage: true });
		expect(hiddenPage).toContain('Gray boxes cover the personal data on it');
		expect(await colorsInShot(electronApp, seeded.worktree, hiddenPage, shop, '#email')).toBe(1);
		await captureFlow(first, 'browser-personal-data-hidden');

		await openForAgent(page, `${local}/order`);
		const localSnapshot = await agentAnswer(page, { action: 'snapshot' });
		expect(localSnapshot).toContain(EMAIL);
		expect(localSnapshot).toContain(`value "${STREET}"`);
		const localShot = await agentAnswer(page, { action: 'screenshot', fullPage: false });
		expect(localShot).not.toContain('Gray boxes');
		expect(
			await colorsInShot(electronApp, seeded.worktree, localShot, local, '#email'),
		).toBeGreaterThan(1);

		await openForAgent(page, `${shop}/order`);
		const hide = inspector.getByRole('button', { name: HIDE });
		await expect(hide).toHaveAttribute('aria-pressed', 'true');
		await hide.click();
		await expect(hide).toHaveAttribute('aria-pressed', 'false');
		const shownSnapshot = await agentAnswer(page, { action: 'snapshot' });
		expect(shownSnapshot).toContain(EMAIL);
		expect(shownSnapshot).toContain(`value "${STREET}"`);
		const shownShot = await agentAnswer(page, { action: 'screenshot', fullPage: true });
		expect(shownShot).not.toContain('Gray boxes');
		expectCleanConsole(first);
		await first.quit();
	} catch (error) {
		await first.close();
		server.close();
		throw error;
	}

	const app = await launchMalini({ profile: first.root, hosts: [SHOP] });
	try {
		const { page } = app;
		await openWorkstream(page, workstreamId);
		await openForAgent(page, `${shop}/order`);
		await expect(
			page.getByRole('region', { name: 'Inspector' }).getByRole('button', { name: HIDE }),
		).toHaveAttribute('aria-pressed', 'false');
		expect(await agentAnswer(page, { action: 'snapshot' })).toContain(EMAIL);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
