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
	await page.getByRole('button', { name: 'Open inspector panel' }).click();
	await page.getByRole('menuitem', { name: 'Browser', exact: true }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await expect(address).toBeFocused();
	await address.fill(url);
	await address.press('Enter');
}

async function dropBeside(tab: Locator, shown: Locator): Promise<void> {
	const box = await shown.boundingBox();
	if (!box) throw new Error('the shown browser panel has no box');
	await tab.dragTo(shown, { targetPosition: { x: box.width * 0.85, y: box.height / 2 } });
}

test('a browser tab dragged onto the right of the shown page opens beside it, signed in as the default first and kept apart after', async () => {
	test.setTimeout(180_000);
	const { server, origin } = await feedServer();
	const app = await launchMalini();
	try {
		const { page } = app;
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-browser-split-ws',
			'Browser split',
		);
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
		await dropBeside(tab('News of cats'), shown);
		await expect(tab('Feed of cats | News of cats')).toHaveAttribute('aria-selected', 'true', {
			timeout: 20_000,
		});
		await expect(tab('News of cats')).toHaveCount(0);
		await expect(column('Feed of cats')).toBeVisible();
		await expect(column('News of cats')).toBeVisible({ timeout: 20_000 });

		const beside = column('News of cats').getByRole('textbox', { name: 'Page address' });
		await beside.fill(`${origin}/login?as=dogs`);
		await beside.press('Enter');
		await expect(column('Feed of dogs')).toBeVisible({ timeout: 20_000 });
		await column('Feed of cats').getByRole('button', { name: 'Reload' }).click();
		await expect(column('Feed of cats')).toBeVisible({ timeout: 20_000 });
		await captureFlow(app, 'browser-split');

		await column('Feed of dogs').getByRole('button', { name: 'Close Feed of dogs' }).click();
		await expect(tab('Feed of cats')).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
		await expect(inspector.getByRole('region', { name: /^Feed of/u })).toHaveCount(0);

		await openTab(page, `${origin}/feed?page=Pics`);
		await expect(tab('Pics of cats')).toBeVisible({ timeout: 20_000 });
		await tab('Feed of cats').click();
		await dropBeside(tab('Pics of cats'), shown);
		await expect(column('Pics of dogs')).toBeVisible({ timeout: 20_000 });
		await expect(column('Feed of cats')).toBeVisible();

		await tab('Feed of cats | Pics of dogs').hover();
		await page
			.getByRole('button', { name: 'Close Feed of cats | Pics of dogs', exact: true })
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
