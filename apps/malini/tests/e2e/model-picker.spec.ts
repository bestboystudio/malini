import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	startFreshChat,
	tabTo,
	temporaryRoot,
	writeExecutable,
	waitWhile,
} from './harness';
import { osFor } from '../../src/lib/shared/os/domain/os';

const { machine } = osFor(process.platform);

test('the model picker is one button that opens and closes its list from the keyboard', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-model-picker-ws',
			'Model picker workstream',
		);
		await openWorkstream(page, workstreamId);

		const picker = page.getByRole('button', { name: /^Model: / });
		await expect(picker).toHaveCount(1, { timeout: 20_000 });
		await app.electronApp.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()[0]?.setSize(900, 700),
		);
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		const models = page.getByRole('listbox', { name: 'Models' });

		await tabTo(page, picker);
		await page.keyboard.press('Enter');
		await expect(models).toBeVisible();
		await expect(picker).toHaveAttribute('aria-expanded', 'true');
		await expect(models.getByRole('option', { name: /^Opus/u })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.keyboard.press('Escape');
		await expect(models).toBeHidden();
		await expect(page.getByTestId('chat-composer-input')).toBeFocused();
		await expect(picker).toHaveAttribute('aria-expanded', 'false');

		await tabTo(page, picker);
		await page.keyboard.press('Space');
		await expect(models).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(models).toBeHidden();

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('every chat keeps its own model and effort, and a new chat starts with the ones you picked last', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-chat-setup-ws', 'Chat setup');
		await openWorkstream(page, workstreamId);
		const picker = page.getByRole('button', { name: /^Model: / });
		const effort = page.getByRole('button', { name: 'Reasoning effort' });

		await pickEffort(page, 'Max');
		const opusChat = await chatAbout(page, 'EDIT:a.txt');

		await startFreshChat(page);
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('Max');
		await pickModel(page, 'Sonnet 5.5');
		await pickEffort(page, 'Low');
		const sonnetChat = await chatAbout(page, 'EDIT:b.txt');
		expect(sonnetChat).not.toBe(opusChat);

		await showChat(page, opusChat);
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('Max');
		await pickEffort(page, 'High');

		await showChat(page, sonnetChat);
		await expect(picker).toHaveAccessibleName('Model: Sonnet 5.5');
		await expect(effort).toHaveText('Low');

		await startFreshChat(page);
		const freshChat = currentSessionId(page) ?? '';
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('High');

		await showChat(page, opusChat);
		await expect(effort).toHaveText('High');
		await showChat(page, sonnetChat);
		await expect(effort).toHaveText('Low');
		await showChat(page, freshChat);
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('High');

		await openWorkstream(page, workstreamId, sonnetChat);
		await expect(picker).toHaveAccessibleName('Model: Sonnet 5.5', { timeout: 20_000 });
		await expect(effort).toHaveText('Low');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a preset saves a model with its effort, and picking it sets both until you remove it', async () => {
	test.setTimeout(150_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-model-presets-ws', 'Presets');
		await openWorkstream(page, workstreamId);
		const picker = page.getByRole('button', { name: /^Model: / });
		const effort = page.getByRole('button', { name: 'Reasoning effort' });
		const models = page.getByRole('listbox', { name: 'Models' });
		const presets = page.getByRole('listbox', { name: 'Presets' });
		const opusMax = presets.getByRole('option', { name: 'Opus 5.5 · Max' });
		const sonnetLow = presets.getByRole('option', { name: 'Sonnet 5.5 · Low' });

		await pickEffort(page, 'Max');
		await picker.click();
		await expect(presets.getByRole('option')).toHaveCount(0);
		await presets.getByRole('button', { name: 'Save Opus 5.5 · Max as a preset' }).click();
		await expect(opusMax).toHaveAttribute('aria-selected', 'true');
		await expect(presets.getByRole('button', { name: /as a preset$/u })).toHaveCount(0);
		await page.keyboard.press('Escape');

		await pickModel(page, 'Sonnet 5.5');
		await pickEffort(page, 'Low');
		await picker.click();
		await expect(opusMax).toHaveAttribute('aria-selected', 'false');
		await presets.getByRole('button', { name: 'Save Sonnet 5.5 · Low as a preset' }).click();
		await expect(sonnetLow).toHaveAttribute('aria-selected', 'true');
		await captureFlow(app, 'model-presets-menu');
		await opusMax.click();
		await expect(models).toBeHidden();
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('Max');

		await startFreshChat(page);
		await expect(picker).toHaveAccessibleName('Model: Opus 5.5');
		await expect(effort).toHaveText('Max');

		await openWorkstream(page, workstreamId);
		await picker.click();
		await expect(opusMax).toHaveAttribute('aria-selected', 'true');
		await sonnetLow.hover();
		await presets.getByRole('button', { name: 'Remove Sonnet 5.5 · Low' }).click();
		await expect(sonnetLow).toHaveCount(0);
		await expect(opusMax).toHaveAttribute('aria-selected', 'true');
		await opusMax.focus();
		await page.keyboard.press('ArrowDown');
		await expect(presets.getByRole('button', { name: 'Remove Opus 5.5 · Max' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(presets.getByRole('option')).toHaveCount(0);
		await expect(
			presets.getByRole('button', { name: 'Save Opus 5.5 · Max as a preset' }),
		).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the picker lists a model that a Claude Code update brings while it is open', async () => {
	test.setTimeout(120_000);
	const root = temporaryRoot();
	const bin = join(root, 'bin');
	const release = join(root, 'release');
	const models = join(root, 'released-models.json');
	mkdirSync(bin, { recursive: true });
	writeExecutable(
		join(bin, 'claude'),
		[
			'#!/bin/sh',
			'[ "$1" = update ] || exit 0',
			waitWhile(`[ ! -f '${release}' ]`, 0.05),
			`cp "$0" "$0.next" && echo '# 2.0.0' >> "$0.next" && mv "$0.next" "$0"`,
			'[ ! -f "$0.exe" ] || touch "$0.exe"',
			`cp '${release}' '${models}'`,
		].join('\n'),
	);
	const app = await launchMalini({
		profile: root,
		env: { MALINI_CLAUDE_UPDATES: 'on', FAKE_BRIDGE_CLAUDE_MODELS_FILE: models },
	});
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-claude-update-ws',
			'Claude update',
		);
		await openWorkstream(page, workstreamId);
		const picker = page.getByRole('button', { name: /^Model: / });
		const list = page
			.getByRole('listbox', { name: 'Models' })
			.getByRole('group', { name: 'Models' });
		const released = list.getByRole('option', { name: /^Mythos 1/u });

		await picker.click();
		await expect(list.getByRole('option', { name: /^Opus/u })).toBeVisible();
		await expect(released).toHaveCount(0);

		writeFileSync(
			release,
			JSON.stringify([
				{
					id: 'claude-mythos-1',
					label: 'Mythos 1',
					description: 'Fixture release',
					efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
				},
			]),
		);

		await expect(released).toBeVisible({ timeout: 20_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Malini runs the upgrade Homebrew asks for, and only a failed one shows, until Try again works', async () => {
	test.skip(process.platform === 'win32', 'Homebrew does not run on Windows');
	test.setTimeout(120_000);
	const root = temporaryRoot();
	const bin = join(root, 'bin');
	const brewFails = join(root, 'brew-fails');
	const models = join(root, 'released-models.json');
	mkdirSync(bin, { recursive: true });
	writeFileSync(brewFails, '');
	writeExecutable(
		join(bin, 'claude'),
		[
			'#!/bin/sh',
			'[ "$1" = update ] || exit 0',
			'echo "Claude is managed by Homebrew."',
			'echo "Update available: 2.1.293 → 2.1.311"',
			'echo "To update, run:"',
			'echo "  brew upgrade claude-code"',
		].join('\n'),
	);
	writeExecutable(
		join(bin, 'brew'),
		[
			'#!/bin/sh',
			'[ "$*" = "upgrade claude-code" ] || exit 2',
			`[ -f '${brewFails}' ] && exit 1`,
			`printf '#!/bin/sh\\nexit 0\\n' > '${bin}/claude.next'`,
			`chmod +x '${bin}/claude.next' && mv '${bin}/claude.next' '${bin}/claude'`,
			`echo '[{"id":"claude-mythos-1","label":"Mythos 1","description":"Fixture release","efforts":["low","medium","high","xhigh","max"]}]' > '${models}'`,
		].join('\n'),
	);
	const app = await launchMalini({
		profile: root,
		env: { MALINI_CLAUDE_UPDATES: 'on', FAKE_BRIDGE_CLAUDE_MODELS_FILE: models },
	});
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-claude-update-blocked-ws',
			'Claude update blocked',
		);
		await openWorkstream(page, workstreamId);
		const picker = page.getByRole('button', { name: /^Model: / });
		const failedRow = page.getByRole('button', { name: /^Claude Code 2\.1\.311 is out/u });
		const card = page.getByTestId('claude-code-setup');
		const retry = card.getByRole('button', { name: 'Try updating Claude Code again' });

		await picker.click();
		await expect(failedRow).toBeVisible({ timeout: 20_000 });
		await expect(failedRow).toContainText('Malini could not update it');
		await failedRow.click();

		await expect(card.getByRole('status')).toHaveText(/^Could not update .*to v2\.1\.311$/u);
		rmSync(brewFails);
		await retry.click();
		await expect(card.getByRole('status')).toHaveText(
			new RegExp(`^Installed on this ${machine}`, 'u'),
			{
				timeout: 20_000,
			},
		);
		await expect(retry).toHaveCount(0);

		await page.keyboard.press('Escape');
		await picker.click();
		await expect(
			page.getByRole('listbox', { name: 'Models' }).getByRole('option', { name: /^Mythos 1/u }),
		).toBeVisible({ timeout: 20_000 });
		await expect(failedRow).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

async function chatAbout(page: Page, prompt: string): Promise<string> {
	const before = currentSessionId(page);
	await sendPrompt(page, prompt);
	await expectAssistantReply(page);
	await expect.poll(() => currentSessionId(page), { timeout: 20_000 }).not.toBeNull();
	await expect.poll(() => currentSessionId(page), { timeout: 20_000 }).not.toBe(before);
	return currentSessionId(page) ?? '';
}

async function showChat(page: Page, sessionId: string): Promise<void> {
	await page.locator(`[data-testid="chat-agent-tab"][data-session-id="${sessionId}"]`).click();
	await expect.poll(() => currentSessionId(page), { timeout: 20_000 }).toBe(sessionId);
}

async function pickModel(page: Page, label: string): Promise<void> {
	await page.getByRole('button', { name: /^Model: / }).click();
	await page
		.getByRole('listbox', { name: 'Models' })
		.getByRole('group', { name: 'Models' })
		.getByRole('option', { name: new RegExp(`^${label}`, 'u') })
		.click();
	await expect(page.getByRole('button', { name: /^Model: / })).toHaveAccessibleName(
		`Model: ${label}`,
	);
}

async function pickEffort(page: Page, label: string): Promise<void> {
	const effort = page.getByRole('button', { name: 'Reasoning effort' });
	await effort.click();
	await page
		.getByRole('listbox', { name: 'Reasoning effort levels' })
		.getByRole('option', { name: label, exact: true })
		.click();
	await expect(effort).toHaveText(label);
}
