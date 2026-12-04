import { randomUUID } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SavedSecret } from '../../src/contract/secrets';
import {
	agentBrowserAnswer,
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	invoke,
	launchMalini,
	listEvents,
	openTools,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	type LaunchedApp,
} from './harness';

const STRIPE = 'sk-live-e2e-4f9a1c2b7d';
const REPLACED = 'sk-live-e2e-replaced-8e3d';

function secretsSeenByTheBridge(app: LaunchedApp): string {
	try {
		return readFileSync(join(app.home, 'malini-secrets.jsonl'), 'utf8');
	} catch {
		return '';
	}
}

function filesHolding(folder: string, text: string): string[] {
	return readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((entry) => {
		const path = join(folder, entry);
		try {
			return lstatSync(path).isFile() && readFileSync(path).includes(text);
		} catch (error) {
			if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
			throw error;
		}
	});
}

async function pasteInto(page: Page, selector: string, text: string): Promise<void> {
	await page.evaluate(`(() => {
		const data = new DataTransfer();
		data.setData('text/plain', ${JSON.stringify(text)});
		document
			.querySelector(${JSON.stringify(selector)})
			.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
	})()`);
}

async function openSecretsPage(page: Page): Promise<Locator> {
	await page.reload();
	return openTools(page, 'Secrets');
}

