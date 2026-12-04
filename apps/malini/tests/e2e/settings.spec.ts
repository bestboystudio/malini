import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Page } from '@playwright/test';
import {
	COMPACT_OUTPUT_SETTING,
	CONTEXT_WINDOW_SETTING,
	STE_REPLIES_SETTING,
	VARIANT_COUNT_SETTING,
	BROWSER_AUTOPILOT_SETTING,
} from '../../src/contract/agent';
import {
	AUTOMATIONS_MAX_CONCURRENT_SETTING,
	type AgentActionRecord,
} from '../../src/contract/automations';
import { MERGE_QUEUE_FIX_ATTEMPTS_SETTING } from '../../src/contract/pull-requests';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	invoke,
	launchMalini,
	openAutomations,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	openSettingsFromMenu,
} from './harness';
import { brainOnGithub, FAKE_BRAIN } from './fake-brain';

function settingsSection(page: Page, name: string) {
	return page
		.getByRole('navigation', { name: 'Settings' })
		.getByRole('link', { name, exact: true });
}

function automationsSection(page: Page, name: string) {
	return page
		.getByRole('navigation', { name: 'Automations' })
		.getByRole('link', { name, exact: true });
}

async function openSettings(page: Page, hash: string): Promise<void> {
	await page.evaluate((next) => {
		location.hash = next;
	}, hash);
	await page.reload();
}

async function builtinMode(page: Page, builtin: string): Promise<string | null> {
	const definitions = await invoke<{ builtin: string | null; trigger: { mode: string } | null }[]>(
		page,
		'automations.list-definitions',
		undefined,
	);
	return definitions.find((definition) => definition.builtin === builtin)?.trigger?.mode ?? null;
}

async function storedSettings(page: Page): Promise<Record<string, string>> {
	return invoke<Record<string, string>>(page, 'app.list-settings', undefined);
}

