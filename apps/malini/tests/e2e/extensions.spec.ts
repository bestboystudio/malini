import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectAssistantReply,
	expectCleanConsole,
	git,
	launchMalini,
	openWorkstream,
	recordBrowser,
	seedWorkstream,
	sendPrompt,
	type LaunchedApp,
	openProfilePage,
	openTools,
} from './harness';
import { fakeBestboy, openUrl, signInUrl, type ExtensionFile } from './fake-bestboy';

function svelteExtension(
	version: string,
	publisher = 'szymeo',
	name = 'svelte',
	displayName = 'Svelte',
	mcpServers: Record<string, { url: string }> = { svelte: { url: 'https://mcp.svelte.dev/mcp' } },
): ExtensionFile[] {
	return [
		{
			path: 'malini.json',
			text: JSON.stringify({
				apiVersion: 2,
				publisher,
				name,
				version,
				displayName,
				description: 'Svelte 5 docs, the autofixer and best-practice skills, for every agent.',
				repository: 'https://github.com/sveltejs/ai-tools',
				contributes: { mcpServers },
			}),
		},
		{ path: 'README.md', text: '# Svelte\n\nAsk any chat to check a component.' },
		{ path: 'skills/runes/SKILL.md', text: '---\nname: runes\n---\nUse runes.' },
	];
}

function pluginsOfEachPrompt(app: LaunchedApp): string[][] {
	let text = '';
	try {
		text = readFileSync(join(app.home, 'malini-plugins.jsonl'), 'utf8');
	} catch {
		return [];
	}
	return text
		.split('\n')
		.filter(Boolean)
		.map((line) => {
			const entry: unknown = JSON.parse(line);
			const plugins =
				typeof entry === 'object' && entry !== null ? Reflect.get(entry, 'plugins') : null;
			return Array.isArray(plugins) ? plugins.map(String) : [];
		});
}

async function openMarketplaceByHash(page: Page): Promise<Locator> {
	await page.evaluate(() => {
		location.hash = '#/tools/marketplace';
	});
	const tools = page.getByTestId('tools-page');
	await expect(tools.getByRole('heading', { name: 'Marketplace', level: 1 })).toBeVisible({
		timeout: 20_000,
	});
	return tools;
}