test('an agent asks for secrets on a card in the chat, the user saves one, and only its name reaches the agent and the transcript', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-secrets-ws', 'Secrets workstream');
		await openWorkstream(page, seeded.workstreamId);
		writeFileSync(
			join(app.home, 'malini-tool.json'),
			JSON.stringify({
				tool: 'secrets_request',
				input: {
					names: ['STRIPE_KEY', 'SENDGRID_KEY'],
					why: 'To create test customers in your Stripe sandbox.',
				},
			}),
		);

		await sendPrompt(page, 'MALINI_TOOL');
		const card = page.getByRole('region', {
			name: 'To create test customers in your Stripe sandbox.',
		});
		await expect(card).toBeVisible({ timeout: 20_000 });
		const save = card.getByRole('button', { name: 'Save', exact: true });
		await expect(save).toBeDisabled();
		await expect(page.getByTestId('chat-composer-input')).toBeFocused();
		await pasteInto(
			page,
			'[data-testid="chat-composer-input"]',
			`# shop\nexport STRIPE_KEY="${STRIPE}"\nGITHUB_TOKEN=ghp-not-asked\n`,
		);
		await expect(card.getByLabel('Value for STRIPE_KEY')).toHaveValue(STRIPE);
		await expect(card.getByLabel('Value for SENDGRID_KEY')).toHaveValue('');
		await expect(page.getByTestId('chat-composer-input')).not.toContainText('STRIPE_KEY');
		await expect(card.getByLabel('Value for STRIPE_KEY')).toHaveAttribute('type', 'password');
		await page.mouse.move(0, 0);
		await captureFlow(app, 'secrets-1-card');
		await save.click();
		await expect(card).toBeHidden({ timeout: 20_000 });

		const sessionId = currentSessionId(page);
		if (!sessionId) throw new Error('the chat has no session id');
		const delivered = async (): Promise<string> =>
			(await listEvents(page, sessionId))
				.filter(({ event }) => event.type === 'user.message')
				.map(({ event }) => String(event['text'] ?? ''))
				.find((text) => text.startsWith('Saved ')) ?? '';
		await expect.poll(delivered, { timeout: 20_000 }).toContain('Saved STRIPE_KEY for ');
		expect(await delivered()).toContain('SENDGRID_KEY was left empty, so it is still not set.');
		await expect(page.getByText('You saved STRIPE_KEY', { exact: true })).toBeVisible({
			timeout: 20_000,
		});
		await expect(
			page.getByTestId('chat-message-bubble-user').filter({ hasText: 'Saved STRIPE_KEY for' }),
		).toHaveCount(0);
		await expect.poll(() => secretsSeenByTheBridge(app), { timeout: 20_000 }).toContain(STRIPE);
		expect(JSON.stringify(await listEvents(page, sessionId))).not.toContain(STRIPE);
		expect(filesHolding(app.userDataDir, STRIPE)).toEqual([]);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'secrets-2-agent-told');

		const tools = await openSecretsPage(page);
		const row = tools.getByRole('listitem').filter({ hasText: 'STRIPE_KEY' });
		await expect(row).toBeVisible();
		await page.mouse.move(0, 0);
		await captureFlow(app, 'secrets-3-settings');
		await row.getByRole('button', { name: 'Replace STRIPE_KEY' }).click();
		await row.getByLabel('New value for STRIPE_KEY').fill(REPLACED);
		await row.getByRole('button', { name: 'Save' }).click();
		await expect
			.poll(async () => (await invoke<SavedSecret[]>(page, 'secrets.list', undefined)).length)
			.toBe(1);
		await expect(tools.getByLabel('New value for STRIPE_KEY')).toBeHidden({ timeout: 20_000 });
		expect(JSON.stringify(await invoke(page, 'secrets.list', undefined))).not.toContain(REPLACED);

		await tools.getByRole('button', { name: 'Delete STRIPE_KEY' }).click();
		await expect(tools.getByText('Nothing yet. When an agent asks for a secret')).toBeVisible({
			timeout: 20_000,
		});
		expect(await invoke(page, 'secrets.list', undefined)).toEqual([]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

function askAgainBehindTheCard(app: LaunchedApp, why: string): void {
	const askedAt = new Date().toISOString();
	const db = new DatabaseSync(join(app.userDataDir, 'malini.sqlite'));
	try {
		db.prepare(
			`INSERT INTO secret_requests (id, session_id, names, why, repository, asked_at)
			 SELECT ?, session_id, names, ?, repository, ? FROM secret_requests WHERE settled IS NULL`,
		).run(randomUUID(), why, askedAt);
		db.prepare(
			`UPDATE secret_requests SET settled = 'replaced', settled_at = ?
			 WHERE settled IS NULL AND why != ?`,
		).run(askedAt, why);
	} finally {
		db.close();
	}
}

test('a card the agent already asked again over gives way to the newer ask when you dismiss or save it', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini({ allowedDiagnostics: [/no longer waiting for secrets/u] });
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-secrets-again-ws', 'Asked again');
		await openWorkstream(page, seeded.workstreamId);
		writeFileSync(
			join(app.home, 'malini-tool.json'),
			JSON.stringify({
				tool: 'secrets_request',
				input: { names: ['STRIPE_KEY'], why: 'To charge a test card.' },
			}),
		);
		await sendPrompt(page, 'MALINI_TOOL');
		const first = page.getByRole('region', { name: 'To charge a test card.' });
		await expect(first).toBeVisible({ timeout: 20_000 });

		askAgainBehindTheCard(app, 'To refund the test card.');
		await first.getByRole('button', { name: 'Dismiss' }).click();
		const second = page.getByRole('region', { name: 'To refund the test card.' });
		await expect(second).toBeVisible({ timeout: 20_000 });
		await expect(first).toBeHidden();

		askAgainBehindTheCard(app, 'To void the test card.');
		await second.getByLabel('Value for STRIPE_KEY').click();
		await page.keyboard.type(STRIPE);
		await second.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('region', { name: 'To void the test card.' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(second).toBeHidden();
		expect(await invoke(page, 'secrets.list', undefined)).toEqual([]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

const PASTED_TOKEN = `ghp_${'E2eFakeToken0'.padEnd(36, 'x')}`;

test('a token pasted into the composer goes to the keychain, the agent gets its name, and Undo puts it back', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-paste-ws', 'Paste workstream');
		await openWorkstream(page, seeded.workstreamId);
		const input = page.getByTestId('chat-composer-input');
		await expect(input).toBeVisible({ timeout: 20_000 });

		await pasteInto(
			page,
			'[data-testid="chat-composer-input"]',
			`Call the API with ${PASTED_TOKEN} and report back`,
		);
		const row = page.getByTestId('pasted-secret');
		await expect(row).toHaveText(
			'GitHub token moved to your keychain. Claude gets $PASTED_GITHUB_TOKEN Undo',
			{ timeout: 20_000 },
		);
		await expect(input).toHaveText('Call the API with $PASTED_GITHUB_TOKEN and report back');
		const names = async (): Promise<string[]> =>
			(await invoke<SavedSecret[]>(page, 'secrets.list', undefined)).map(({ name }) => name);
		expect(await names()).toEqual(['PASTED_GITHUB_TOKEN']);
		expect(filesHolding(app.userDataDir, PASTED_TOKEN)).toEqual([]);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'paste-secret-1-kept');

		await row.getByRole('button', { name: 'Undo' }).click();
		await expect(input).toHaveText(`Call the API with ${PASTED_TOKEN} and report back`);
		await expect(row).toHaveText('Claude reads this GitHub token as typed Hide it');
		await expect.poll(names, { timeout: 20_000 }).toEqual([]);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'paste-secret-2-shown');

		await row.getByRole('button', { name: 'Hide it' }).click();
		await expect(input).toHaveText('Call the API with $PASTED_GITHUB_TOKEN and report back', {
			timeout: 20_000,
		});
		expect(await names()).toEqual(['PASTED_GITHUB_TOKEN']);

		const submit = page.getByTestId('chat-composer-submit');
		await expect(submit).toBeEnabled();
		await submit.click();
		await expect(row).toBeHidden({ timeout: 20_000 });
		const sessionId = currentSessionId(page);
		if (!sessionId) throw new Error('the chat has no session id');
		const sent = async (): Promise<string> =>
			(await listEvents(page, sessionId))
				.filter(({ event }) => event.type === 'user.message')
				.map(({ event }) => String(event['text'] ?? ''))
				.join('\n');
		await expect
			.poll(sent, { timeout: 20_000 })
			.toContain('Call the API with $PASTED_GITHUB_TOKEN and report back');
		expect(JSON.stringify(await listEvents(page, sessionId))).not.toContain(PASTED_TOKEN);
		await expect
			.poll(() => secretsSeenByTheBridge(app), { timeout: 20_000 })
			.toContain(PASTED_TOKEN);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

const PAGE_KEY = 'sk_live_e2e_kept_7c1d9a2b4e';
const PAGE_HOOK = 'whsec_e2e_kept_3f8a1c5d';
const KEYS_PAGE = `<!doctype html><title>API keys</title>
<style>body{margin:0;padding:16px;font:16px sans-serif}</style>
<p>Your new key: <code id="key">${PAGE_KEY}</code></p>
<label>Webhook signing secret <input id="hook" value="${PAGE_HOOK}"></label>
<p id="empty" style="min-height:24px"></p>`;

test('a key a web page shows goes from the page into the keychain, and only its name reaches the agent, the chat and the bridge', async () => {
	test.setTimeout(240_000);
	const server = createServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'text/html' });
		response.end(KEYS_PAGE);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	if (address === null || typeof address === 'string') throw new Error('the keys page has no port');
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const seeded = await seedWorkstream(page, source, 'e2e-keep-secret-ws', 'Keep workstream');
		await openWorkstream(page, seeded.workstreamId);
		await expect(page.getByTestId('chat-composer-input')).toBeVisible({ timeout: 20_000 });

		await sendPrompt(page, `Open the keys BROWSER_OPEN:http://localhost:${address.port}/keys`);
		await expect(
			page
				.getByRole('region', { name: 'Inspector' })
				.getByRole('tab', { name: 'API keys', selected: true }),
		).toBeVisible({ timeout: 20_000 });
		await expectAssistantReply(page);

		const kept = await agentBrowserAnswer(page, {
			action: 'keep-secret',
			selector: '#key',
			name: 'STRIPE_KEY',
		});
		expect(kept).toMatch(
			/^Saved \$STRIPE_KEY for \S+, read from `#key`\. Use \$STRIPE_KEY in commands; the value stays in the keychain\.$/u,
		);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'keep-secret-from-page');

		const hook = await agentBrowserAnswer(page, {
			action: 'keep-secret',
			selector: '#hook',
			name: 'WEBHOOK_SECRET',
		});
		expect(hook).toContain('Saved $WEBHOOK_SECRET for');
		const again = await agentBrowserAnswer(page, {
			action: 'keep-secret',
			selector: '#key',
			name: 'STRIPE_KEY_AGAIN',
		});
		expect(again).toContain('Already saved as $STRIPE_KEY for');
		const empty = await agentBrowserAnswer(page, {
			action: 'keep-secret',
			selector: '#empty',
			name: 'NOTHING',
		});
		expect(empty).toBe(
			'`#empty` shows no text and holds no value. Reveal the value on the page first, or point at the element that shows it.',
		);

		const names = (await invoke<SavedSecret[]>(page, 'secrets.list', undefined))
			.map(({ name }) => name)
			.sort();
		expect(names).toEqual(['STRIPE_KEY', 'WEBHOOK_SECRET']);
		const outsideTheBrowserCache = (path: string): boolean => !path.startsWith('Partitions/');
		expect(filesHolding(app.userDataDir, PAGE_KEY).filter(outsideTheBrowserCache)).toEqual([]);
		await expect
			.poll(() => secretsSeenByTheBridge(app), { timeout: 20_000 })
			.toContain(`"STRIPE_KEY":"${PAGE_KEY}"`);
		expect(secretsSeenByTheBridge(app)).toContain(`"WEBHOOK_SECRET":"${PAGE_HOOK}"`);
		const sessionId = currentSessionId(page);
		if (!sessionId) throw new Error('the chat has no session id');
		const transcript = JSON.stringify(await listEvents(page, sessionId));
		expect(transcript).not.toContain(PAGE_KEY);
		expect(transcript).not.toContain(PAGE_HOOK);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
