import { createServer } from 'node:http';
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

function panels(page: Page): Locator {
	return page.getByRole('tablist', { name: 'Inspector panels' });
}

function inspectorTab(page: Page, name: string): Locator {
	return page.getByRole('region', { name: 'Inspector' }).getByRole('tab', { name, exact: true });
}

async function expectPanels(page: Page, tabs: readonly string[]): Promise<void> {
	await expect(panels(page)).toMatchAriaSnapshot(
		[
			'- tablist "Inspector panels":',
			'  - /children: equal',
			...tabs.map((tab) => `  - ${tab}`),
		].join('\n'),
	);
	await expect(page.getByRole('button', { name: 'New browser tab' })).toBeVisible();
}

async function expectControlsItsPanel(page: Page, tab: Locator, name: string): Promise<Locator> {
	const panel = page.getByRole('tabpanel', { name, exact: true });
	await expect(panel).toBeVisible();
	await expect(tab).toHaveAttribute('aria-controls', (await panel.getAttribute('id')) ?? '');
	return panel;
}

test('the inspector strip is a tab list of tabs only, walked with the arrow keys, with its close and open buttons beside it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-inspector-tabs-ws', 'Inspector tabs');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		await expect(page.getByRole('treeitem', { name: 'Open seed.txt' })).toBeVisible({
			timeout: 20_000,
		});
		await page.getByRole('button', { name: 'New browser tab' }).click();
		const files = inspectorTab(page, 'Files');
		const newTab = inspectorTab(page, 'New tab');
		await expect(newTab).toHaveAttribute('aria-selected', 'true');
		await page.mouse.move(0, 0);
		await captureFlow(app, 'inspector-tab-strip-1-files-new-tab');

		await expectPanels(page, ['tab "Files"', 'tab "New tab" [selected]']);
		await expectControlsItsPanel(page, newTab, 'New tab');
		await expect(files).not.toHaveAttribute('aria-controls');

		const closeNewTab = page.getByRole('button', { name: 'Close New tab', exact: true });
		await closeNewTab.focus();
		await page.keyboard.press('Shift+Tab');
		await expect(newTab).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(files).not.toBeFocused();
		await newTab.focus();
		await page.keyboard.press('Tab');
		await expect(closeNewTab).toBeFocused();

		await newTab.focus();
		await page.keyboard.press('ArrowRight');
		await expect(files).toBeFocused();
		await page.keyboard.press('ArrowLeft');
		await expect(newTab).toBeFocused();
		await page.keyboard.press('Home');
		await expect(files).toBeFocused();
		await page.keyboard.press('End');
		await expect(newTab).toBeFocused();
		await expect(newTab).toHaveAttribute('aria-selected', 'true');

		await page.keyboard.press('Home');
		await page.keyboard.press('Enter');
		await expect(files).toHaveAttribute('aria-selected', 'true');
		const filesPanel = await expectControlsItsPanel(page, files, 'Files');
		await expect(filesPanel.getByRole('treeitem', { name: 'Open seed.txt' })).toBeVisible();
		await expect(page.getByRole('tabpanel', { name: 'New tab', exact: true })).toHaveCount(0);

		await files.focus();
		await page.keyboard.press('End');
		await expect(newTab).toBeFocused();
		await page.keyboard.press('Space');
		await expect(newTab).toHaveAttribute('aria-selected', 'true');

		await newTab.focus();
		await page.keyboard.press('Tab');
		await expect(closeNewTab).toBeFocused();
		await page.keyboard.press('Enter');
		await expectPanels(page, ['tab "Files" [selected]']);
		await expect(page.getByRole('button', { name: 'Close Files', exact: true })).toHaveCount(1);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the X closes Files in its workstream, and the right-click menu hides or shows it in every workstream', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const first = await seedWorkstream(
			page,
			await createSourceRepo(app.root, 'first'),
			'e2e-close-files-first',
			'First',
		);
		await seedWorkstream(
			page,
			await createSourceRepo(app.root, 'second'),
			'e2e-close-files-second',
			'Second',
		);
		const files = inspectorTab(page, 'Files');
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const changesRow = inspector.getByRole('button', { name: /^Changes/u });
		const switchTo = (name: string) =>
			page.getByRole('link', { name: new RegExp(`${name}$`) }).click();

		await openWorkstream(page, first.workstreamId);
		await showInspector(page);
		await expect(files).toBeVisible({ timeout: 20_000 });
		await files.click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Hide Files in every workstream' }).click();
		await expect(changesRow).toBeFocused();
		await expect(panels(page)).toHaveCount(0);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'inspector-files-hidden-everywhere');

		await switchTo('Second');
		await expect(changesRow).toBeVisible({ timeout: 20_000 });
		await expect(panels(page)).toHaveCount(0);
		await changesRow.click();
		await expectPanels(page, ['tab "Files" [selected]']);

		await switchTo('First');
		await expect(changesRow).toBeVisible({ timeout: 20_000 });
		await expect(panels(page)).toHaveCount(0);

		await switchTo('Second');
		await expect(files).toBeVisible({ timeout: 20_000 });
		await files.click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Show Files in every workstream' }).click();

		await switchTo('First');
		await expect(files).toBeVisible({ timeout: 20_000 });
		await expect(
			page
				.getByRole('tabpanel', { name: 'Files' })
				.getByRole('treeitem', { name: 'Open seed.txt' }),
		).toBeVisible();

		await files.hover();
		await page.getByRole('button', { name: 'Close Files', exact: true }).click();
		await expect(changesRow).toBeFocused();
		await expect(panels(page)).toHaveCount(0);

		await switchTo('Second');
		await expect(files).toBeVisible({ timeout: 20_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a click on the + opens a new browser tab, and its right-click menu offers only what is closed', async () => {
	test.setTimeout(120_000);
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end('<!doctype html><title>Lobby</title><h1>Lobby</h1>');
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-inspector-add-ws', 'Inspector add');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const add = page.getByRole('button', { name: 'New browser tab' });
		const menu = page.getByTestId('extension-inspector-panel-picker');
		const address = page.getByRole('textbox', { name: 'Page address' });
		await expect(add).not.toHaveAttribute('aria-haspopup');
		await expect(add).toHaveAttribute('aria-keyshortcuts', 'Shift+F10');

		await add.click();
		await expect(address).toBeFocused();
		await expect(inspectorTab(page, 'New tab')).toHaveAttribute('aria-selected', 'true');
		await expect(add).toHaveAttribute('aria-expanded', 'false');
		await expect(menu).toHaveCount(0);
		await address.fill(`${origin}/`);
		await address.press('Enter');
		await expect(inspectorTab(page, 'Lobby')).toHaveAttribute('aria-selected', 'true', {
			timeout: 20_000,
		});

		await inspectorTab(page, 'Files').hover();
		await page.getByRole('button', { name: 'Close Files', exact: true }).click();
		await expectPanels(page, ['tab "Lobby" [selected]']);

		await add.click({ button: 'right' });
		await expect(add).toHaveAttribute('aria-expanded', 'true');
		await expect(menu).toMatchAriaSnapshot(`
			- menu:
			  - /children: equal
			  - text: Open panel
			  - menuitem "Open Files"
			  - menuitem "Open Media"
			  - menuitem "Browser"
		`);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'inspector-add-menu');
		await page.keyboard.press('Escape');
		await expect(menu).toBeHidden();

		await add.focus();
		await page.keyboard.press('Shift+F10');
		await expect(menu.getByRole('menuitem', { name: 'Open Files' })).toBeVisible();
		await page.keyboard.press('ArrowDown');
		await expect(menu.getByRole('menuitem', { name: 'Open Files' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expectPanels(page, ['tab "Files" [selected]', 'tab "Lobby"']);

		await add.click({ button: 'right' });
		await expect(menu.getByRole('menuitem', { name: 'Browser', exact: true })).toBeVisible();
		await expect(menu.getByRole('menuitem', { name: 'Open Files' })).toHaveCount(0);
		await menu.getByRole('menuitem', { name: 'Browser', exact: true }).click();
		await expect(address.last()).toBeFocused();
		await expectPanels(page, ['tab "Files"', 'tab "Lobby"', 'tab "New tab" [selected]']);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