test('Tools, Marketplace installs an extension into the next prompt of every chat, turns it off, and uninstalls it', async () => {
	test.setTimeout(240_000);
	const platform = await fakeBestboy();
	platform.listExtension(svelteExtension('1.0.4'));
	const app = await launchMalini({ env: { MALINI_BESTBOY_ORIGIN: platform.origin } });
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-extensions-ws', 'Extensions workstream');
		await openWorkstream(page, seeded.workstreamId);
		await expect(page.getByTestId('sidebar-open-extensions')).toHaveCount(0);

		let marketplace = await openTools(page, 'Marketplace');
		const available = marketplace.getByRole('list', { name: 'Extensions in the marketplace' });
		const listed = available.getByRole('listitem', { name: 'Svelte', exact: true });
		await expect(listed).toContainText('Svelte 5 docs, the autofixer');
		await listed.getByRole('button', { name: 'Svelte', exact: true }).click();
		await expect(listed.getByText('Ask any chat to check a component.')).toBeVisible();
		await expect(listed).toContainText('Connects to mcp.svelte.dev');
		await expect(listed.getByRole('list', { name: 'What Svelte adds' })).toContainText('runes');
		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-1-marketplace');

		await listed.getByRole('button', { name: 'Install Svelte' }).click();
		const installed = marketplace.getByRole('list', { name: 'Installed extensions' });
		await expect(installed.getByRole('switch', { name: 'Svelte' })).toHaveAttribute(
			'aria-checked',
			'true',
			{ timeout: 20_000 },
		);
		await expect(available.getByRole('listitem', { name: 'Svelte', exact: true })).toHaveCount(0);

		await openWorkstream(page, seeded.workstreamId);
		await sendPrompt(page, 'Which Svelte tools do you have?');
		await expectAssistantReply(page);
		await expect.poll(() => pluginsOfEachPrompt(app).at(-1)?.length ?? 0).toBe(1);
		const [folder] = pluginsOfEachPrompt(app).at(-1) ?? [];
		expect(folder).toMatch(/extensions\/installed\/svelte@1\.0\.4$/u);
		expect(readFileSync(join(folder ?? '', '.mcp.json'), 'utf8')).toContain('mcp.svelte.dev');
		expect(readFileSync(join(folder ?? '', 'skills/runes/SKILL.md'), 'utf8')).toContain(
			'Use runes.',
		);

		marketplace = await openTools(page, 'Marketplace');
		const onOff = marketplace.getByRole('switch', { name: 'Svelte' });
		await onOff.click();
		await expect(onOff).toHaveAttribute('aria-checked', 'false');
		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-2-installed-off');

		const promptsBefore = pluginsOfEachPrompt(app).length;
		await openWorkstream(page, seeded.workstreamId);
		await sendPrompt(page, 'And now?');
		await expect.poll(() => pluginsOfEachPrompt(app).length).toBeGreaterThan(promptsBefore);
		expect(pluginsOfEachPrompt(app).at(-1)).toEqual([]);

		marketplace = await openTools(page, 'Marketplace');
		const mine = marketplace
			.getByRole('list', { name: 'Installed extensions' })
			.getByRole('listitem', { name: 'Svelte', exact: true });
		await mine.getByRole('button', { name: 'Svelte', exact: true }).click();
		await mine.getByRole('button', { name: 'Uninstall' }).click();
		await expect(marketplace.getByRole('button', { name: 'Install Svelte' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(marketplace.getByRole('list', { name: 'Installed extensions' })).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
		platform.close();
	}
});

test('Tools, Marketplace undoes only the switch that failed', async () => {
	test.setTimeout(180_000);
	const platform = await fakeBestboy();
	platform.listExtension(svelteExtension('1.0.0', 'szymeo', 'zulu', 'Zulu'));
	platform.listExtension(svelteExtension('1.0.0', 'szymeo', 'kit', 'Kit'));
	const app = await launchMalini({
		env: { MALINI_BESTBOY_ORIGIN: platform.origin },
		allowedDiagnostics: [/Its publisher withdrew Zulu 1\.0\.0\./u],
	});
	try {
		const { page } = app;
		const marketplace = await openMarketplaceByHash(page);
		const available = marketplace.getByRole('list', { name: 'Extensions in the marketplace' });
		const installed = marketplace.getByRole('list', { name: 'Installed extensions' });
		await available.getByRole('button', { name: 'Install Zulu' }).click({ timeout: 20_000 });
		const zulu = installed.getByRole('switch', { name: 'Zulu' });
		await expect(zulu).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 });
		await zulu.click();
		await expect(zulu).toHaveAttribute('aria-checked', 'false');
		await marketplace.evaluate((tools) => {
			const view = tools.ownerDocument.defaultView;
			const kitShown = (): boolean =>
				tools.querySelector('[role="switch"][aria-label="Kit"]') !== null;
			const seen: boolean[] = [kitShown()];
			Reflect.set(view, 'kitSeen', seen);
			new view.MutationObserver(() => {
				if (seen.at(-1) !== kitShown()) seen.push(kitShown());
			}).observe(tools, { childList: true, subtree: true });
		});

		platform.yankExtension('szymeo', 'zulu', '1.0.0');
		const release = platform.holdDownloads();
		await available.getByRole('button', { name: 'Install Kit' }).click();
		await expect
			.poll(() => platform.requests.some(({ path }) => path.endsWith('/kit/1.0.0.malini')))
			.toBe(true);
		await zulu.click();
		release();

		await expect(installed.getByRole('alert')).toContainText('Its publisher withdrew Zulu 1.0.0.', {
			timeout: 20_000,
		});
		await expect(installed.getByRole('switch', { name: 'Kit' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await expect(zulu).toHaveAttribute('aria-checked', 'false');
		expect(await page.evaluate(() => Reflect.get(globalThis, 'kitSeen'))).toEqual([false, true]);
		expectCleanConsole(app);
	} finally {
		await app.close();
		platform.close();
	}
});

test('Tools, Marketplace lets you allow the fix of a withdrawn extension that reaches a new host, then turn it on', async () => {
	test.setTimeout(180_000);
	const platform = await fakeBestboy();
	platform.listExtension(svelteExtension('1.0.0'));
	const app = await launchMalini({
		env: { MALINI_BESTBOY_ORIGIN: platform.origin },
		allowedDiagnostics: [/The marketplace is down for a minute\./u],
	});
	try {
		const { page } = app;
		const marketplace = await openMarketplaceByHash(page);
		const installed = marketplace.getByRole('list', { name: 'Installed extensions' });
		await marketplace.getByRole('button', { name: 'Install Svelte' }).click({ timeout: 20_000 });
		const onOff = installed.getByRole('switch', { name: 'Svelte' });
		await expect(onOff).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 });
		await page.evaluate(() => {
			location.hash = '#/tools';
		});
		await expect(page.getByRole('heading', { name: 'Skills', level: 1 })).toBeVisible();

		platform.yankExtension('szymeo', 'svelte', '1.0.0');
		platform.listExtension(
			svelteExtension('1.0.1', 'szymeo', 'svelte', 'Svelte', {
				svelte: { url: 'https://mcp.svelte.dev/mcp' },
				kit: { url: 'https://kit.svelte.dev/mcp' },
			}),
		);
		await openMarketplaceByHash(page);
		const mine = installed.getByRole('listitem', { name: 'Svelte', exact: true });
		await expect(mine).toContainText('Its publisher withdrew this version', { timeout: 20_000 });
		await expect(onOff).toHaveAttribute('aria-checked', 'false');
		await expect(mine).toContainText('Its next version also connects to kit.svelte.dev');
		const allow = mine.getByRole('button', { name: 'Allow Svelte to connect to kit.svelte.dev' });

		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-withdrawn-fix-waits');

		platform.failNextDownload('The marketplace is down for a minute.');
		await allow.click();
		await expect(mine.getByRole('alert')).toHaveText('The marketplace is down for a minute.');
		await captureFlow(app, 'extensions-withdrawn-fix-failed');
		await allow.click();

		await expect(allow).toHaveCount(0, { timeout: 20_000 });
		await expect(mine).not.toContainText('Its publisher withdrew');
		await expect(mine.getByRole('alert')).toHaveCount(0);
		await expect(onOff).toBeEnabled();
		await expect(onOff).toHaveAttribute('aria-checked', 'false');
		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-withdrawn-fix-allowed');

		await onOff.click();
		await expect(onOff).toHaveAttribute('aria-checked', 'true');
		await expect(onOff).toBeEnabled();
		await expect(mine.getByRole('alert')).toHaveCount(0);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-withdrawn-fix-on');
		expectCleanConsole(app);
	} finally {
		await app.close();
		platform.close();
	}
});

test('Profile signs in to Bestboy from Settings, Accounts, claims a handle, and publishes what a repository commits', async () => {
	test.setTimeout(240_000);
	const platform = await fakeBestboy();
	const app = await launchMalini({ env: { MALINI_BESTBOY_ORIGIN: platform.origin } });
	try {
		const { page } = app;
		await recordBrowser(app);
		const source = await createSourceRepo(app.root, 'svelte-extension');
		for (const file of svelteExtension('1.0.0')) {
			mkdirSync(join(source, file.path, '..'), { recursive: true });
			writeFileSync(join(source, file.path), file.text);
		}
		await git(source, ['add', '.']);
		await git(source, ['commit', '-m', 'Svelte extension']);
		const seeded = await seedWorkstream(page, source, 'e2e-publish-ws', 'Publish workstream');
		await openWorkstream(page, seeded.workstreamId);

		const profile = await openProfilePage(page);
		const yours = profile.getByRole('region', { name: 'Extensions you publish' });
		const row = yours.getByRole('listitem', { name: 'Svelte' });
		await expect(row).toContainText('Not published yet', { timeout: 20_000 });
		const publish = row.getByRole('button', { name: 'Publish 1.0.0' });
		await expect(publish).toBeDisabled();
		await expect(yours).toContainText('Sign in to Bestboy in Settings, Accounts to publish.');

		await yours.getByRole('link', { name: 'Settings, Accounts' }).click();
		const account = page.getByRole('dialog', { name: 'Settings' }).getByTestId('bestboy-account');
		await account.getByRole('button', { name: 'Sign in' }).click();
		const { state } = await signInUrl(app, platform, 1);
		await openUrl(app, `malini://auth?code=e2e-code&state=${state}`);
		await expect(account).toContainText('Signed in to Bestboy as E2E Person', {
			timeout: 20_000,
		});
		await page.getByRole('button', { name: 'Close settings' }).click();
		await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
		await yours.getByLabel('Publish under bestboy.dev/@').fill('szymeo');
		await yours.getByRole('button', { name: 'Claim' }).click();
		await expect(publish).toBeEnabled({ timeout: 20_000 });
		await yours.scrollIntoViewIfNeeded();
		await page.mouse.move(0, 0);
		await captureFlow(app, 'extensions-4-publish');

		await publish.click();
		await expect(row).toContainText('Published 1.0.0', { timeout: 20_000 });
		const upload = platform.requests.find(
			({ method, path }) => method === 'POST' && path === '/api/extensions/szymeo/svelte/versions',
		);
		expect(upload?.authorization).toBe('Bearer e2e-token-1');
		expect(upload?.contentType).toBe('application/gzip');

		const tools = await openTools(page, 'Marketplace');
		await expect(
			tools
				.getByRole('list', { name: 'Extensions in the marketplace' })
				.getByRole('listitem', { name: 'Svelte', exact: true }),
		).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
		platform.close();
	}
});

test('Tools, Marketplace says when the marketplace cannot be reached and tries again', async () => {
	test.setTimeout(120_000);
	const platform = await fakeBestboy();
	const origin = platform.origin;
	platform.close();
	const app = await launchMalini({ env: { MALINI_BESTBOY_ORIGIN: origin } });
	try {
		const { page } = app;
		await page.evaluate(() => {
			location.hash = '#/tools/marketplace';
		});
		await page.reload();
		const marketplace = page.getByTestId('tools-page');
		await expect(marketplace.getByRole('heading', { name: 'Marketplace', level: 1 })).toBeVisible({
			timeout: 20_000,
		});
		await expect(marketplace.getByText('Malini could not reach the marketplace')).toBeVisible({
			timeout: 30_000,
		});
		await expect(marketplace.getByRole('button', { name: 'Try again' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
