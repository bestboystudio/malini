import { expect, test, type Locator } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectAssistantReply,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
} from './harness';

function selectedText(field: Locator): Promise<string> {
	return field.evaluate((input) => {
		const view = input.ownerDocument.defaultView;
		return view && input instanceof view.HTMLInputElement
			? input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)
			: '';
	});
}

test('you rename a workstream from its row by double-click or its menu, and Malini never names it again', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini({ env: { FAKE_BRIDGE_TITLE: 'none' } });
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const other = await seedWorkstream(page, source, 'e2e-rename-other', 'Other work');
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-rename-ws', 'New workstream');
		await openWorkstream(page, workstreamId);
		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const row = (id: string) =>
			sidebar.locator(`[data-testid="sidebar-workstream"][data-workstream-id="${id}"]`);
		const field = sidebar.getByRole('textbox', { name: 'Workstream name' });
		const tabs = page.getByTestId('chat-agent-tabs');

		await sendPrompt(
			page,
			'every time i log in the page goes blank TITLE="Login flow" REPLY_TITLE="Blank login page"',
		);
		await expect(tabs.getByRole('tab', { name: 'Blank login page' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(row(workstreamId)).toContainText('Blank login page');

		await row(workstreamId).locator('[data-sidebar-name]').dblclick();
		await expect(field).toBeFocused();
		await expect(field).toHaveValue('Blank login page');
		expect(await selectedText(field)).toBe('Blank login page');
		await captureFlow(app, 'workstream-rename-editing');
		await field.fill('Buffer application');
		await field.press('Enter');
		await expect(field).toHaveCount(0);
		await expect(row(workstreamId)).toContainText('Buffer application');
		await expect(row(workstreamId)).toBeFocused();

		await row(workstreamId).locator('[data-sidebar-name]').dblclick();
		await field.fill('Never mind');
		await field.press('Escape');
		await expect(field).toHaveCount(0);
		await expect(row(workstreamId)).toContainText('Buffer application');

		await row(workstreamId).locator('[data-sidebar-name]').dblclick();
		await field.fill('   ');
		await field.press('Enter');
		await expect(field).toHaveCount(0);
		await expect(row(workstreamId)).toContainText('Buffer application');

		await row(other.workstreamId).click({ button: 'right' });
		await page
			.getByRole('menu', { name: 'Workstream actions' })
			.getByRole('menuitem', { name: 'Rename workstream' })
			.click();
		await expect(field).toBeFocused();
		await expect(field).toHaveValue('Other work');
		await field.fill('Docs pass');
		await page.getByTestId('transcript-pane').click({ position: { x: 8, y: 8 } });
		await expect(field).toHaveCount(0);
		await expect(row(other.workstreamId)).toContainText('Docs pass');

		await row(other.workstreamId).focus();
		await page.keyboard.press('Shift+F10');
		await page
			.getByRole('menu', { name: 'Workstream actions' })
			.getByRole('menuitem', { name: 'Rename workstream' })
			.focus();
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(field).toHaveCount(0);
		await expect(row(other.workstreamId)).toBeFocused();
		await expect(row(other.workstreamId)).toContainText('Docs pass');

		await page.reload();
		await expect(row(workstreamId)).toContainText('Buffer application', { timeout: 20_000 });
		await expect(row(other.workstreamId)).toContainText('Docs pass');

		await page.getByRole('button', { name: 'Start a fresh chat' }).click();
		await sendPrompt(page, 'tidy the readme TITLE="Readme tidy" REPLY_TITLE="Readme cleanup"');
		await expectAssistantReply(page);
		await expect(tabs.getByRole('tab', { name: 'Readme cleanup' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(row(workstreamId)).toContainText('Buffer application');
		await expect(row(workstreamId)).not.toContainText('Readme');

		await captureFlow(app, 'workstream-rename-done');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