test('Settings open over the current page, take focus, and close on Escape', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		await seedWorkstream(page, source, 'e2e-settings-open-ws', 'Settings open');
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible({
			timeout: 20_000,
		});

		await openSettingsFromMenu(page);
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();
		await expect(settingsSection(page, 'Accounts')).toHaveAttribute('aria-current', 'page');
		await expect
			.poll(() => dialog.evaluate((element) => element.matches(':focus-within')))
			.toBe(true);
		await expect(page.getByRole('heading', { name: 'Repositories' })).toBeAttached();
		expect(await page.evaluate(() => location.hash)).toBe('#/');

		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings keep four sections and open Tools, Automations, Brain and Profile on their own pages', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-settings-own-pages',
			'Own pages',
		);
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible({
			timeout: 20_000,
		});
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		const owners = [
			['Tools', page.getByTestId('tools-page').getByRole('heading', { level: 1, name: 'Skills' })],
			['Automations', page.getByTestId('automations-settings')],
			['Brain', page.getByTestId('brain-settings')],
			['Profile', page.getByTestId('profile-page')],
		] as const;

		await openSettingsFromMenu(page);
		await expect(dialog.getByRole('navigation', { name: 'Settings' }).getByRole('link')).toHaveText(
			['Accounts', 'Agents', 'Look & sound', 'This Mac', ...owners.map(([label]) => label)],
		);
		for (const [label, owner] of owners) {
			if (!(await dialog.isVisible())) await openSettingsFromMenu(page);
			await settingsSection(page, label).click();
			await expect(dialog).toHaveCount(0);
			await expect(owner).toBeVisible({ timeout: 20_000 });
		}
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings opened while the app still loads its first page stay open', async () => {
	const app = await launchMalini();
	try {
		const { page } = app;
		await page.evaluate(() => {
			location.hash = '#/settings/this-mac';
		});
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
		await expect(page.getByRole('group', { name: 'Streamer mode' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings opened while a workstream still loads open over that workstream', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const { workstreamId } = await seedWorkstream(
			page,
			await createSourceRepo(app.root),
			'e2e-settings-while-loading',
			'Settings while loading',
		);
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible({
			timeout: 20_000,
		});
		await page.getByTestId('sidebar-open-profile').click();
		await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible();

		await page.locator('body').evaluate((body, href) => {
			const doc = body.ownerDocument;
			const workstream = doc.querySelector(`a[href="${href}"]`);
			const settings = [...doc.querySelectorAll('[role="menuitem"]')].find(
				(item) => item.textContent?.trim() === 'Settings',
			);
			if (!workstream || !settings) throw new Error('the link or the Settings item is missing');
			workstream.click();
			settings.click();
		}, `/workstreams/${workstreamId}`);

		await expect(page.getByTestId('transcript-pane')).toBeVisible({ timeout: 20_000 });
		const dialog = page.getByRole('dialog', { name: 'Settings' });
		await expect(dialog).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(page.getByTestId('transcript-pane')).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → This Mac shows the numbers usage data sends about yesterday, and hides them once sharing is off', async () => {
	test.setTimeout(120_000);
	const first = await launchMalini();
	try {
		const source = await createSourceRepo(first.root);
		await seedWorkstream(first.page, source, 'e2e-usage-merged', 'Merged yesterday');
		await seedWorkstream(first.page, source, 'e2e-usage-dropped', 'Dropped yesterday');
		for (const workstreamId of ['e2e-usage-merged', 'e2e-usage-dropped'])
			await invoke(first.page, 'repositories.archive-workstream', { workstreamId });
		await first.quit();
	} catch (error) {
		await first.close();
		throw error;
	}
	const yesterday = (hour: number, minute = 0): string => {
		const at = new Date();
		at.setDate(at.getDate() - 1);
		at.setHours(hour, minute, 0, 0);
		return at.toISOString();
	};
	const db = new DatabaseSync(join(first.userDataDir, 'malini.sqlite'));
	db.prepare(
		'UPDATE workstreams SET created_at = ?, archived_at = ?, merged_pull_request_number = ? WHERE id = ?',
	).run(yesterday(9), yesterday(10), 7, 'e2e-usage-merged');
	db.prepare('UPDATE workstreams SET created_at = ?, archived_at = ? WHERE id = ?').run(
		yesterday(11),
		yesterday(12),
		'e2e-usage-dropped',
	);
	db.prepare(
		"INSERT INTO agent_sessions (id, workstream_id, status, started_at, origin) VALUES ('e2e-usage-chat', 'e2e-usage-merged', 'idle', ?, 'user')",
	).run(yesterday(9, 5));
	db.prepare(
		"INSERT INTO agent_runs (id, session_id, prompt, started_at, completed_at) VALUES ('e2e-usage-run', 'e2e-usage-chat', 'Fix the gap', ?, ?)",
	).run(yesterday(9, 5), yesterday(9, 20));
	db.close();

	const app = await launchMalini({ profile: first.root });
	try {
		const { page } = app;
		await openSettings(page, '#/settings/this-mac');
		const share = page.getByRole('switch', { name: 'Share usage stats' });
		await expect(share).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 });
		const numbers = page.getByRole('button', { name: "Yesterday's numbers" });
		await numbers.click();
		await expect(numbers).toHaveAttribute('aria-expanded', 'true');
		await expect(page.getByRole('term')).toHaveText([
			'Workstreams started',
			'Prompts',
			'Merged',
			'Archived without merging',
			'Prompts per merge',
			'Minutes to merge',
			'Using Malini for',
		]);
		await expect(page.getByRole('definition')).toHaveText(['2', '1', '1', '1', '1', '60', 'a day']);
		await captureFlow(app, 'settings-this-mac-usage-numbers');

		await share.click();
		await expect(share).toHaveAttribute('aria-checked', 'false');
		await expect(numbers).toHaveCount(0);
		await expect(page.getByRole('term')).toHaveCount(0);
		await expect.poll(async () => (await storedSettings(page))['usage-data']).toBe('off');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → This Mac shows usage data off while the login shell sets DO_NOT_TRACK', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini({ shellProfile: 'DO_NOT_TRACK=1\nexport DO_NOT_TRACK\n' });
	try {
		const { page } = app;
		await openSettings(page, '#/settings/this-mac');
		await expect(page.getByText('is set in your shell, so Malini sends nothing.')).toBeVisible({
			timeout: 20_000,
		});
		const share = page.getByRole('switch', { name: 'Share usage stats' });
		await expect(share).toHaveAttribute('aria-checked', 'false');
		await expect(share).toBeDisabled();
		await expect(page.getByRole('button', { name: "Yesterday's numbers" })).toHaveCount(0);
		expect(await storedSettings(page)).not.toHaveProperty('usage-data');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Automations → Settings shows the defaults, clamps a value out of range, keeps a cleared one, and saves', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await invoke(page, 'app.set-setting', { key: MERGE_QUEUE_FIX_ATTEMPTS_SETTING, value: '7' });
		await openAutomations(page, '#/automations/settings');

		const running = page.getByRole('spinbutton', { name: 'Automations running at once' });
		const attempts = page.getByRole('spinbutton', { name: 'Fix attempts before asking you' });
		await expect(automationsSection(page, 'Settings')).toHaveAttribute('aria-current', 'page');
		await expect(running).toHaveValue('3');
		await expect(attempts).toHaveValue('7');
		await expect(page.getByRole('switch', { name: 'Reconcile events' })).toHaveCount(0);
		await expect(page.getByRole('combobox', { name: 'Update from main' })).toHaveCount(0);
		await captureFlow(app, 'automations-settings');

		await running.fill('5');
		await running.press('Enter');
		await expect(running).toHaveValue('5');
		await expect
			.poll(async () => (await storedSettings(page))[AUTOMATIONS_MAX_CONCURRENT_SETTING])
			.toBe('5');

		await running.fill('50');
		await running.press('Enter');
		await attempts.fill('0');
		await attempts.press('Enter');
		await expect(running).toHaveValue('10');
		await expect(attempts).toHaveValue('1');
		await expect
			.poll(async () => {
				const stored = await storedSettings(page);
				return [
					stored[AUTOMATIONS_MAX_CONCURRENT_SETTING],
					stored[MERGE_QUEUE_FIX_ATTEMPTS_SETTING],
				];
			})
			.toEqual(['10', '1']);

		await running.fill('');
		await running.press('Enter');
		await expect(running).toHaveValue('10');

		await openAutomations(page, '#/automations/settings');
		await expect(running).toHaveValue('10', { timeout: 20_000 });
		await expect(attempts).toHaveValue('1');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Automations → Settings reads Recommended or Custom from the live automations, and Recommended puts every default back', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await brainOnGithub(app, 'missing');
		await openAutomations(page, '#/automations/settings');
		const choice = page.getByRole('group', { name: 'Defaults' });
		const recommended = choice.getByRole('button', { name: 'Recommended' });
		const custom = choice.getByRole('button', { name: 'Custom' });
		const review = page.getByRole('switch', { name: 'Address review comments' });
		const brain = page.getByRole('switch', { name: 'Keep a second brain' });
		const updates = page.getByRole('group', { name: 'Update from main' });
		await expect(custom).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
		await expect(brain).toHaveAttribute('aria-checked', 'false');
		await expect(review).toHaveAttribute('aria-checked', 'true');

		await recommended.click();
		await expect(brain).toHaveAttribute('aria-checked', 'true');
		await expect(recommended).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
		await expect(brain).toBeEnabled();
		await captureFlow(app, 'automations-settings-defaults');

		await review.click();
		await expect(review).toHaveAttribute('aria-checked', 'false');
		await expect(custom).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(async () => await builtinMode(page, 'address-review')).toBe('off');
		await updates.getByRole('button', { name: 'Always' }).click();
		await expect(updates.getByRole('button', { name: 'Always' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(
			page.getByText('Merges main into every workstream you worked in this week. Never pushes.'),
		).toBeVisible();

		await recommended.click();
		await expect(review).toHaveAttribute('aria-checked', 'true');
		await expect(updates.getByRole('button', { name: 'Touches my files' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(recommended).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(async () => await builtinMode(page, 'address-review')).toBe('auto');

		await openSettings(page, '#/brain/settings');
		await expect(
			page.getByTestId('brain-nav').getByRole('link', { name: 'Settings', exact: true }),
		).toHaveAttribute('aria-current', 'page', { timeout: 20_000 });
		await expect(page.getByTestId('brain-settings')).toBeVisible();
		await expect(page.getByRole('switch', { name: 'Second brain' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await expect(page.getByRole('switch', { name: 'Sync with GitHub' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await expect(page.getByText(`Pushes to main in ${FAKE_BRAIN}`)).toBeVisible();
		await expect(page.getByRole('link', { name: 'Edit Write the notes' })).toBeVisible();
		await expect(page.getByText('Sunday at 18:00. Reads the log')).toBeVisible();
		await captureFlow(app, 'brain-settings');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents picks the model new chats start with for each mode, and keeps it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await openSettings(page, '#/settings/agents');

		await expect(settingsSection(page, 'Agents')).toHaveAttribute('aria-current', 'page', {
			timeout: 20_000,
		});
		const planning = page.getByRole('combobox', { name: 'Planning model' });
		await expect(page.getByRole('combobox', { name: 'Implementation model' })).toBeVisible();
		await expect(planning).toBeEnabled({ timeout: 20_000 });
		const current = await planning.inputValue();
		const values = await planning
			.getByRole('option')
			.evaluateAll((options) => options.map((option) => option.getAttribute('value') ?? ''));
		const other = values.find((value) => value !== current);
		if (!other) throw new Error('Planning model offers one model only');
		await planning.selectOption(other);
		await expect(planning).toHaveValue(other);

		await openSettings(page, '#/settings/agents');
		await expect(page.getByRole('combobox', { name: 'Planning model' })).toHaveValue(other, {
			timeout: 20_000,
		});
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents turns off Plain English, on by default, for the next prompt of every chat', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-ste-replies-ws',
			'STE replies',
		);
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'WHICH_STYLE');
		await expect(page.getByText('Replies in STE')).toBeVisible({ timeout: 30_000 });

		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		const ste = page.getByRole('switch', { name: 'Plain English' });
		await expect(ste).toBeChecked();
		await captureFlow(app, 'settings-ste-replies');
		await ste.click();
		await expect(ste).not.toBeChecked();
		await expect.poll(async () => (await storedSettings(page))[STE_REPLIES_SETTING]).toBe('off');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await sendPrompt(page, 'WHICH_STYLE');
		await expect(page.getByText('Replies as they come')).toBeVisible({ timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents trims command output until the user turns it off, and the next prompt of every chat gets it as printed', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-compact-output-ws',
			'Compact output',
		);
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'WHICH_OUTPUT');
		await expect(page.getByText('Command output compact')).toBeVisible({ timeout: 30_000 });

		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		const trim = page.getByRole('switch', { name: 'Trim command output' });
		await expect(trim).toBeChecked();
		await trim.click();
		await expect(trim).not.toBeChecked();
		await expect.poll(async () => (await storedSettings(page))[COMPACT_OUTPUT_SETTING]).toBe('off');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await page.reload();
		await expect(page.getByText('Command output compact')).toBeVisible({ timeout: 20_000 });
		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		await expect(page.getByRole('switch', { name: 'Trim command output' })).not.toBeChecked();
		await captureFlow(app, 'settings-compact-output');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await sendPrompt(page, 'WHICH_OUTPUT');
		await expect(page.getByText('Command output as printed')).toBeVisible({ timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents sets how many variants an agent offers, 5 until the user moves it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-variant-count-ws',
			'Variant count',
		);
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'WHICH_VARIANTS');
		await expect(page.getByText('Offers 5 variants')).toBeVisible({ timeout: 30_000 });

		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		const slider = page.getByRole('slider', { name: 'Variants' });
		await expect(slider).toHaveValue('5');
		await expect(slider).toBeEnabled();
		await slider.focus();
		await page.keyboard.press('ArrowRight');
		await expect(slider).toHaveValue('6');
		await expect.poll(async () => (await storedSettings(page))[VARIANT_COUNT_SETTING]).toBe('6');
		await captureFlow(app, 'settings-variant-count');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await sendPrompt(page, 'WHICH_VARIANTS');
		await expect(page.getByText('Offers 6 variants')).toBeVisible({ timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents sets browser autopilot, ask until the user or the agent picks', async () => {
	test.setTimeout(150_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-browser-autopilot-ws',
			'Browser autopilot',
		);
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'WHICH_AUTOPILOT');
		await expect(page.getByText('Browser autopilot: ask')).toBeVisible({ timeout: 30_000 });

		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		const choices = page.getByRole('group', { name: 'Browser autopilot' });
		await expect(choices.getByRole('button', { name: 'Ask' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await choices.getByRole('button', { name: 'Always' }).click();
		await expect(choices.getByRole('button', { name: 'Always' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect
			.poll(async () => (await storedSettings(page))[BROWSER_AUTOPILOT_SETTING])
			.toBe('always');
		await captureFlow(app, 'settings-browser-autopilot');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await sendPrompt(page, 'WHICH_AUTOPILOT');
		await expect(page.getByText('Browser autopilot: always')).toBeVisible({ timeout: 30_000 });

		writeFileSync(
			join(app.home, 'malini-tool.json'),
			JSON.stringify({
				tool: 'settings_set',
				input: { setting: 'browser-autopilot', value: 'never' },
			}),
		);
		await sendPrompt(page, 'MALINI_TOOL');
		await expect
			.poll(
				async () =>
					(await invoke<AgentActionRecord[]>(page, 'automations.list-agent-actions')).find(
						({ tool }) => tool === 'settings_set',
					),
				{ timeout: 20_000 },
			)
			.toMatchObject({ status: 'succeeded', approval: 'not-needed' });
		expect((await storedSettings(page))[BROWSER_AUTOPILOT_SETTING]).toBe('never');

		await sendPrompt(page, 'WHICH_AUTOPILOT');
		await expect(page.getByText('Browser autopilot: never')).toBeVisible({ timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings → Agents sets the window every chat compacts at, 280K until the user moves it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-context-window-ws',
			'Context window',
		);
		await openWorkstream(page, workstreamId);
		await sendPrompt(page, 'WHICH_WINDOW');
		await expect(page.getByText('Compacts at 280000')).toBeVisible({ timeout: 30_000 });

		await openSettingsFromMenu(page);
		await settingsSection(page, 'Agents').click();
		const slider = page.getByRole('slider', { name: 'Context window' });
		await expect(slider).toHaveValue('280000');
		await expect(slider).toHaveAttribute('aria-valuetext', '280K');
		await expect(slider).toBeEnabled();
		await slider.focus();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		await expect(slider).toHaveAttribute('aria-valuetext', '300K');
		await expect
			.poll(async () => (await storedSettings(page))[CONTEXT_WINDOW_SETTING])
			.toBe('300000');
		await captureFlow(app, 'settings-context-window');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();

		await sendPrompt(page, 'WHICH_WINDOW');
		await expect(page.getByText('Compacts at 300000')).toBeVisible({ timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Settings are found from the search at the top, from ⌘K and from a link the agent gives, however sloppy the words', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-settings-find-ws',
			'Settings find',
		);
		await openWorkstream(page, workstreamId);

		await openSettingsFromMenu(page);
		const settings = page.getByRole('dialog', { name: 'Settings' });
		const search = settings.getByRole('combobox', { name: 'Search settings' });
		const found = settings.getByRole('listbox', { name: 'Settings found' }).getByRole('option');
		await search.fill('varaints');
		await expect(found.first()).toContainText('Variants');
		await expect(found.first()).toHaveAttribute('aria-selected', 'true');
		await search.fill('how do i stop the mac sleeping');
		await expect(found.first()).toContainText('Keep working with the lid closed');
		await search.fill('zzzz');
		await expect(page.getByRole('navigation', { name: 'Settings' }).getByRole('status')).toHaveText(
			'Nothing called “zzzz”',
		);
		await search.fill('varaints');
		await search.press('Enter');
		await expect(settingsSection(page, 'Agents')).toHaveAttribute('aria-current', 'page');
		await expect(settings.getByRole('heading', { name: 'Variants' })).toBeInViewport();
		await expect(search).toHaveValue('');
		await search.fill('plain');
		await search.press('Escape');
		await expect(search).toHaveValue('');
		await expect(settings).toBeVisible();
		await captureFlow(app, 'settings-search');
		await page.keyboard.press('Escape');
		await expect(settings).toBeHidden();

		await page.keyboard.press('ControlOrMeta+k');
		const center = page.getByRole('dialog', { name: 'Command center' });
		await center.getByRole('combobox', { name: 'Command, setting or repository' }).fill('lid');
		const options = center.getByRole('group', { name: 'Settings' }).getByRole('option');
		await expect(options.first()).toContainText('Keep working with the lid closed');
		await page.keyboard.press('Enter');
		await expect(center).toHaveCount(0);
		await expect(settingsSection(page, 'This Mac')).toHaveAttribute('aria-current', 'page');
		await expect(
			settings.getByRole('heading', { name: 'Keep working with the lid closed' }),
		).toBeInViewport();
		await page.keyboard.press('Escape');
		await expect(settings).toBeHidden();

		writeFileSync(
			join(app.home, 'malini-tool.json'),
			JSON.stringify({ tool: 'settings_list', input: {} }),
		);
		await sendPrompt(page, 'MALINI_TOOL');
		const listing = async (): Promise<AgentActionRecord | undefined> =>
			(await invoke<AgentActionRecord[]>(page, 'automations.list-agent-actions')).find(
				({ tool, status }) => tool === 'settings_list' && status !== 'running',
			);
		await expect
			.poll(listing, { timeout: 20_000 })
			.toMatchObject({ status: 'succeeded', approval: 'not-needed' });
		const listed: Array<Record<string, unknown>> = JSON.parse((await listing())?.output ?? '[]');
		expect(listed.find(({ id }) => id === 'variant-count')).toMatchObject({
			path: 'Settings → Agents → Variants',
			value: String(5),
			link: '#/settings?setting=variant-count',
		});

		await sendPrompt(page, 'SETTINGS_LINK');
		await page.getByRole('link', { name: 'Settings → Agents → Variants' }).click();
		await expect(settings).toBeVisible();
		await expect(settingsSection(page, 'Agents')).toHaveAttribute('aria-current', 'page');
		await expect(settings.getByRole('heading', { name: 'Variants' })).toBeInViewport();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
