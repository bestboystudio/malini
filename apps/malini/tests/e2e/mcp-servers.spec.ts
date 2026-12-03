import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectAssistantReply,
	expectCleanConsole,
	type LaunchedApp,
	launchMalini,
	openTools,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	temporaryRoot,
} from './harness';

const SERVERS = [
	{ name: 'codebase-memory-mcp', status: 'connected', source: 'user', toolCount: 14 },
	{ name: 'plugin:productivity:linear', status: 'needs-auth', source: 'plugin' },
	{ name: 'plugin:productivity:datadog', status: 'needs-auth', source: 'plugin' },
	{ name: 'claude.ai Gmail', status: 'failed', source: 'claudeai', error: 'Connection closed' },
	{ name: 'claude.ai Google Calendar', status: 'connected', source: 'claudeai', toolCount: 9 },
	{ name: 'plugin:productivity:google-calendar', status: 'needs-auth', source: 'plugin' },
];

function claudeHome(): { root: string; settingsFile: string } {
	const root = temporaryRoot();
	const settingsFile = join(root, 'home', '.claude', 'settings.json');
	mkdirSync(join(root, 'home', '.claude'), { recursive: true });
	writeFileSync(settingsFile, JSON.stringify({ theme: 'dark' }, null, 2));
	return { root, settingsFile };
}

async function captureOpenedUrls(app: LaunchedApp): Promise<() => Promise<string[]>> {
	await app.electronApp.evaluate(({ shell }) => {
		const opened: string[] = [];
		Reflect.set(globalThis, '__openedUrls', opened);
		shell.openExternal = async (url) => {
			opened.push(url);
		};
	});
	return () =>
		app.electronApp.evaluate(() => {
			const opened: unknown = Reflect.get(globalThis, '__openedUrls');
			return Array.isArray(opened) ? opened.map(String) : [];
		});
}

function deniedServers(settingsFile: string): unknown {
	return JSON.parse(readFileSync(settingsFile, 'utf8')).deniedMcpServers ?? [];
}

