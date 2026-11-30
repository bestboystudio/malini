import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { AutomationRunRecord } from '../../src/contract/automations';
import {
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	invoke,
	launchMalini,
	listEvents,
	openAutomations,
	openWorkstream,
	REAL_GIT,
	removeExecutable,
	reportsHeardBy,
	seedWorkstream,
	sendPrompt,
	writeExecutable,
	type LaunchedApp,
} from './harness';

const STARTER = 'Logdash migration';
const CHILD = 'Api analytics';
const CHILD_PROMPT = `TITLE="${CHILD}" TURN_OUTCOME="The analytics endpoint answers" TURN_NEEDS="Pick the Logdash project"`;
const AUTOMATION = 'Run the tests';
const TELL = new RegExp(`^Tell “.+” that ${AUTOMATION} failed$`, 'u');
const TOLD = new RegExp(
	`^Show why Malini decided: Tell “.+” that ${AUTOMATION} failed, Done$`,
	'u',
);
const WOKEN = /^Malini woke you: work you started moved on/u;
const WOKEN_ABOUT_AUTOMATION = new RegExp(
	`^${AUTOMATION}, the automation you ran in “.+”, failed\\.`,
	'u',
);
const RESENT = 'Rename the settings button';

type Decision = Readonly<{ id: string; status: string; decidedBy: string; channel: string }>;

type ToolCall = Readonly<{ tool: string; input: Record<string, unknown> }>;

function sidebar(page: Page) {
	return page.getByRole('navigation', { name: 'Connected repositories' });
}

function transcript(page: Page) {
	return page.getByTestId('transcript-pane');
}

function agentCalls(app: LaunchedApp, call: ToolCall) {
	writeFileSync(join(app.home, 'malini-tool.json'), JSON.stringify(call));
}

function holdCheckpointsUntilTheBridgeStops(app: LaunchedApp): void {
	const waitForBridges = join(app.root, 'wait-for-bridges.cjs');
	writeFileSync(
		waitForBridges,
		`const { readdirSync } = require('node:fs');
const deadline = Date.now() + 15_000;
const alive = (pid) => {
	try {
		process.kill(Number(pid), 0);
		return true;
	} catch {
		return false;
	}
};
const wait = () => {
	if (Date.now() < deadline && readdirSync(process.argv[2]).some(alive)) setTimeout(wait, 50);
};
wait();
`,
	);
	writeExecutable(
		join(app.bin, 'git'),
		`#!/bin/sh
if [ -f "$HOME/hold-checkpoints" ]; then
  case "$*" in *refs/malini/checkpoints/*)
    '${process.execPath}' '${waitForBridges}' '${join(app.home, 'fake-bridges')}' ;;
  esac
fi
exec '${REAL_GIT}' "$@"
`,
	);
}

function reconcilerPicks(app: LaunchedApp, choice: string): void {
	writeFileSync(join(app.home, 'malini-choice.txt'), choice);
}

function askedChoices(app: LaunchedApp): Array<Readonly<{ prompt: string; pick: number }>> {
	const log = join(app.home, 'malini-choices.jsonl');
	if (!existsSync(log)) return [];
	return readFileSync(log, 'utf8')
		.trim()
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line));
}

async function toolCalls(app: LaunchedApp, calls: readonly ToolCall[]): Promise<void> {
	const { page } = app;
	const reply = `${calls.map(({ tool }) => tool).join(' and ')} done`;
	writeFileSync(join(app.home, 'tool-calls.json'), JSON.stringify({ calls, reply }));
	await expect(page.getByTestId('chat-composer-submit')).not.toHaveAccessibleName(
		'Stop current run',
		{ timeout: 30_000 },
	);
	await sendPrompt(page, 'TOOL_CALLS');
	await expect(transcript(page).getByText(reply, { exact: true })).toBeVisible({
		timeout: 30_000,
	});
	await expect(page.getByRole('group', { name: 'Permission decision' })).toHaveCount(0);
}

async function starterStartsChild(app: LaunchedApp): Promise<string> {
	const { page } = app;
	const api = await createSourceRepo(app.root, 'acme/api');
	const { workstreamId } = await seedWorkstream(
		page,
		`file://${api}`,
		'e2e-reconcile-starter',
		STARTER,
	);
	await openWorkstream(page, workstreamId);
	await toolCalls(app, [
		{
			tool: 'workstreams_create',
			input: { repository: 'acme/api', prompt: CHILD_PROMPT, wake: true },
		},
	]);
	return workstreamId;
}

