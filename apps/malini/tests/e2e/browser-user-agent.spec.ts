import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import {
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

const SITE_USER_AGENT =
	/ AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Electron\/[\d.]+ Safari\/537\.36$/;

test('a page and the requests behind it name Electron alike, so a Cloudflare check lets the page through', async () => {
	test.setTimeout(120_000);
	const seen: { header?: string; script?: string } = {};
	const server = createServer((request, response) => {
		const url = new URL(request.url ?? '/', 'http://localhost');
		if (url.pathname === '/seen') {
			seen.script = url.searchParams.get('agent') ?? '';
			response.end();
			return;
		}
		seen.header = request.headers['user-agent'] ?? '';
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(
			"<!doctype html><title>Agent</title><script>fetch('/seen?agent=' + encodeURIComponent(navigator.userAgent))</script>",
		);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-browser-user-agent-ws', 'User agent');
		await openWorkstream(page, seeded.workstreamId);
		await showInspector(page);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		await expect(inspector.getByRole('tab', { name: 'Files' })).toBeVisible({ timeout: 20_000 });
		await page.getByRole('button', { name: 'Open inspector panel' }).click();
		await page.getByRole('menuitem', { name: 'Browser', exact: true }).click();
		const address = page.getByRole('textbox', { name: 'Page address' }).last();
		await address.fill(`${origin}/`);
		await address.press('Enter');
		await expect(inspector.getByRole('tab', { name: 'Agent', selected: true })).toBeVisible();

		await expect.poll(() => seen.script).toMatch(SITE_USER_AGENT);
		expect(seen.header).toBe(seen.script);
		expect(seen.header).not.toContain('Malini');
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
