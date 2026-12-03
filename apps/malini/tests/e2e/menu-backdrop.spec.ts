import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Locator } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

test('an open menu takes the next click outside for itself, over a live page too, and that click opens nothing', async () => {
	test.setTimeout(180_000);
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end('<!doctype html><title>Admin</title><button>Save</button>');
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	const origin = `http://localhost:${String((server.address() as AddressInfo).port)}`;
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		const pageShown = () =>
			electronApp.evaluate(({ BrowserWindow }) =>
				(BrowserWindow.getAllWindows()[0]?.contentView.children ?? []).some((view) =>
					view.getVisible(),
				),
			);
		const source = await createSourceRepo(app.root);
		const open = await seedWorkstream(page, source, 'e2e-backdrop-open', 'Open work');
		const other = await seedWorkstream(page, source, 'e2e-backdrop-other', 'Other work');
		await openWorkstream(page, open.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Files' })).toBeVisible({ timeout: 20_000 });
		await page.getByRole('button', { name: 'New browser tab' }).click();
		const address = page.getByRole('textbox', { name: 'Page address' });
		await address.fill(`${origin}/admin`);
		await address.press('Enter');
		await expect(inspector.getByRole('tab', { name: 'Admin', selected: true })).toBeVisible();
		await expect.poll(pageShown).toBe(true);
		await expect
			.poll(() =>
				electronApp.evaluate(
					({ webContents }, address) =>
						webContents
							.getAllWebContents()
							.some((contents) => contents.getURL() === address && !contents.isLoading()),
					`${origin}/admin`,
				),
			)
			.toBe(true);

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const row = (workstreamId: string) =>
			sidebar.locator(`[data-testid="sidebar-workstream"][data-workstream-id="${workstreamId}"]`);
		const actions = page.getByRole('menu', { name: 'Workstream actions' });
		const clickAt = async (target: Locator, button: 'left' | 'right' = 'left') => {
			const box = await target.boundingBox();
			if (!box) throw new Error('the target is not on screen');
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button });
		};
		await row(open.workstreamId).click({ button: 'right' });
		await expect(actions).toBeVisible();
		await expect.poll(pageShown).toBe(false);
		await captureFlow(app, 'menu-backdrop-over-page');

		await clickAt(row(other.workstreamId));
		await expect(actions).toHaveCount(0);
		await expect(row(open.workstreamId)).toHaveAttribute('aria-current', 'page');
		await expect(row(other.workstreamId)).not.toHaveAttribute('aria-current', 'page');
		await expect.poll(pageShown).toBe(true);

		const options = page.getByRole('button', { name: 'Sidebar options' });
		const arrange = page.getByTestId('sidebar-arrange-panel');
		await options.click();
		await expect(arrange).toBeVisible();
		await clickAt(options);
		await expect(arrange).toHaveCount(0);
		await options.click();
		await expect(arrange).toBeVisible();
		await clickAt(row(other.workstreamId), 'right');
		await expect(arrange).toHaveCount(0);
		await expect(actions).toHaveCount(0);
		await expect(row(open.workstreamId)).toHaveAttribute('aria-current', 'page');
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
