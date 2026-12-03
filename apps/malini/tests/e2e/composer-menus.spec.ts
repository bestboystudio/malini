import { expect, test } from '@playwright/test';
import {
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openSettingsFromMenu,
	openWorkstream,
	seedWorkstream,
} from './harness';

test('composer menus open on screen, move focus with the arrow keys, hand focus back to the prompt, and take an outside click only to close', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-composer-menus-ws',
			'Composer menus workstream',
		);
		await openWorkstream(page, workstreamId);
		const input = page.locator('[data-testid="chat-composer-input"][aria-disabled="false"]');
		await expect(input).toBeVisible({ timeout: 20_000 });

		const options = page.getByRole('button', { name: 'Run options' });
		const optionsMenu = page.getByRole('menu', { name: 'Run options' });
		await options.click();
		await optionsMenu.getByRole('menuitemradio', { name: /^Sandboxed/u }).click();
		await expect(optionsMenu).toBeHidden();
		await expect(page.getByRole('button', { name: 'Agent access: Sandboxed' })).toBeVisible();
		await expect(input).toBeFocused();

		await expect(page.getByRole('button', { name: /^Report: / })).toBeHidden();
		await options.click();
		await optionsMenu.getByRole('menuitemradio', { name: /^Low/u }).click();
		await expect(optionsMenu).toBeHidden();
		await expect(page.getByRole('button', { name: 'Report: Low' })).toBeVisible();
		await expect(input).toBeFocused();

		await options.click();
		await optionsMenu.getByRole('menuitemcheckbox', { name: /^Plan mode/u }).click();
		const plan = page.getByRole('button', { name: 'Plan mode' });
		await expect(plan).toHaveAttribute('aria-pressed', 'true');
		await plan.click();
		await expect(plan).toBeHidden();
		await expect(input).toBeFocused();

		await options.click();
		await expect(optionsMenu).toBeInViewport();
		const focusedItem = optionsMenu.locator('[role^="menuitem"]:focus');
		await page.keyboard.press('ArrowDown');
		await expect(focusedItem).toHaveCount(1);
		const firstFocused = await focusedItem.innerText();
		await page.keyboard.press('ArrowDown');
		await expect(focusedItem).not.toHaveText(firstFocused);
		await page.keyboard.press('Escape');
		await expect(optionsMenu).toBeHidden();
		await expect(input).toBeFocused();

		const model = page.getByRole('button', { name: /^Model: / });
		const models = page.getByRole('listbox', { name: 'Models' });
		await model.click();
		await models.getByRole('option', { name: /^Opus/u }).click();
		await expect(models).toBeHidden();
		await expect(input).toBeFocused();

		await model.click();
		await expect(models).toBeVisible();
		const box = await options.boundingBox();
		if (!box) throw new Error('Run options is not on screen');
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		await expect(models).toBeHidden();
		await expect(optionsMenu).toBeHidden();
		await options.click();
		await expect(optionsMenu).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(input).toBeFocused();

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('an @ typed into an empty prompt opens the context picker, and closing it keeps what was typed', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(
			page,
			source,
			'e2e-context-picker-ws',
			'Context picker workstream',
		);
		await openWorkstream(page, workstreamId);
		const input = page.locator('[data-testid="chat-composer-input"][aria-disabled="false"]');
		await expect(input).toBeVisible({ timeout: 20_000 });
		const picker = page.getByRole('dialog', { name: 'Add workstream context' });

		await input.click();
		await page.keyboard.type('@nosc', { delay: 10 });
		await expect(picker).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(picker).toBeHidden();
		await expect(input).toBeFocused();
		await expect(input).toHaveText('@nosc');

		await page.keyboard.press('ControlOrMeta+a');
		await page.keyboard.press('Backspace');
		await page.keyboard.type('@nosc', { delay: 10 });
		await expect(picker).toBeVisible();
		await page.keyboard.press('Space');
		await expect(picker).toBeHidden();
		await page.keyboard.type('next', { delay: 10 });
		await expect(input).toHaveText('@nosc next');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('an access picked in one chat is what a new workstream starts with, and Settings shows the same pick', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root);
		const first = await seedWorkstream(page, source, 'e2e-access-first-ws', 'First workstream');
		const second = await seedWorkstream(page, source, 'e2e-access-second-ws', 'Second workstream');
		await openWorkstream(page, first.workstreamId);
		const input = page.locator('[data-testid="chat-composer-input"][aria-disabled="false"]');
		await expect(input).toBeVisible({ timeout: 20_000 });
		const chip = page.getByRole('button', { name: 'Agent access: Full access' });
		await expect(chip).toBeHidden();

		await page.getByRole('button', { name: 'Run options' }).click();
		await page
			.getByRole('menu', { name: 'Run options' })
			.getByRole('menuitemradio', { name: /^Full access/u })
			.click();
		await expect(chip).toBeVisible();

		await openWorkstream(page, second.workstreamId);
		await expect(input).toBeVisible({ timeout: 20_000 });
		await expect(chip).toBeVisible();

		await openSettingsFromMenu(page);
		await page
			.getByRole('navigation', { name: 'Settings' })
			.getByRole('link', { name: 'Agent access', exact: true })
			.click();
		await expect(page.getByRole('combobox', { name: 'Default agent access' })).toHaveValue('full');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
