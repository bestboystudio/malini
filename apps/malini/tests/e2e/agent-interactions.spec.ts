import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	launchMalini,
	listEvents,
	openActivityGroups,
	openSettingsFromMenu,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	startFreshChat,
} from './harness';

async function decisionTheAgentGot(page: Page): Promise<unknown> {
	const events = await listEvents(page, currentSessionId(page) ?? '');
	const completed = events.find(
		(entry) => entry.event.type === 'tool.completed' && entry.event.name === 'read_file',
	);
	return completed?.event.type === 'tool.completed' ? completed.event.output : null;
}

test('a permission request waits for the user, hands the agent their decision, and is not asked again once allowed for the workstream', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-agent-interactions-ws',
			'Agent interactions workstream',
		);
		await openWorkstream(page, workstreamId);
		const decision = page.getByRole('group', { name: 'Permission decision' });

		await sendPrompt(page, 'APPROVAL');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		await decision.getByRole('button', { name: 'Allow once' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Allowed once' })).toBeVisible();
		await expectAssistantReply(page);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'allow', scope: 'once' });
		await openWorkstream(page, workstreamId, currentSessionId(page) ?? undefined);
		await expect(page.getByRole('status').filter({ hasText: 'Allowed once' })).toBeVisible();
		await expect(page.getByText('No longer active')).toHaveCount(0);

		await startFreshChat(page);
		await sendPrompt(page, 'APPROVAL');
		await decision.getByRole('button', { name: 'Deny' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Denied' })).toBeVisible();
		await expectAssistantReply(page);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'deny', scope: 'once' });

		await startFreshChat(page);
		await sendPrompt(page, 'APPROVAL');
		await decision.getByRole('button', { name: 'Always allow' }).click();
		await page
			.getByRole('menu', { name: 'Always allow' })
			.getByRole('menuitem', { name: 'Allow for this workstream' })
			.click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Allowed for this workstream' }),
		).toBeVisible();
		await expectAssistantReply(page);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'allow', scope: 'workstream' });

		await startFreshChat(page);
		await sendPrompt(page, 'APPROVAL');
		await expectAssistantReply(page);
		await expect(decision).toHaveCount(0);
		expect(await decisionTheAgentGot(page)).toMatchObject({ decision: 'allow' });

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a command the sandbox keeps asks nothing, waits under the report with Run outside, and the agent reads what it printed outside', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-sandbox-kept-ws',
			'Sandbox kept workstream',
		);
		await openWorkstream(page, workstreamId);

		await sendPrompt(page, 'SANDBOX_KEPT');
		await expectAssistantReply(page);
		await expect(page.getByRole('group', { name: 'Permission decision' })).toHaveCount(0);
		const kept = page.getByRole('region', { name: 'Kept in the sandbox' });
		await expect(kept).toContainText('echo "315 of 315 pass"');
		await openActivityGroups(page);
		await expect(page.getByTestId('tool-blocked')).toHaveText('kept in the sandbox');
		await expect(
			page
				.getByRole('button', { name: 'Expand output for Run the suite outside the sandbox' })
				.getByTestId('tool-ran-in-sandbox'),
		).toHaveText('ran in the sandbox');
		await captureFlow(app, 'sandbox-kept');

		await kept.getByRole('button', { name: /^Run .* outside the sandbox$/u }).click();
		await expect(kept.getByRole('log', { name: 'Output' })).toContainText('315 of 315 pass', {
			timeout: 20_000,
		});
		await expect(kept.getByTestId('shell-run-status')).toHaveText('exit 0');
		await expect(kept.getByRole('button', { name: /outside the sandbox$/u })).toHaveCount(0);
		await captureFlow(app, 'sandbox-kept-ran-outside');

		await sendPrompt(page, 'ECHO_SHELL_RUNS what did it print?');
		await expect(page.getByTestId('chat-message-bubble').last()).toContainText(
			'You ran: exited 0 315 of 315 pass',
			{ timeout: 30_000 },
		);

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a command that asks to leave the sandbox can be allowed for the rest of the chat, listed in Settings until revoked', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-sandbox-exit-ws',
			'Sandbox exit workstream',
		);
		await openWorkstream(page, workstreamId);
		const decision = page.getByRole('group', { name: 'Permission decision' });

		await sendPrompt(page, 'SANDBOX_EXIT');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		await expect(decision.getByRole('button', { name: 'Always allow' })).toHaveCount(0);
		await captureFlow(app, 'sandbox-exit-allow-for-this-chat');
		await decision.getByRole('button', { name: 'Allow for this chat' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Allowed for this chat' }),
		).toBeVisible();
		await expectAssistantReply(page);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'allow', scope: 'session' });
		await openWorkstream(page, workstreamId, currentSessionId(page) ?? undefined);
		await expect(
			page.getByRole('status').filter({ hasText: 'Allowed for this chat' }),
		).toBeVisible();
		await captureFlow(app, 'sandbox-exit-allowed-for-this-chat');

		await openSettingsFromMenu(page);
		await page
			.getByRole('navigation', { name: 'Settings' })
			.getByRole('link', { name: 'Agent access', exact: true })
			.click();
		const grant = page.getByRole('list', { name: 'Always allowed' }).getByRole('listitem');
		await expect(grant).toHaveCount(1);
		await expect(grant).toContainText('Run commands outside the sandbox');
		await expect(grant).toContainText('One chat in Sandbox exit workstream');
		await captureFlow(app, 'sandbox-exit-in-settings');
		await grant.getByRole('button', { name: 'Revoke' }).click();
		await expect(grant).toHaveCount(0);

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('what the sandbox blocked can be allowed for the repository, stays listed in Settings, and is not asked again', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-sandbox-grant-ws',
			'Sandbox grant workstream',
		);
		await openWorkstream(page, workstreamId);
		const decision = page.getByRole('group', { name: 'Permission decision' });

		await sendPrompt(page, 'SANDBOX_GRANT');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		await expect(
			page.getByRole('heading', { name: 'The sandbox blocked one thing this command needs' }),
		).toBeVisible();
		await expect(
			page.getByRole('list', { name: 'Blocked by the sandbox' }).getByRole('listitem'),
		).toContainText('Docker');
		await expect(decision.getByRole('button', { name: 'Allow for this chat' })).toHaveCount(0);
		await expect(decision.getByRole('button', { name: /outside/u })).toHaveCount(0);
		await captureFlow(app, 'sandbox-grant-card');
		await decision.getByRole('button', { name: 'Always allow' }).click();
		const scopes = page.getByRole('menu', { name: 'Always allow' });
		await expect(scopes.getByRole('menuitem')).toHaveText([
			/Allow for this chat/u,
			/Allow for this repository/u,
			/Allow everywhere/u,
		]);
		await captureFlow(app, 'sandbox-grant-scopes');
		await scopes.getByRole('menuitem', { name: 'Allow for this repository' }).click();
		await expect(
			page.getByRole('status').filter({ hasText: 'Allowed for this repository' }),
		).toBeVisible();
		await expectAssistantReply(page);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'allow', scope: 'repository' });

		await startFreshChat(page);
		await sendPrompt(page, 'SANDBOX_GRANT');
		await expectAssistantReply(page);
		await expect(decision).toHaveCount(0);
		expect(await decisionTheAgentGot(page)).toEqual({ decision: 'allow', scope: 'repository' });

		await openSettingsFromMenu(page);
		await page
			.getByRole('navigation', { name: 'Settings' })
			.getByRole('link', { name: 'Agent access', exact: true })
			.click();
		const grant = page.getByRole('list', { name: 'Always allowed' }).getByRole('listitem');
		await expect(grant).toHaveCount(1);
		await expect(grant).toContainText('Sandbox: connect to');
		await expect(grant).toContainText('docker.sock');
		await expect(grant.getByText('source', { exact: true })).toBeVisible();
		await captureFlow(app, 'sandbox-grant-in-settings');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a tool-state folder the sandbox opens by itself needs no card and is listed in Settings until revoked', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-tool-state-ws',
			'Tool state workstream',
		);
		await openWorkstream(page, workstreamId);
		const decision = page.getByRole('group', { name: 'Permission decision' });

		await sendPrompt(page, 'TOOL_STATE');
		await expectAssistantReply(page);
		await expect(decision).toHaveCount(0);

		await openSettingsFromMenu(page);
		await page
			.getByRole('navigation', { name: 'Settings' })
			.getByRole('link', { name: 'Agent access', exact: true })
			.click();
		const grant = page.getByRole('list', { name: 'Always allowed' }).getByRole('listitem');
		await expect(grant).toHaveCount(1);
		await expect(grant).toContainText('Sandbox: write');
		await expect(grant).toContainText(join('Library', 'Logs', 'rtk'));
		await expect(grant.getByText('Everywhere', { exact: true })).toBeVisible();
		await captureFlow(app, 'tool-state-grant-in-settings');
		await grant.getByRole('button', { name: 'Revoke' }).click();
		await expect(grant).toHaveCount(0);

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a call auto mode blocks asks the user, and Always allow hands Claude the rule to keep', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-auto-mode-block-ws',
			'Auto mode block workstream',
		);
		await openWorkstream(page, workstreamId);
		const decision = page.getByRole('group', { name: 'Permission decision' });
		const runSummary = async (): Promise<unknown> => {
			const events = await listEvents(page, currentSessionId(page) ?? '');
			const completed = events.find((entry) => entry.event.type === 'run.completed');
			return completed?.event.type === 'run.completed' ? completed.event.summary : null;
		};

		await sendPrompt(page, 'AUTO_MODE_BLOCK');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Blocked by auto mode: Permission Grant')).toBeVisible();
		await expect(decision.getByRole('button', { name: 'Deny' })).toHaveCount(0);
		await decision.getByRole('button', { name: 'Always allow' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Always allowed' })).toContainText(
			'mcp__ops__set_member_role',
		);
		await expectAssistantReply(page);
		expect(await runSummary()).toBe('blocked:allow:always');
		await expect(page.getByText('blocked · Permission Grant')).toBeVisible();
		await expect(page.getByTestId('tool-card-failed')).toHaveCount(0);

		await startFreshChat(page);
		await sendPrompt(page, 'AUTO_MODE_BLOCK');
		await decision.getByRole('button', { name: 'Keep blocked' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Kept blocked' })).toBeVisible();
		await expectAssistantReply(page);
		expect(await runSummary()).toBe('blocked:deny:once');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a call auto mode could not check asks once in its chat, and every other chat answers it from one row', async () => {
	test.setTimeout(240_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const outage = await seedWorkstream(
			page,
			source,
			'e2e-auto-mode-down-ws',
			'Auto mode outage workstream',
		);
		const elsewhere = await seedWorkstream(
			page,
			source,
			'e2e-auto-mode-elsewhere-ws',
			'Elsewhere workstream',
		);
		const unchecked = "Auto mode couldn't check this call: Anthropic's safety check is down.";
		const decision = page.getByRole('group', { name: 'Permission decision' });
		const runSummary = async (sessionId: string): Promise<unknown> => {
			const events = await listEvents(page, sessionId);
			const completed = events.filter((entry) => entry.event.type === 'run.completed').at(-1);
			return completed?.event.type === 'run.completed' ? completed.event.summary : null;
		};

		await openWorkstream(page, elsewhere.workstreamId);
		await sendPrompt(page, 'Plan the release');
		await expectAssistantReply(page);

		await openWorkstream(page, outage.workstreamId);
		await sendPrompt(page, 'AUTO_MODE_DOWN');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText(unchecked)).toBeVisible();
		await expect(decision.getByRole('button', { name: 'Deny' })).toHaveCount(0);
		await decision.getByRole('button', { name: 'Keep blocked' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Kept blocked' })).toBeVisible();
		await expectAssistantReply(page);
		expect(await runSummary(currentSessionId(page) ?? '')).toBe('unchecked:deny:once');
		await openActivityGroups(page);
		await expect(page.getByTestId('tool-blocked')).toHaveText(['not checked', 'not checked']);
		await expect(page.getByTestId('tool-card-failed')).toHaveCount(0);
		await captureFlow(app, 'unchecked-call-kept-blocked');
		await openWorkstream(page, outage.workstreamId, currentSessionId(page) ?? undefined);
		await expect(page.getByRole('status').filter({ hasText: 'Kept blocked' })).toBeVisible();

		await startFreshChat(page);
		await sendPrompt(page, 'AUTO_MODE_DOWN');
		await expect(decision).toBeVisible({ timeout: 20_000 });
		const waitingChat = currentSessionId(page) ?? '';

		await openWorkstream(page, elsewhere.workstreamId);
		const waiting = page.getByRole('button', { name: 'Answer: 1 call waiting' });
		await expect(waiting).toBeVisible({ timeout: 30_000 });
		await expect(waiting).toContainText("auto mode's safety check is down (Anthropic)");
		await expect(page.getByTestId('chat-composer')).toBeVisible();
		await captureFlow(app, 'unchecked-calls-waiting');
		await waiting.click();
		const asking = page.getByRole('region', { name: 'Auto mode outage workstream needs you' });
		await expect(asking.getByText(unchecked)).toBeVisible();
		await expect(page.getByTestId('chat-composer')).toBeHidden();
		await captureFlow(app, 'unchecked-calls-queue');
		await asking
			.getByRole('group', { name: 'Permission decision' })
			.getByRole('button', { name: 'Allow once' })
			.click();
		await expect(asking).toHaveCount(0, { timeout: 20_000 });
		await expect(waiting).toHaveCount(0);
		await expect(page.getByTestId('chat-composer')).toBeVisible();
		await expect
			.poll(() => runSummary(waitingChat), { timeout: 20_000 })
			.toBe('unchecked:allow:once');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a question from the agent takes the composer slot and is answered from there', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-agent-question-ws',
			'Agent question workstream',
		);
		await openWorkstream(page, workstreamId);

		await sendPrompt(page, 'QUESTION');
		const choices = page.getByRole('radiogroup', { name: 'Which?' });
		await expect(choices).toBeVisible({ timeout: 20_000 });
		await expect(page.getByTestId('chat-composer')).toBeHidden();
		const asked = page.getByTestId('agent-question-row');
		await expect(asked).toContainText('Asked');
		await expect(page.getByText('Ask User Question')).toHaveCount(0);

		await page.keyboard.press('2');
		await expect(choices.getByRole('radio', { name: /^B/u })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await page.getByRole('button', { name: 'Send answer' }).click();

		await expect(asked).toContainText('Answered');
		await expect(asked).toContainText('B');
		await expect(page.getByTestId('agent-question-panel')).toHaveCount(0);
		await expect(page.getByTestId('chat-composer')).toBeVisible();
		await expectAssistantReply(page);

		const events = await listEvents(page, currentSessionId(page) ?? '');
		const completed = events.find((entry) => entry.event.type === 'run.completed');
		expect(completed?.event.type === 'run.completed' ? completed.event.summary : null).toContain(
			'"B"',
		);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('questions Claude asks in parallel share one panel and one send', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-agent-question-pair-ws',
			'Agent question pair workstream',
		);
		await openWorkstream(page, workstreamId);

		await sendPrompt(page, 'QUESTION_PAIR');
		const steps = page.getByRole('navigation', { name: 'Questions' });
		await expect(steps.getByRole('button')).toHaveCount(2, { timeout: 20_000 });
		await expect(page.getByTestId('agent-question-row')).toHaveCount(2);

		await page.keyboard.press('2');
		await expect(page.getByRole('radiogroup', { name: 'Where?' })).toBeVisible();
		await page.keyboard.press('1');
		await page.getByRole('button', { name: 'Send answers' }).click();

		await expect(page.getByTestId('agent-question-row').nth(0)).toContainText('B');
		await expect(page.getByTestId('agent-question-row').nth(1)).toContainText('Here');
		await expect(page.getByTestId('chat-composer')).toBeVisible();
		await expectAssistantReply(page);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
