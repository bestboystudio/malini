import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

async function feedServer(): Promise<{ server: Server; origin: string }> {
	const server = createServer((request, response) => {
		const url = new URL(request.url ?? '/', 'http://localhost');
		if (url.pathname === '/login') {
			response.writeHead(302, {
				location: '/feed',
				'set-cookie': `user=${url.searchParams.get('as') ?? ''}; Path=/; Max-Age=3600`,
			});
			response.end();
			return;
		}
		if (url.pathname === '/logout') {
			response.writeHead(302, { location: '/feed', 'set-cookie': 'user=; Path=/; Max-Age=0' });
			response.end();
			return;
		}
		const user = /(?:^|; )user=(\w+)/u.exec(request.headers.cookie ?? '')?.[1];
		const page = url.searchParams.get('page') ?? 'Feed';
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(
			`<!doctype html><title>${user ? `${page} of ${user}` : 'Signed out'}</title><h1>${user ?? 'Sign in'}</h1>`,
		);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	return { server, origin: `http://localhost:${(server.address() as AddressInfo).port}` };
}

async function openTab(page: Page, url: string): Promise<void> {
	await page.getByRole('button', { name: 'New browser tab' }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await expect(address).toBeFocused();
	await address.fill(url);
	await address.press('Enter');
}

async function dropBeside(
	page: Page,
	tab: Locator,
	shown: Locator,
	whileOver: () => Promise<void> = async () => undefined,
): Promise<void> {
	const grip = await tab.boundingBox();
	const box = await shown.boundingBox();
	if (!grip || !box) throw new Error('the dragged tab or the shown browser panel has no box');
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
	await page.mouse.down();
	await page.mouse.move(grip.x + grip.width / 2 + 12, grip.y + grip.height / 2 + 12, { steps: 4 });
	await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2, { steps: 8 });
	await whileOver();
	await page.mouse.up();
}

async function signIn(column: Locator, url: string): Promise<void> {
	const address = column.getByRole('textbox', { name: 'Page address' });
	await address.fill(url);
	await address.press('Enter');
}

test('a browser tab dragged onto the right of the shown page previews the split, opens beside it as a fresh copy of the default sign-in, and never shares it', async () => {
	test.setTimeout(300_000);
	const { server, origin } = await feedServer();
	const app = await launchMalini();
	try {
		const { page } = app;
		const repo = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, repo, 'e2e-browser-split-ws', 'Browser split');
		const other = await seedWorkstream(page, repo, 'e2e-browser-split-other-ws', 'Other split');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const tab = (name: string) => inspector.getByRole('tab', { name, exact: true });
		const column = (name: string) => inspector.getByRole('region', { name, exact: true });
		const shown = inspector.getByRole('tabpanel');

		await openTab(page, `${origin}/login?as=cats`);
		await expect(tab('Feed of cats')).toBeVisible({ timeout: 20_000 });
		await openTab(page, `${origin}/feed?page=News`);
		await expect(tab('News of cats')).toBeVisible({ timeout: 20_000 });
		await expect(inspector.getByRole('region', { name: /of cats$/u })).toHaveCount(0);

		await tab('Feed of cats').click();
		await dropBeside(page, tab('News of cats'), shown, async () => {
			await expect(shown.getByText('News of cats')).toBeVisible();
			await expect(column('Feed of cats')).toBeVisible();
			await captureFlow(app, 'browser-split-preview');
		});
		await expect(tab('Feed of cats | News of cats')).toHaveAttribute('aria-selected', 'true', {
			timeout: 20_000,
		});
		await expect(tab('News of cats')).toHaveCount(0);
		await expect(column('Feed of cats')).toBeVisible();
		await expect(column('News of cats')).toBeVisible({ timeout: 20_000 });

		await signIn(column('News of cats'), `${origin}/login?as=dogs`);
		await expect(column('Feed of dogs')).toBeVisible({ timeout: 20_000 });
		await column('Feed of cats').getByRole('button', { name: 'Reload' }).click();
		await expect(column('Feed of cats')).toBeVisible({ timeout: 20_000 });
		await captureFlow(app, 'browser-split');

		await signIn(column('Feed of dogs'), `${origin}/logout`);
		await expect(column('Signed out')).toBeVisible({ timeout: 20_000 });
		await column('Feed of cats').getByRole('button', { name: 'Reload' }).click();
		await expect(column('Feed of cats')).toBeVisible({ timeout: 20_000 });

		await column('Signed out').getByRole('button', { name: 'Close Signed out' }).click();
		await expect(tab('Feed of cats')).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
		await expect(inspector.getByRole('region', { name: /^Feed of/u })).toHaveCount(0);

		await openTab(page, `${origin}/feed?page=Pics`);
		await expect(tab('Pics of cats')).toBeVisible({ timeout: 20_000 });
		await tab('Feed of cats').click();
		await dropBeside(page, tab('Pics of cats'), shown);
		await expect(column('Pics of cats')).toBeVisible({ timeout: 20_000 });
		await expect(column('Feed of cats')).toBeVisible();
		await signIn(column('Pics of cats'), `${origin}/login?as=dogs`);
		await expect(column('Feed of dogs')).toBeVisible({ timeout: 20_000 });

		await openWorkstream(page, other.workstreamId);
		await showInspector(page);
		await openTab(page, `${origin}/feed?page=Home`);
		await expect(tab('Home of cats')).toBeVisible({ timeout: 20_000 });
		await openTab(page, `${origin}/feed?page=Other`);
		await expect(tab('Other of cats')).toBeVisible({ timeout: 20_000 });
		await tab('Home of cats').click();
		await dropBeside(page, tab('Other of cats'), shown);
		await expect(column('Other of cats')).toBeVisible({ timeout: 20_000 });
		await signIn(column('Other of cats'), `${origin}/logout`);
		await expect(column('Signed out')).toBeVisible({ timeout: 20_000 });

		await openWorkstream(page, seeded.workstreamId);
		await expect(tab('Feed of cats | Feed of dogs')).toBeVisible({ timeout: 20_000 });
		await column('Feed of dogs').getByRole('button', { name: 'Reload' }).click();
		await expect(column('Feed of dogs')).toBeVisible({ timeout: 20_000 });

		await tab('Feed of cats | Feed of dogs').hover();
		await page
			.getByRole('button', { name: 'Close Feed of cats | Feed of dogs', exact: true })
			.click();
		await expect(inspector.getByRole('tab', { name: /of cats|of dogs/u })).toHaveCount(0, {
			timeout: 20_000,
		});
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});

test('with the keyboard, a browser tab moves beside the shown page from its menu, and focus stays on the tabs', async () => {
	test.setTimeout(120_000);
	const { server, origin } = await feedServer();
	const app = await launchMalini();
	try {
		const { page } = app;
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-browser-split-keys-ws',
			'Browser split keys',
		);
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const tab = (name: string) => inspector.getByRole('tab', { name, exact: true });
		const menu = page.getByTestId('inspector-panel-context-menu');

		await openTab(page, `${origin}/login?as=cats`);
		await expect(tab('Feed of cats')).toBeVisible({ timeout: 20_000 });
		await openTab(page, `${origin}/feed?page=News`);
		await expect(tab('News of cats')).toBeVisible({ timeout: 20_000 });
		await tab('Feed of cats').click();
		await expect(tab('Feed of cats')).toBeFocused();
		await expect(tab('Feed of cats')).toHaveAttribute('aria-selected', 'true');
		await expect(tab('Feed of cats')).not.toHaveAttribute('aria-keyshortcuts');

		await page.keyboard.press('ArrowRight');
		await expect(tab('News of cats')).toBeFocused();
		await expect(tab('News of cats')).toHaveAttribute('aria-keyshortcuts', 'Shift+F10');
		await page.keyboard.press('Shift+F10');
		await expect(menu).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(menu).toBeHidden();
		await expect(tab('News of cats')).toBeFocused();

		await page.keyboard.press('Shift+F10');
		await page.keyboard.press('ArrowDown');
		await expect(menu.getByRole('menuitem', { name: 'Move beside Feed of cats' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(tab('Feed of cats | News of cats')).toBeFocused({ timeout: 20_000 });
		await page.keyboard.press('Enter');
		await expect(tab('Feed of cats | News of cats')).toBeFocused();
		await expect(inspector.getByRole('region', { name: 'News of cats', exact: true })).toBeVisible({
			timeout: 20_000,
		});
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