function liveSwitches(commandLog: string): unknown[] {
	let lines: string[];
	try {
		lines = readFileSync(commandLog, 'utf8').split('\n').filter(Boolean);
	} catch {
		return [];
	}
	return lines
		.map((line): unknown => JSON.parse(line))
		.flatMap((command) =>
			isRecord(command) && command['cmd'] === 'switch_mcp_server'
				? [{ serverName: command['serverName'], on: command['on'], folders: command['folders'] }]
				: [],
		);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

async function openMcpServers(page: LaunchedApp['page']): Promise<Locator> {
	await openTools(page, 'MCP servers');
	return page.getByRole('region', { name: 'MCP servers' });
}

async function backToWorkstream(page: LaunchedApp['page']): Promise<void> {
	await page.getByTestId('tools-sidebar').getByRole('link', { name: 'Workstreams' }).click();
	await expect(page.getByTestId('transcript-pane')).toBeVisible({ timeout: 20_000 });
}

test('the MCP panel groups servers by their fix, and Fix walks them one after another', async () => {
	test.setTimeout(180_000);
	const { root, settingsFile } = claudeHome();
	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS),
			FAKE_BRIDGE_MCP_STUCK: JSON.stringify(['claude.ai Gmail']),
		},
	});
	try {
		const { page } = app;
		const openedUrls = await captureOpenedUrls(app);
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-fix-ws', 'MCP fix');
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'Check the servers');
		await expectAssistantReply(page);

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		const panel = page.getByRole('dialog', { name: 'MCP server status' });
		await expect(panel.getByTestId('session-mcp-ready-count')).toHaveText('2 of 6 ready');
		await expect(
			panel.getByRole('region', { name: 'Sign in' }).getByTestId('session-mcp-display-name'),
		).toHaveText(['Linear', 'Datadog']);
		await expect(panel.getByRole('region', { name: 'Reconnect on claude.ai' })).toContainText(
			'Gmail',
		);
		const duplicates = panel.getByRole('region', { name: 'Duplicates' });
		await expect(duplicates).toContainText('Google Calendar');
		await expect(duplicates).toContainText('productivity');
		await captureFlow(app, 'mcp-panel');

		await panel.getByRole('button', { name: 'Fix 3 MCP servers' }).click();
		const fix = page.getByRole('dialog', { name: 'Fix MCP servers' });
		await expect(fix.getByRole('progressbar', { name: 'MCP servers done' })).toHaveAttribute(
			'aria-valuenow',
			'2',
		);
		await expect
			.poll(openedUrls)
			.toEqual([
				'https://auth.example.test/plugin:productivity:linear',
				'https://auth.example.test/plugin:productivity:datadog',
			]);
		await expect(fix.getByRole('alert')).toContainText('Connection closed');
		await expect(fix.getByRole('region', { name: 'Gmail' })).toContainText(
			'reconnect Gmail on claude.ai',
		);
		await captureFlow(app, 'mcp-fix-claude-ai');

		await fix.getByRole('button', { name: 'Skip' }).click();
		await expect(fix.getByRole('heading', { name: 'Done' })).toBeVisible();
		await expect(fix.getByTestId('mcp-fix-summary')).toHaveText('2 fixed · 1 skipped');
		await fix.getByRole('button', { name: 'Close' }).last().click();
		await expect(fix).toBeHidden();

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		await expect(panel.getByTestId('session-mcp-ready-count')).toHaveText('4 of 6 ready');
		await panel.getByRole('button', { name: 'Turn off Google Calendar' }).click();
		await expect
			.poll(() => deniedServers(settingsFile))
			.toEqual([{ serverName: 'plugin:productivity:google-calendar' }]);
		await expect(panel.getByTestId('session-mcp-ready-count')).toHaveText('4 of 5 ready');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('browser MCP servers show as hidden from agents, in the panel and on the MCP servers page, with nothing to fix', async () => {
	test.setTimeout(180_000);
	const { root } = claudeHome();
	const hidden = "Hidden from agents. Malini's browser does this";
	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify([
				{ name: 'codebase-memory-mcp', status: 'connected', source: 'user', toolCount: 14 },
				{ name: 'playwright', status: 'connected', source: 'user', toolCount: 21, browser: true },
				{
					name: 'chrome-devtools',
					status: 'failed',
					source: 'user',
					error: 'Connection closed',
					browser: true,
				},
			]),
		},
	});
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-browsers', 'Browsers');
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'Check the servers');
		await expectAssistantReply(page);

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		const panel = page.getByRole('dialog', { name: 'MCP server status' });
		await expect(panel.getByTestId('session-mcp-ready-count')).toHaveText('1 of 1 ready');
		const browsers = panel.getByRole('region', { name: 'Browsers' });
		await expect(browsers).toContainText(hidden);
		await expect(browsers.getByTestId('session-mcp-display-name')).toHaveText([
			'Playwright',
			'Chrome Devtools',
		]);
		await expect(panel.getByRole('button', { name: /^(Fix|Retry|Sign in)/u })).toHaveCount(0);
		await captureFlow(app, 'mcp-panel-browsers');

		await panel.getByRole('button', { name: 'Manage MCP servers' }).click();
		await expect(page.getByTestId('tools-page').getByRole('heading', { level: 1 })).toHaveText(
			'MCP servers',
		);
		await expect(page).toHaveURL(
			(url) => url.hash === `#/tools/mcp-servers?workstream=${workstreamId}`,
		);
		const servers = page.getByRole('region', { name: 'MCP servers' });
		await expect(servers).toContainText('What a chat in this workstream connects.');
		for (const name of ['playwright', 'chrome-devtools']) {
			await expect(servers.locator(`[data-mcp-server-id="${name}"]`)).toContainText(hidden);
		}
		await expect(servers.getByRole('button', { name: /^(Fix|Retry|Sign in)/u })).toHaveCount(0);
		await captureFlow(app, 'mcp-settings-browsers');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Tools lists MCP servers by where they come from, signs in, and turns one off', async () => {
	test.setTimeout(180_000);
	const { root, settingsFile } = claudeHome();
	const app = await launchMalini({
		profile: root,
		env: { FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS) },
	});
	try {
		const { page } = app;
		const openedUrls = await captureOpenedUrls(app);
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-settings', 'MCP');
		await openWorkstream(page, workstreamId);
		const servers = await openMcpServers(page);
		await expect(servers.getByRole('region')).toHaveText([
			/^claude\.ai connectors/u,
			/^Plugin · productivity/u,
			/^Your servers/u,
		]);
		await expect(servers.getByRole('button', { name: 'Fix 3 MCP servers' })).toBeVisible();
		await captureFlow(app, 'mcp-settings');

		await servers.getByRole('button', { name: 'Sign in to Linear' }).click();
		await expect.poll(openedUrls).toEqual(['https://auth.example.test/plugin:productivity:linear']);
		const linear = servers.locator('[data-mcp-server-id="plugin:productivity:linear"]');
		await expect(linear).toHaveAttribute('data-mcp-status', 'connected');
		await expect(linear).toContainText('2 tools');

		await servers.getByRole('switch', { name: 'MCP server Datadog' }).click();
		await expect
			.poll(() => deniedServers(settingsFile))
			.toEqual([{ serverName: 'plugin:productivity:datadog' }]);
		await servers.getByRole('button', { name: /^Off/u }).click();
		await expect(servers.getByRole('heading', { level: 4 })).toHaveText(['Datadog']);

		await backToWorkstream(page);
		await openMcpServers(page);
		await expect(
			servers.locator('[data-mcp-server-id="plugin:productivity:datadog"]'),
		).toHaveAttribute('data-mcp-status', 'off');
		await servers.getByRole('switch', { name: 'MCP server Datadog' }).click();
		await expect.poll(() => deniedServers(settingsFile)).toEqual([]);

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('skipping a sign-in in Fix stops waiting for it', async () => {
	test.setTimeout(180_000);
	const { root } = claudeHome();
	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS.slice(0, 3)),
			FAKE_BRIDGE_MCP_SIGN_IN_DELAY_MS: '1500',
		},
	});
	try {
		const { page } = app;
		await captureOpenedUrls(app);
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-skip-ws', 'MCP skip');
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'Check the servers');
		await expectAssistantReply(page);

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		const panel = page.getByRole('dialog', { name: 'MCP server status' });
		await panel.getByRole('button', { name: 'Fix 2 MCP servers' }).click();
		const fix = page.getByRole('dialog', { name: 'Fix MCP servers' });
		await expect(fix.getByRole('status')).toContainText('Waiting for Linear');
		await fix.getByRole('button', { name: 'Skip' }).click();
		await expect(fix.getByRole('status')).toContainText('Waiting for Datadog');
		await expect(fix.getByTestId('mcp-fix-summary')).toHaveText('1 fixed · 1 skipped');
		await fix.getByRole('button', { name: 'Close' }).last().click();

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		await expect(
			panel.getByRole('region', { name: 'Sign in' }).getByTestId('session-mcp-display-name'),
		).toHaveText(['Linear']);

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a reconnect that reports an error after its server connected keeps the server fixed', async () => {
	test.setTimeout(180_000);
	const { root } = claudeHome();
	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify([
				{ name: 'flaky', status: 'failed', source: 'user', error: 'Connection closed' },
				{ name: 'stuck', status: 'failed', source: 'user', error: 'Connection closed' },
			]),
			FAKE_BRIDGE_MCP_STUCK: JSON.stringify(['stuck']),
			FAKE_BRIDGE_MCP_RECONNECT_ERRORS: JSON.stringify({ flaky: 'Reconnect timed out' }),
		},
		allowedDiagnostics: [/Reconnect timed out/u],
	});
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-late-ws', 'MCP late');
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'Check the servers');
		await expectAssistantReply(page);

		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		const panel = page.getByRole('dialog', { name: 'MCP server status' });
		await panel.getByRole('button', { name: 'Fix 2 MCP servers' }).click();
		const fix = page.getByRole('dialog', { name: 'Fix MCP servers' });
		await expect(fix.getByRole('region', { name: 'Stuck' }).getByRole('alert')).toContainText(
			'Connection closed',
		);
		await expect(fix.getByTestId('mcp-fix-summary')).toHaveText('1 fixed · 1 to go');

		await fix.getByRole('button', { name: 'Skip' }).click();
		await expect(fix.getByRole('heading', { name: 'Done' })).toBeVisible();
		await expect(fix.getByTestId('mcp-fix-summary')).toHaveText('1 fixed · 1 skipped');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a switch reaches the Claude Code of an open chat at once and is undone where it was off', async () => {
	test.setTimeout(180_000);
	const { root } = claudeHome();
	const commandLog = join(root, 'mcp-commands.jsonl');
	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS),
			FAKE_BRIDGE_MCP_COMMAND_LOG: commandLog,
		},
	});
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-live-ws', 'MCP live');
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'Check the servers');
		await expectAssistantReply(page);
		const servers = await openMcpServers(page);
		const memory = servers.getByRole('switch', { name: 'MCP server Codebase Memory' });

		await memory.click();
		await expect
			.poll(() => liveSwitches(commandLog))
			.toEqual([{ serverName: 'codebase-memory-mcp', on: false, folders: [] }]);
		await expect(servers.locator('[data-mcp-server-id="codebase-memory-mcp"]')).toHaveAttribute(
			'data-mcp-status',
			'off',
		);
		await expect(servers.getByRole('region', { name: 'Your servers' })).toContainText(
			'Codebase Memory',
		);

		await memory.click();
		await expect
			.poll(() => liveSwitches(commandLog))
			.toEqual([
				{ serverName: 'codebase-memory-mcp', on: false, folders: [] },
				{
					serverName: 'codebase-memory-mcp',
					on: true,
					folders: [expect.stringContaining(workstreamId)],
				},
			]);
		await backToWorkstream(page);
		await page.getByRole('button', { name: 'View MCP server status' }).hover();
		await expect(
			page
				.getByRole('dialog', { name: 'MCP server status' })
				.getByTestId('session-mcp-ready-count'),
		).toHaveText('2 of 6 ready');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Tools shows the MCP servers it saw last time at once after a relaunch', async () => {
	test.setTimeout(180_000);
	const { root } = claudeHome();
	const first = await launchMalini({
		profile: root,
		env: { FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS) },
	});
	let workstreamId: string;
	try {
		const { page } = first;
		const source = await createSourceRepo(first.root);
		({ workstreamId } = await seedWorkstream(page, source, 'e2e-mcp-cache-ws', 'MCP cache'));
		await openWorkstream(page, workstreamId);
		const servers = await openMcpServers(page);
		await expect(servers.locator('[data-mcp-server-id]')).toHaveCount(SERVERS.length);
		expectCleanConsole(first);
		await first.quit();
	} catch (error) {
		await first.close();
		throw error;
	}

	const app = await launchMalini({
		profile: root,
		env: {
			FAKE_BRIDGE_MCP_SERVERS: JSON.stringify(SERVERS),
			FAKE_BRIDGE_MCP_WATCH_DELAY_MS: '600000',
		},
	});
	try {
		const { page } = app;
		await openWorkstream(page, workstreamId);
		const servers = await openMcpServers(page);

		await expect(servers.locator('[data-mcp-server-id]')).toHaveCount(SERVERS.length);
		await expect(servers.locator('[data-mcp-server-id="codebase-memory-mcp"]')).toHaveAttribute(
			'data-mcp-status',
			'connected',
		);
		await expect(servers.getByRole('button', { name: 'Check MCP servers again' })).toBeDisabled();
		await captureFlow(app, 'mcp-settings-cached');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