async function chatRunsFailingAutomation(app: LaunchedApp): Promise<string> {
	const { page } = app;
	const api = await createSourceRepo(app.root, 'acme/api');
	const { workstreamId } = await seedWorkstream(
		page,
		`file://${api}`,
		'e2e-reconcile-api',
		'Api work',
	);
	await invoke(page, 'automations.save-definition', {
		name: AUTOMATION,
		instructions: 'ROUTINE_RUN_FAIL',
		model: 'opus',
		effort: 'high',
		runsIn: 'workstream',
	});
	await openWorkstream(page, workstreamId);
	agentCalls(app, { tool: 'automations_run', input: { automation: AUTOMATION } });
	await sendPrompt(page, 'MALINI_TOOL');
	return workstreamId;
}

function childRow(page: Page) {
	return sidebar(page).getByTestId('sidebar-workstream').filter({ hasText: CHILD });
}

async function decisions(page: Page): Promise<Decision[]> {
	return invoke<Decision[]>(page, 'automations.list-decisions', undefined);
}

function wokenBy(page: Page, from: string) {
	return transcript(page)
		.getByTestId('chat-prompt-from')
		.filter({ hasText: `Prompt from ${from}` });
}

test('a chat that asks to wake hears the turn a workstream it started ends, and the Explorer says Deliveries woke it', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const starterId = await starterStartsChild(app);

		await expect
			.poll(
				async () =>
					(await reportsHeardBy(page, starterId)).map((report) => [
						report['outcome'],
						report['needs'],
					]),
				{ timeout: 60_000 },
			)
			.toEqual([['The analytics endpoint answers', 'Pick the Logdash project']]);
		await expect(wokenBy(page, CHILD)).toHaveCount(1);
		expect(askedChoices(app)).toEqual([]);
		expect(await decisions(page)).toEqual([]);
		await captureFlow(app, 'deliveries-report-to-starter');

		await openAutomations(page, '#/automations/explorer');
		const explorer = page.getByTestId('automations-explorer');
		const map = explorer.getByRole('region', { name: 'System map' });
		await map.getByRole('button', { name: 'Deliveries: 1 started' }).click();
		const delivered = explorer
			.getByRole('list', { name: 'Deliveries' })
			.getByRole('listitem')
			.filter({ hasText: 'Deliveries woke it' });
		await expect(delivered).toHaveCount(1);
		await delivered.getByRole('button').first().click();
		const chain = explorer.getByRole('list', { name: 'One chain' });
		await expect(
			chain.getByRole('button', {
				name: /^Turn finished: The analytics endpoint answers, Api analytics, /u,
			}),
		).toBeVisible();
		await expect(chain.getByRole('button', { name: WOKEN })).toBeVisible();
		await captureFlow(app, 'deliveries-explorer');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Malini asks before it acts on a failed automation when the model says so, on that automation in its workstream, and does what you pick', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		reconcilerPicks(app, 'Ask you');
		const workstreamId = await chatRunsFailingAutomation(app);

		await expect
			.poll(async () => (await decisions(page)).map((decision) => decision.status), {
				timeout: 60_000,
			})
			.toEqual(['asking']);
		await expect(page.getByRole('group', { name: 'Permission decision' })).toHaveCount(0);
		const [asked] = askedChoices(app);
		expect(asked?.prompt).toContain(`Event: the automation ${AUTOMATION} in “Api work” failed.`);
		expect(asked?.prompt).toMatch(
			new RegExp(
				`Candidates:\\n1\\. Do nothing\\n2\\. Tell “.+” that ${AUTOMATION} failed\\n3\\. Run ${AUTOMATION} again\\n4\\. Ask you`,
				'u',
			),
		);
		expect(asked?.pick).toBe(4);
		await expect(page.getByTestId('global-topbar-automations')).toHaveAccessibleName(
			'Automations, 1 needs you',
			{ timeout: 20_000 },
		);
		await openWorkstream(page, workstreamId);
		await page
			.getByRole('list', { name: 'Automations', exact: true })
			.getByRole('button', { name: `${AUTOMATION}, Failed`, exact: true })
			.click({ timeout: 20_000 });
		const ask = page
			.getByRole('dialog', { name: `${AUTOMATION}, Failed` })
			.getByRole('group', { name: new RegExp(`^${AUTOMATION} in Api work: Failed`, 'u') });
		await expect(ask).toBeVisible();
		const choices = ask.getByRole('button');
		await expect(choices).toHaveCount(3);
		await expect(choices.nth(0)).toHaveAccessibleName(`Run ${AUTOMATION} again`);
		await expect(choices.nth(0)).toHaveText('Run again');
		await expect(choices.nth(1)).toHaveAccessibleName(TELL);
		await expect(choices.nth(1)).toHaveText('Tell its chat');
		await expect(choices.nth(2)).toHaveAccessibleName(`Dismiss: ${AUTOMATION}`);
		await captureFlow(app, 'reconciler-asks-you');
		await ask.getByRole('button', { name: TELL }).click();

		await expect(ask).toHaveCount(0);
		await expect
			.poll(async () => (await decisions(page))[0], { timeout: 30_000 })
			.toMatchObject({ status: 'done', decidedBy: 'you' });
		await openAutomations(page, '#/automations/activity');
		await page.getByRole('button', { name: TOLD }).click();
		await expect(
			page
				.getByRole('list', { name: 'What Malini could do' })
				.getByRole('listitem')
				.filter({ hasText: 'Picked by you' }),
		).toContainText(`that ${AUTOMATION} failed`);
		await openWorkstream(page, workstreamId);
		await expect(transcript(page).getByText(WOKEN_ABOUT_AUTOMATION)).toBeVisible({
			timeout: 30_000,
		});
		await expect(wokenBy(page, 'Malini')).toHaveCount(1);
		await expect(transcript(page).getByText(/Malini woke you/u)).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a question on an automation goes away with its workstream', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		reconcilerPicks(app, 'Ask you');
		const workstreamId = await chatRunsFailingAutomation(app);
		const ask = page.getByTestId('global-topbar-automations');
		await expect(ask).toHaveAccessibleName('Automations, 1 needs you', { timeout: 60_000 });

		await invoke(page, 'repositories.archive-workstream', { workstreamId });
		await expect
			.poll(async () => (await decisions(page)).map(({ status }) => status), { timeout: 30_000 })
			.toEqual(['dismissed']);
		await expect(ask).toHaveAccessibleName('Automations');
		await expect(page.getByRole('list', { name: 'Automations', exact: true })).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a chat answers what its workstream needs with workstreams_send, into that chat, without asking', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const starterId = await starterStartsChild(app);
		await expect
			.poll(async () => (await reportsHeardBy(page, starterId)).length, { timeout: 60_000 })
			.toBe(1);

		await toolCalls(app, [
			{
				tool: 'workstreams_send',
				input: { workstream: CHILD, prompt: 'Report to the acme Logdash project.' },
			},
		]);

		await childRow(page).click();
		await expect(
			transcript(page).getByText('Report to the acme Logdash project.', { exact: true }),
		).toBeVisible({ timeout: 30_000 });
		await expect(wokenBy(page, STARTER)).toHaveCount(2);
		await captureFlow(app, 'reconciler-starter-replies');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('when the model gives no answer on a failed automation, Malini decides by its rules, and Activity and the Explorer say why', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		reconcilerPicks(app, 'FAIL');
		const workstreamId = await chatRunsFailingAutomation(app);

		await expect
			.poll(async () => (await decisions(page))[0], { timeout: 60_000 })
			.toMatchObject({ status: 'done', decidedBy: 'rules' });
		expect(askedChoices(app).map(({ pick }) => pick)).toEqual([null]);
		await openWorkstream(page, workstreamId);
		await expect(transcript(page).getByText(WOKEN_ABOUT_AUTOMATION)).toBeVisible({
			timeout: 30_000,
		});
		await expect(wokenBy(page, 'Malini')).toHaveCount(1);
		await expect(transcript(page).getByText(/Malini woke you/u)).toHaveCount(0);

		await openAutomations(page, '#/automations/activity');
		const row = page.getByRole('button', { name: TOLD });
		await expect(row).toBeVisible({ timeout: 20_000 });
		await row.click();
		await expect(
			page
				.getByRole('list', { name: 'What Malini could do' })
				.getByRole('listitem')
				.filter({ hasText: "Picked by Malini's rules" }),
		).toContainText(`that ${AUTOMATION} failed`);
		await captureFlow(app, 'reconciler-default-wake');

		await openAutomations(page, '#/automations/explorer');
		const explorer = page.getByTestId('automations-explorer');
		const map = explorer.getByRole('region', { name: 'System map' });
		await map.getByRole('button', { name: 'Choose a reaction: 1 decision' }).click();
		await explorer
			.getByRole('list', { name: 'Choose a reaction' })
			.getByRole('button', {
				name: new RegExp(`^Tell “.+” that ${AUTOMATION} failed, Api work, `, 'u'),
			})
			.click();
		const chain = explorer.getByRole('list', { name: 'One chain' });
		await expect(
			chain.getByRole('listitem').filter({
				has: page.getByRole('button', { name: new RegExp(`^${AUTOMATION}, Api work, `, 'u') }),
			}),
		).toContainText('A chat ran it');
		await expect(
			chain.getByRole('listitem').filter({ hasText: 'Choose a reaction woke it' }),
		).toHaveCount(1);
		await captureFlow(app, 'reconciler-explorer');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a turn a restart cut short goes on once the Resume rule hears Malini started, and the Explorer says why', async () => {
	test.setTimeout(240_000);
	const first = await launchMalini();
	try {
		const { page } = first;
		const source = await createSourceRepo(first.root, 'acme/resume');
		await seedWorkstream(page, `file://${source}`, 'e2e-resume-ws', 'Resume work');
		await openWorkstream(page, 'e2e-resume-ws');
		await sendPrompt(page, 'HANG until Malini restarts');
		await expect(page.getByTestId('chat-composer-submit')).toHaveAccessibleName(
			'Stop current run',
			{ timeout: 20_000 },
		);
		await expect
			.poll(
				async () =>
					(await listEvents(page, currentSessionId(page) ?? '')).some(
						({ event }) => event.type === 'run.started',
					),
				{ timeout: 20_000 },
			)
			.toBe(true);
		await first.quit();
	} catch (error) {
		await first.close();
		throw error;
	}

	const app = await launchMalini({ profile: first.root });
	try {
		const { page } = app;
		await openWorkstream(page, 'e2e-resume-ws');
		await expect(
			transcript(page).getByText(
				/^Malini restarted\. (Back for more|Now with upgrades|Feeling brand new)$/u,
			),
		).toBeVisible({ timeout: 30_000 });
		await expect(
			transcript(page).getByText(/^Malini restarted while you were working/u),
		).toHaveCount(0);
		await expectAssistantReply(page);

		await openAutomations(page, '#/automations/explorer');
		const explorer = page.getByTestId('automations-explorer');
		const map = explorer.getByRole('region', { name: 'System map' });
		await expect(map.getByRole('button', { name: 'Malini started: 2 events' })).toBeVisible();
		await map.getByRole('button', { name: 'Resume: 1 started' }).click();
		const resumed = explorer
			.getByRole('list', { name: 'Resume' })
			.getByRole('listitem')
			.filter({ hasText: 'Malini resumed it' });
		await expect(resumed).toHaveCount(1);
		await resumed.getByRole('button').first().click();
		await expect(
			explorer
				.getByRole('list', { name: 'One chain' })
				.getByRole('button', { name: /^HANG until Malini restarts, Resume work, /u }),
		).toBeVisible();
		await captureFlow(app, 'malini-started-resume');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('an automation a restart cut short goes on with its chat as the same run, and nothing asks to run it again', async () => {
	test.setTimeout(240_000);
	const workstreamId = 'e2e-resume-automation-ws';
	const runOf = async (page: Page, id: string): Promise<AutomationRunRecord | undefined> =>
		(await invoke<AutomationRunRecord[]>(page, 'automations.list-runs', undefined)).find(
			(run) => run.id === id,
		);
	const first = await launchMalini();
	let runId = '';
	try {
		const { page } = first;
		const source = await createSourceRepo(first.root, 'acme/resume-automation');
		await seedWorkstream(page, `file://${source}`, workstreamId, 'Resume automation');
		const automation = await invoke<{ id: string }>(page, 'automations.save-definition', {
			name: 'Long check',
			instructions: 'HANG until Malini restarts',
			model: 'opus',
			effort: 'low',
			runsIn: 'workstream',
		});
		runId = (
			await invoke<{ id: string }>(page, 'automations.run', {
				definitionId: automation.id,
				workstreamId,
			})
		).id;
		await expect
			.poll(
				async () => {
					const sessionId = (await runOf(page, runId))?.sessionId;
					return sessionId
						? (await listEvents(page, sessionId)).some(({ event }) => event.type === 'run.started')
						: false;
				},
				{ timeout: 20_000 },
			)
			.toBe(true);
		await first.quit();
	} catch (error) {
		await first.close();
		throw error;
	}

	const app = await launchMalini({ profile: first.root });
	try {
		const { page } = app;
		await expect
			.poll(async () => (await runOf(page, runId))?.status, { timeout: 30_000 })
			.toBe('succeeded');
		expect(await runOf(page, runId)).toMatchObject({ interrupted: false });
		expect((await decisions(page)).filter(({ status }) => status === 'asking')).toEqual([]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Malini updating starts Check compatibility through the Compatibility rule, and the Explorer says why', async () => {
	test.setTimeout(240_000);
	const first = await launchMalini();
	try {
		const { page } = first;
		const source = await createSourceRepo(first.root, 'acme/compat');
		await seedWorkstream(page, `file://${source}`, 'e2e-compat-ws', 'Compat work');
		await invoke(page, 'app.set-setting', { key: 'app.last-seen-version', value: '0.0.1' });
		await invoke(page, 'app.set-setting', {
			key: 'app.last-seen-contract',
			value: JSON.stringify({
				'automations:run-changed': 'type AutomationRunChangedEvent = unknown;',
			}),
		});
		await first.quit();
	} catch (error) {
		await first.close();
		throw error;
	}

	const app = await launchMalini({ profile: first.root });
	try {
		const { page } = app;
		const checks = async (): Promise<AutomationRunRecord[]> =>
			(await invoke<AutomationRunRecord[]>(page, 'automations.list-runs', undefined)).filter(
				(run) => run.title === 'Check compatibility',
			);
		await expect.poll(async () => (await checks()).length, { timeout: 30_000 }).toBe(1);
		await openAutomations(page, '#/automations/explorer');
		const explorer = page.getByTestId('automations-explorer');
		const map = explorer.getByRole('region', { name: 'System map' });
		await expect(map.getByRole('button', { name: 'Malini started: 2 events' })).toBeVisible();
		await page.mouse.move(0, 0);
		await captureFlow(app, 'explorer-malini-updated');

		expect((await checks())[0]).toMatchObject({
			origin: 'compatibility',
			workstreamId: 'e2e-compat-ws',
		});
		await expect(map.getByRole('button', { name: 'Malini updated: 1 event' })).toBeVisible();
		await map.getByRole('button', { name: 'Compatibility: 1 started' }).click();
		await expect(
			explorer
				.getByRole('list', { name: 'Compatibility' })
				.getByRole('listitem')
				.filter({ hasText: 'Check compatibility' })
				.filter({ hasText: 'Compatibility heard Malini updated' }),
		).toHaveCount(1);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

for (const cut of ['before Claude Code got it', 'before Claude replied'] as const) {
	test(`a prompt a quit cut ${cut} is sent again once the Resume rule hears Malini started`, async () => {
		test.setTimeout(240_000);
		const first = await launchMalini();
		const hold = join(
			first.home,
			cut === 'before Claude Code got it' ? 'hold-checkpoints' : 'hold-agent-runs',
		);
		try {
			const { page } = first;
			holdCheckpointsUntilTheBridgeStops(first);
			const source = await createSourceRepo(first.root, 'acme/resend');
			await seedWorkstream(page, `file://${source}`, 'e2e-resend-ws', 'Resend work');
			await openWorkstream(page, 'e2e-resend-ws');
			writeFileSync(hold, '');
			await sendPrompt(page, RESENT);
			await expect(page.getByTestId('chat-composer-submit')).toHaveAccessibleName(
				'Stop current run',
				{ timeout: 20_000 },
			);
			if (cut === 'before Claude replied') {
				await expect
					.poll(
						async () =>
							(await listEvents(page, currentSessionId(page) ?? '')).some(
								({ event }) => event.type === 'run.started',
							),
						{ timeout: 20_000 },
					)
					.toBe(true);
			}
			await first.quit();
		} catch (error) {
			await first.close();
			throw error;
		}
		rmSync(hold);
		removeExecutable(join(first.bin, 'git'));

		const app = await launchMalini({ profile: first.root });
		try {
			const { page } = app;
			await openWorkstream(page, 'e2e-resend-ws');
			await expectAssistantReply(page);
			await expect(
				page.getByTestId('chat-message-bubble-user').filter({ hasText: RESENT }),
			).toHaveCount(2);
			await expect(transcript(page).getByText('Run paused')).toBeVisible();
			await expect(page.getByTestId('chat-run-error')).toHaveCount(0);
			await expect(
				transcript(page).getByText(/^Malini restarted while you were working/u),
			).toHaveCount(0);
			await captureFlow(
				app,
				cut === 'before Claude Code got it'
					? 'resume-resends-undelivered'
					: 'resume-resends-unanswered',
			);

			await openAutomations(page, '#/automations/explorer');
			const explorer = page.getByTestId('automations-explorer');
			await explorer
				.getByRole('region', { name: 'System map' })
				.getByRole('button', { name: 'Resume: 1 started' })
				.click();
			await expect(
				explorer
					.getByRole('list', { name: 'Resume' })
					.getByRole('listitem')
					.filter({ hasText: 'Malini resumed it' })
					.filter({ hasText: RESENT }),
			).toHaveCount(1);
			expectCleanConsole(app);
		} finally {
			await app.close();
		}
	});
}
