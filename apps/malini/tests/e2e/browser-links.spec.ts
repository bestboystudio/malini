import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

type Button = 'left' | 'middle' | 'right';

const FRONT_PAGE = `<!doctype html><title>Front page</title>
<h1 id="heading">Front page</h1>
<p><a id="next" href="/next" target="_blank">Next page</a></p>
<p><a id="later" href="/later">Later page</a></p>
<p><button id="sign-in" onclick="window.open('/sign-in', 'sign-in', 'width=400,height=300')">Sign in</button></p>
<div style="height: 200px"></div>
<script>addEventListener('message', (event) => { document.title = 'Signed in: ' + event.data; });</script>`;

const SIGN_IN_PAGE = `<!doctype html><title>Sign-in</title><h1>Sign-in</h1>
<script>setTimeout(() => { window.opener.postMessage('yes', '*'); window.close(); }, 3000);</script>`;

async function serve(): Promise<{ server: Server; origin: string }> {
	const server = createServer((request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		if (request.url === '/sign-in') response.end(SIGN_IN_PAGE);
		else if (request.url === '/next') response.end('<!doctype html><title>Next page</title>');
		else if (request.url === '/later') response.end('<!doctype html><title>Later page</title>');
		else response.end(FRONT_PAGE);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	return { server, origin: `http://localhost:${(server.address() as AddressInfo).port}` };
}

function frontPage(electronApp: ElectronApplication, url: string) {
	const inPage = (code: string): Promise<unknown> =>
		electronApp.evaluate(
			({ webContents }, { code, url }) =>
				webContents
					.getAllWebContents()
					.find((contents) => contents.getURL() === url)
					?.executeJavaScript(code),
			{ code, url },
		);
	const press = async (
		element: string,
		button: Button,
		modifiers: readonly ('meta' | 'control')[] = [],
	): Promise<void> => {
		await expect.poll(() => inPage('document.readyState')).toBe('complete');
		const point = (await inPage(`(() => {
			const box = document.querySelector(${JSON.stringify(element)}).getBoundingClientRect();
			return { x: Math.round(box.left + 4), y: Math.round(box.top + box.height / 2) };
		})()`)) as { x: number; y: number };
		await electronApp.evaluate(
			async ({ webContents }, { url, point, button, modifiers }) => {
				const contents = webContents
					.getAllWebContents()
					.find((candidate) => candidate.getURL() === url);
				if (!contents) throw new Error(`no page at ${url}`);
				for (const type of ['mouseMove', 'mouseDown', 'mouseUp'] as const) {
					contents.sendInputEvent({ type, ...point, button, clickCount: 1, modifiers });
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
			},
			{ url, point, button, modifiers: [...modifiers] },
		);
	};
	return { inPage, press };
}

async function openFrontPage(page: Page, origin: string): Promise<void> {
	await page.getByRole('button', { name: 'New browser tab' }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await address.fill(`${origin}/`);
	await address.press('Enter');
}

function tabNames(page: Page): Promise<string[]> {
	return page.getByRole('region', { name: 'Inspector' }).getByRole('tab').allTextContents();
}

test('a link that asks for a new tab opens one beside its page, a background click keeps the page in front, and a sign-in popup reaches its opener and closes its own tab', async () => {
	test.setTimeout(120_000);
	const { server, origin } = await serve();
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-browser-links-ws', 'Browser links');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Files' })).toBeVisible({ timeout: 20_000 });
		await openFrontPage(page, origin);
		const front = inspector.getByRole('tab', { name: 'Front page' });
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		const web = frontPage(electronApp, `${origin}/`);

		await web.press('#next', 'left');
		await expect(inspector.getByRole('tab', { name: 'Next page', selected: true })).toBeVisible();

		await front.click();
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		await web.press('#later', 'left', [process.platform === 'darwin' ? 'meta' : 'control']);
		await expect(inspector.getByRole('tab', { name: 'Later page' })).toBeVisible();
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		await web.press('#later', 'middle');
		await expect(inspector.getByRole('tab', { name: 'Later page' })).toHaveCount(2);
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		await expect
			.poll(() => tabNames(page))
			.toEqual([
				expect.stringContaining('Files'),
				expect.stringContaining('Front page'),
				expect.stringContaining('Next page'),
				expect.stringContaining('Later page'),
				expect.stringContaining('Later page'),
			]);

		await web.press('#sign-in', 'left');
		await expect(inspector.getByRole('tab', { name: 'Sign-in', selected: true })).toBeVisible();
		await expect(inspector.getByRole('tab', { name: 'Signed in: yes' })).toBeVisible({
			timeout: 10_000,
		});
		await expect(inspector.getByRole('tab', { name: 'Sign-in' })).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});

test('a right-click on a page offers the menu for what is under the mouse, and Open Link in New Tab opens it behind the page', async () => {
	test.setTimeout(120_000);
	const { server, origin } = await serve();
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		await electronApp.evaluate(({ Menu }) => {
			const build = Menu.buildFromTemplate.bind(Menu);
			Menu.buildFromTemplate = (template) => {
				const menu = build(template);
				if (template.some(({ label }) => label === 'Inspect Element')) {
					Reflect.set(globalThis, 'e2ePageMenu', menu);
				}
				return menu;
			};
		});
		const menuItems = () =>
			electronApp.evaluate(({ Menu }) => {
				const menu: unknown = Reflect.get(globalThis, 'e2ePageMenu');
				if (!(menu instanceof Menu)) return [];
				return menu.items.map((item) =>
					item.type === 'separator' ? '-' : item.enabled ? item.label : `(${item.label})`,
				);
			});
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-browser-menu-ws', 'Browser menu');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Files' })).toBeVisible({ timeout: 20_000 });
		await openFrontPage(page, origin);
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		const web = frontPage(electronApp, `${origin}/`);
		const rightClick = async (element: string): Promise<void> => {
			await electronApp.evaluate(() => Reflect.deleteProperty(globalThis, 'e2ePageMenu'));
			await web.press(element, 'right');
		};

		await rightClick('#later');
		await expect
			.poll(menuItems)
			.toEqual([
				'Open Link in New Tab',
				'Open Link in Default Browser',
				'Copy Link Address',
				'-',
				...(process.platform === 'darwin'
					? ['Copy', '-', 'Search Google for “Later page”', '-']
					: []),
				'Inspect Element',
			]);

		await web.inPage(`getSelection().selectAllChildren(document.querySelector('#heading'))`);
		await rightClick('#heading');
		await expect
			.poll(menuItems)
			.toEqual(['Copy', '-', 'Search Google for “Front page”', '-', 'Inspect Element']);

		await web.inPage('getSelection().removeAllRanges()');
		await rightClick('div');
		await expect.poll(menuItems).toEqual(['(Back)', '(Forward)', 'Reload', '-', 'Inspect Element']);

		await rightClick('#later');
		await expect
			.poll(() =>
				electronApp.evaluate(({ Menu }) => {
					const menu: unknown = Reflect.get(globalThis, 'e2ePageMenu');
					const item =
						menu instanceof Menu
							? menu.items.find(({ label }) => label === 'Open Link in New Tab')
							: undefined;
					item?.click();
					return item !== undefined;
				}),
			)
			.toBe(true);
		await expect(inspector.getByRole('tab', { name: 'Later page' })).toBeVisible();
		await expect(inspector.getByRole('tab', { name: 'Front page', selected: true })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
