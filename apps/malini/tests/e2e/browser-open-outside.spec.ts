import { realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	openedUrls,
	recordBrowser,
	seedWorkstream,
	showInspector,
	withoutConsoleErrors,
} from './harness';

const SITE = 'docs.example.com';
const GUIDE = `https://${SITE}/guide`;
const REFUSED = /Could not open the page in your browser · \/report\.html is not a file/u;

function serveSite(electronApp: ElectronApplication): Promise<void> {
	return electronApp.evaluate(({ net, session }, site) => {
		session.fromPartition('persist:malini-browser').protocol.handle('https', (request) => {
			if (new URL(request.url).hostname !== site)
				return net.fetch(request, { bypassCustomProtocolHandlers: true });
			return new Response('<!doctype html><title>Guide</title><h1>Guide</h1>', {
				headers: { 'content-type': 'text/html' },
			});
		});
	}, SITE);
}

async function openTab(page: Page, url: string): Promise<void> {
	await page.getByRole('button', { name: 'New browser tab' }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await expect(address).toBeFocused();
	await address.fill(url);
	await address.press('Enter');
}

function openOutside(panel: Locator): Promise<void> {
	return panel.getByRole('button', { name: 'Open in your browser' }).click();
}

test('Open in your browser hands the host the page of its own tab, a worktree page as its file, and says why when the file is gone', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini({ allowedDiagnostics: [REFUSED] });
	try {
		const { page, electronApp } = app;
		await recordBrowser(app);
		await serveSite(electronApp);
		const seeded = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-browser-open-outside-ws',
			'Open outside',
		);
		const report = join(realpathSync.native(seeded.worktree), 'report.html');
		writeFileSync(
			report,
			'<!doctype html><title>Weekly report</title><h1 id="totals">All green</h1>',
		);
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const tab = (name: string): Locator => inspector.getByRole('tab', { name, exact: true });
		const column = (name: string): Locator => inspector.getByRole('region', { name, exact: true });
		const shown = inspector.getByRole('tabpanel');

		await openTab(page, GUIDE);
		await expect(tab('Guide')).toBeVisible({ timeout: 20_000 });
		await openOutside(shown);
		await expect.poll(() => openedUrls(app)).toEqual([GUIDE]);

		await openTab(page, './report.html#totals');
		await expect(tab('Weekly report')).toBeVisible({ timeout: 20_000 });
		await openOutside(shown);
		const reportOutside = `${pathToFileURL(report).href}#totals`;
		await expect.poll(() => openedUrls(app)).toEqual([GUIDE, reportOutside]);

		await tab('Guide').click();
		const box = await shown.boundingBox();
		if (!box) throw new Error('the shown browser panel has no box');
		await tab('Weekly report').dragTo(shown, {
			targetPosition: { x: box.width * 0.85, y: box.height / 2 },
		});
		await expect(column('Weekly report')).toBeVisible({ timeout: 20_000 });
		await expect(column('Guide')).toBeVisible();
		await openOutside(column('Weekly report'));
		await expect.poll(() => openedUrls(app)).toEqual([GUIDE, reportOutside, reportOutside]);
		await openOutside(column('Guide'));
		await expect.poll(() => openedUrls(app)).toEqual([GUIDE, reportOutside, reportOutside, GUIDE]);
		await captureFlow(app, 'browser-open-outside-split');

		rmSync(report);
		await openOutside(column('Weekly report'));
		await expect(page.getByText(REFUSED)).toBeVisible({ timeout: 20_000 });
		expect(await openedUrls(app)).toEqual([GUIDE, reportOutside, reportOutside, GUIDE]);
		withoutConsoleErrors(app, REFUSED);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
