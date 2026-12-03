import { rmSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	holdCheckouts,
	invoke,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	type WorkstreamRow,
} from './harness';
import { seedWorkstreamOnFakeGithub, toastSaying } from './fake-github';

const OUTCOME = 'Billing page is live';
const SECOND = 'Pricing page is live';
const COPY = 'Pricing copy is written';
const CHECKOUT = 'Checkout takes a card';
const COPY_RENAMED = 'Pricing copy is approved';
const PLAN_REPOSITORY = 'e2e/hutch-malini-plan';

function listed(initiatives: Locator): Promise<(string | null)[]> {
	return initiatives
		.getByRole('checkbox')
		.evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-label')));
}

async function dragRow(
	page: Page,
	initiatives: Locator,
	title: string,
	target: string,
	edge: 'above' | 'below',
	held: (() => Promise<void>) | 'cancel' | null = null,
): Promise<void> {
	await initiatives.getByRole('textbox', { name: `Rename ${title}` }).hover();
	const grip = await initiatives.getByRole('button', { name: `Move ${title}` }).boundingBox();
	const row = await initiatives.getByRole('textbox', { name: `Rename ${target}` }).boundingBox();
	if (!grip || !row) throw new Error(`expected ${title} and ${target} on screen`);
	const x = grip.x + grip.width / 2;
	await page.mouse.move(x, grip.y + grip.height / 2);
	await page.mouse.down();
	await page.mouse.move(x, edge === 'above' ? row.y + 2 : row.y + row.height - 2, { steps: 8 });
	if (held === 'cancel') await page.keyboard.press('Escape');
	else if (held) await held();
	await page.mouse.up();
}

test('an initiative shows only on its repository page, nests its dependencies with Tab, starts a workstream there and moves with the keyboard', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		const beta = await createSourceRepo(app.root, 'beta');
		await seedWorkstream(page, beta, 'e2e-initiatives-beta', 'Beta work');
		await seedWorkstream(page, alpha, 'e2e-initiatives-alpha', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open alpha' });
		await link.click({ timeout: 20_000 });
		await expect(link).toHaveAttribute('aria-current', 'page');
		await expect(page).toHaveTitle('Malini · alpha');
		await expect(sidebar.getByRole('link', { name: 'Initiatives' })).toHaveCount(0);

		const initiatives = page.getByRole('region', { name: 'Initiatives' });
		const field = initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true });
		const outcome = initiatives.getByRole('checkbox', { name: OUTCOME, exact: true });
		const title = initiatives.getByRole('textbox', { name: `Rename ${OUTCOME}` });
		await field.fill(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await expect(field).toHaveValue('');
		await expect(outcome).not.toBeChecked();

		await title.click();
		await page.keyboard.press('Enter');
		const draft = initiatives.getByRole('textbox', { name: 'New outcome' });
		await expect(draft).toBeFocused();
		await page.keyboard.press('Tab');
		const step = initiatives.getByRole('textbox', { name: `New dependency of ${OUTCOME}` });
		await expect(step).toBeFocused();
		await page.keyboard.type(COPY);
		await page.keyboard.press('Enter');
		await expect(initiatives.getByRole('checkbox', { name: COPY })).toBeVisible();
		await expect(step).toBeFocused();
		await page.keyboard.type(CHECKOUT);
		await page.keyboard.press('Enter');
		await expect(initiatives.getByRole('checkbox', { name: CHECKOUT })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(step).toHaveCount(0);
		await expect(initiatives.getByRole('textbox', { name: `Rename ${CHECKOUT}` })).toBeFocused();

		const copy = initiatives.getByRole('checkbox', { name: COPY });
		await copy.click();
		await expect(copy).toBeChecked();
		await expect(outcome).toHaveAttribute('aria-checked', 'mixed');

		await sidebar.getByRole('link', { name: 'Open beta' }).click();
		await expect(page).toHaveTitle('Malini · beta');
		await expect(field).toBeVisible();
		await expect(outcome).toHaveCount(0);
		await link.click();
		await expect(page).toHaveTitle('Malini · alpha');

		await page.reload();
		await expect(copy).toBeChecked({ timeout: 20_000 });
		await expect(initiatives.getByRole('checkbox', { name: CHECKOUT })).not.toBeChecked();
		await expect(page.getByRole('textbox', { name: /^Scratchpad for / })).toBeVisible();

		await initiatives.getByRole('textbox', { name: `Rename ${COPY}` }).click();
		await page.keyboard.press('ControlOrMeta+A');
		await page.keyboard.type(COPY_RENAMED);
		await page.keyboard.press('Enter');
		await expect(initiatives.getByRole('checkbox', { name: COPY_RENAMED })).toBeChecked();
		await page.keyboard.press('Escape');
		await captureFlow(app, 'initiatives-nested');

		const workstreams = sidebar.getByTestId('sidebar-workstream');
		await expect(workstreams).toHaveCount(2);
		const held = holdCheckouts(app);
		await initiatives.getByRole('button', { name: 'Start workstream' }).click();
		await expect(workstreams).toHaveCount(3);
		await expect(
			workstreams.getByRole('status', { name: 'Workstream status: Creating' }),
		).toHaveCount(1);
		rmSync(held);
		await expect(initiatives.getByRole('button', { name: 'Start workstream' })).toHaveCount(0);
		await expect(initiatives.getByRole('checkbox', { name: CHECKOUT })).toBeDisabled();
		await expect
			.poll(async () =>
				(await invoke<WorkstreamRow[]>(page, 'repositories.list-workstreams', undefined))
					.filter(({ id }) => !id.startsWith('e2e-'))
					.map(({ projectId }) => projectId),
			)
			.toEqual(['local__alpha']);
		await captureFlow(app, 'initiatives-started');

		await field.fill(SECOND);
		await page.keyboard.press('Enter');
		const boxes = initiatives.getByRole('checkbox');
		await expect(boxes.last()).toHaveAccessibleName(SECOND);
		await title.focus();
		await page.keyboard.press('Alt+ArrowDown');
		await expect(boxes.last()).toHaveAccessibleName(CHECKOUT);
		await expect(title).toBeFocused();
		await page.reload();
		await expect(boxes.last()).toHaveAccessibleName(CHECKOUT, { timeout: 20_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the plan types like a list: Return adds the next row, the box ticks after a beat, Backspace on an empty row deletes it and the arrows move between rows', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-plan-todo', 'Alpha work');
		await page.reload();
		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		await sidebar.getByRole('link', { name: 'Open alpha' }).click({ timeout: 20_000 });

		const initiatives = page.getByRole('region', { name: 'Initiatives' });
		const field = initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true });
		await field.fill(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await page.keyboard.type(SECOND);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		const first = initiatives.getByRole('checkbox', { name: OUTCOME, exact: true });
		const second = initiatives.getByRole('checkbox', { name: SECOND, exact: true });
		await expect(first).not.toBeChecked();
		await expect(second).not.toBeChecked();

		await first.click();
		await expect(first).toBeChecked();
		await expect(second).not.toBeChecked();
		await expect(initiatives.getByRole('button', { name: `Move ${OUTCOME}` })).toHaveCount(0);
		await page.reload();
		await expect(first).toBeChecked({ timeout: 20_000 });
		await first.click();
		await expect(first).not.toBeChecked();

		const firstTitle = initiatives.getByRole('textbox', { name: `Rename ${OUTCOME}` });
		const secondTitle = initiatives.getByRole('textbox', { name: `Rename ${SECOND}` });
		await firstTitle.focus();
		await page.keyboard.press('ArrowDown');
		await expect(secondTitle).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await expect(firstTitle).toBeFocused();

		await page.keyboard.press('Enter');
		await expect(initiatives.getByRole('textbox', { name: 'New outcome' })).toBeFocused();
		await page.keyboard.press('Tab');
		const step = initiatives.getByRole('textbox', { name: `New dependency of ${OUTCOME}` });
		await expect(step).toBeFocused();
		await page.keyboard.type(COPY);
		await page.keyboard.press('Enter');
		const copy = initiatives.getByRole('checkbox', { name: COPY });
		await expect(copy).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(step).toHaveCount(0);
		await expect(initiatives.getByRole('textbox', { name: `Rename ${COPY}` })).toBeFocused();

		await copy.click();
		await expect(copy).toBeChecked();
		await expect(first).toBeChecked();

		await secondTitle.click();
		await page.keyboard.press('ControlOrMeta+A');
		await page.keyboard.press('Backspace');
		await page.keyboard.press('Backspace');
		await expect(second).toHaveCount(0);
		await expect(initiatives.getByRole('textbox', { name: `Rename ${COPY}` })).toBeFocused();
		await captureFlow(app, 'initiatives-todo');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the grip drags an outcome with its dependency past another, a dependency into another outcome, and Escape puts a row back', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-plan-drag', 'Alpha work');
		await page.reload();
		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		await sidebar.getByRole('link', { name: 'Open alpha' }).click({ timeout: 20_000 });

		const initiatives = page.getByRole('region', { name: 'Initiatives' });
		const field = initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true });
		await field.fill(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await page.keyboard.type(SECOND);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await initiatives.getByRole('textbox', { name: `Rename ${OUTCOME}` }).click();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await expect(
			initiatives.getByRole('textbox', { name: `New dependency of ${OUTCOME}` }),
		).toBeFocused();
		await page.keyboard.type(COPY);
		await page.keyboard.press('Enter');
		await page.keyboard.press('Escape');
		await expect.poll(() => listed(initiatives)).toEqual([OUTCOME, COPY, SECOND]);

		await dragRow(page, initiatives, SECOND, OUTCOME, 'above');
		await expect.poll(() => listed(initiatives)).toEqual([SECOND, OUTCOME, COPY]);

		await dragRow(page, initiatives, COPY, OUTCOME, 'above');
		await expect.poll(() => listed(initiatives)).toEqual([SECOND, COPY, OUTCOME]);

		await dragRow(page, initiatives, OUTCOME, SECOND, 'above', 'cancel');
		await page.waitForTimeout(500);
		expect(await listed(initiatives)).toEqual([SECOND, COPY, OUTCOME]);

		await dragRow(page, initiatives, SECOND, OUTCOME, 'below', () =>
			captureFlow(app, 'initiatives-dragging'),
		);
		await expect.poll(() => listed(initiatives)).toEqual([OUTCOME, SECOND, COPY]);
		await captureFlow(app, 'initiatives-dragged');

		await page.reload();
		await expect
			.poll(() => listed(initiatives), { timeout: 20_000 })
			.toEqual([OUTCOME, SECOND, COPY]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a shared plan lands as one file in its private plan repository and says what a teammate changed there', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-plan-sync', null);
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open e2e/hutch', exact: true });
		await expect(link).toBeVisible({ timeout: 20_000 });
		await link.click();
		const main = page.getByRole('main');
		const initiatives = main.getByRole('region', { name: 'Initiatives' });
		await initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true }).fill(OUTCOME);
		await page.keyboard.press('Enter');
		await initiatives.getByRole('textbox', { name: `Rename ${OUTCOME}` }).click();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await expect(
			initiatives.getByRole('textbox', { name: `New dependency of ${OUTCOME}` }),
		).toBeFocused();
		await page.keyboard.type(CHECKOUT);
		await page.keyboard.press('Enter');
		await page.keyboard.press('Escape');
		const checkout = initiatives.getByRole('checkbox', { name: CHECKOUT });
		await expect(checkout).not.toBeChecked();

		const bar = page.getByTestId('repository-bar');
		const sync = bar.getByRole('switch', { name: 'Share internally' });
		await expect(sync).not.toBeChecked();
		await sync.click();
		await expect(sync).toBeChecked();
		await expect
			.poll(() => github.plan().outcomes, { timeout: 20_000 })
			.toEqual([
				expect.objectContaining({
					title: OUTCOME,
					dependencies: [expect.objectContaining({ title: CHECKOUT, done: false })],
				}),
			]);
		await bar.getByText('Share internally').hover();
		await expect(page.getByRole('tooltip').getByText(/^Shared /u)).toBeVisible();

		github.editPlan(
			(plan) => ({
				outcomes: plan.outcomes.map((outcome) => ({
					...outcome,
					dependencies: [outcome['dependencies']].flat().map((step) => ({
						...Object(step),
						done: true,
					})),
				})),
			}),
			'robin',
		);
		await page.reload();
		await expect(toastSaying(page, `robin closed ${CHECKOUT}`)).toBeVisible({
			timeout: 20_000,
		});
		await expect(checkout).toBeChecked();
		await expect(sync).toBeChecked();
		await captureFlow(app, 'initiatives-synced');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a plan in a public repository syncs only to a private plan repository its collaborators get', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-plan-public', null);
		github.makePublic();
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open e2e/hutch', exact: true });
		await expect(link).toBeVisible({ timeout: 20_000 });
		await link.click();
		const main = page.getByRole('main');
		const initiatives = main.getByRole('region', { name: 'Initiatives' });
		const field = initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true });
		await field.fill(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		const bar = page.getByTestId('repository-bar');
		const tooltip = page.getByRole('tooltip');
		await bar.getByText('Share internally').hover();
		await expect(
			tooltip.getByText(`Private repo ${PLAN_REPOSITORY}, as one plain file`, { exact: true }),
		).toBeVisible();
		await expect(
			tooltip.getByText('Only collaborators of e2e/hutch see it', { exact: true }),
		).toBeVisible();

		const sync = bar.getByRole('switch', { name: 'Share internally' });
		await sync.click();
		await expect(sync).toBeChecked();
		await expect
			.poll(() => github.plan().outcomes.map(({ title }) => title), { timeout: 20_000 })
			.toEqual([OUTCOME]);
		expect(github.repository(PLAN_REPOSITORY)).toEqual({
			private: true,
			invited: { robin: 'push' },
		});
		await main.hover();
		await bar.getByText('Share internally').hover();
		await expect(
			tooltip.getByText(`Private repo ${PLAN_REPOSITORY}`, { exact: true }),
		).toBeVisible();
		await captureFlow(app, 'initiatives-public-plan-repository');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the Plan widget shows the same checklist as the page, its switch syncs it, and its title opens the plan', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-plan-days', null);
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open e2e/hutch', exact: true });
		await expect(link).toBeVisible({ timeout: 20_000 });
		await link.click();
		const initiatives = page.getByRole('main').getByRole('region', { name: 'Initiatives' });
		const field = initiatives.getByRole('textbox', { name: 'Name an outcome', exact: true });
		await field.fill(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await page.keyboard.type(COPY);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();

		await openWorkstream(page, 'e2e-plan-days');
		const plan = page
			.getByRole('region', { name: 'Widgets' })
			.getByRole('article', { name: /^Plan, /u });
		await expect(plan.getByRole('checkbox', { name: OUTCOME, exact: true })).toBeVisible({
			timeout: 20_000,
		});
		await expect(plan.getByRole('checkbox', { name: COPY, exact: true })).toBeVisible();

		const sync = plan.getByRole('switch', { name: 'Share internally' });
		await expect(sync).not.toBeChecked();
		await sync.click();
		await expect(sync).toBeChecked();
		await expect
			.poll(() => github.plan().outcomes.map(({ title }) => title), { timeout: 20_000 })
			.toEqual([OUTCOME, COPY]);
		await captureFlow(app, 'plan-widget-list');

		await plan.getByRole('link', { name: 'Plan', exact: true }).click();
		await expect(page.getByRole('main').getByRole('region', { name: 'Initiatives' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('in the Plan widget, Return names the next outcome, the box ticks it, and Tab nests dependencies until Escape', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = await seedWorkstreamOnFakeGithub(app, 'e2e-plan-todo-widget', null);
		await openWorkstream(page, 'e2e-plan-todo-widget');
		const plan = page
			.getByRole('region', { name: 'Widgets' })
			.getByRole('article', { name: /^Plan, /u });
		const field = plan.getByRole('textbox', { name: 'Name an outcome', exact: true });
		await field.click({ timeout: 20_000 });
		await page.keyboard.type(OUTCOME);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		await page.keyboard.type(SECOND);
		await page.keyboard.press('Enter');
		await expect(field).toBeFocused();
		const first = plan.getByRole('checkbox', { name: OUTCOME, exact: true });
		await expect(first).not.toBeChecked();
		await expect(plan.getByRole('checkbox', { name: SECOND, exact: true })).not.toBeChecked();

		await first.click();
		await expect(first).toBeChecked();
		await first.click();
		await expect(first).not.toBeChecked();

		await plan.getByRole('textbox', { name: `Rename ${OUTCOME}` }).click();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		const step = plan.getByRole('textbox', { name: `New dependency of ${OUTCOME}` });
		await expect(step).toBeFocused();
		await page.keyboard.type(COPY);
		await page.keyboard.press('Enter');
		await expect(step).toBeFocused();
		await page.keyboard.type(CHECKOUT);
		await page.keyboard.press('Enter');
		await expect(plan.getByRole('checkbox', { name: CHECKOUT })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(step).toHaveCount(0);
		const checkoutTitle = plan.getByRole('textbox', { name: `Rename ${CHECKOUT}` });
		await expect(checkoutTitle).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await expect(plan.getByRole('textbox', { name: `Rename ${COPY}` })).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Alt+ArrowUp');
		await expect.poll(() => listed(plan)).toEqual([OUTCOME, CHECKOUT, COPY, SECOND]);
		await expect(checkoutTitle).toBeFocused();
		await page.keyboard.press('Meta+ArrowRight');
		await page.keyboard.press('Alt+ArrowLeft');
		await expect
			.poll(() =>
				checkoutTitle.evaluate((field) => {
					const view = field.ownerDocument.defaultView;
					return view && field instanceof view.HTMLInputElement ? field.selectionStart : null;
				}),
			)
			.toBe(CHECKOUT.lastIndexOf(' ') + 1);
		await captureFlow(app, 'plan-widget-todo');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a teammate asks to share the plan, and Share in the toast makes its private plan repository and pins the Plan', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-plan-ask', null);
		await openWorkstream(page, 'e2e-plan-ask');
		const board = page.getByRole('region', { name: 'Widgets' });
		const plan = board.getByRole('article', { name: /^Plan, /u });
		await expect(plan).toBeVisible({ timeout: 20_000 });
		await board.getByRole('button', { name: 'Options for Plan' }).click();
		await page.getByRole('menu').getByRole('menuitem', { name: 'Remove' }).click();
		await expect(plan).toHaveCount(0);

		github.askToShare('robin');
		await page.reload();
		const toast = toastSaying(
			page,
			'robin wants to share a plan. Only collaborators of e2e/hutch see it',
		);
		await expect(toast).toBeVisible({ timeout: 20_000 });
		await captureFlow(app, 'plan-share-ask-toast');
		await toast.getByRole('button', { name: 'Share' }).click();

		await expect(plan).toBeVisible({ timeout: 20_000 });
		await expect(plan.getByRole('switch', { name: 'Share internally' })).toBeChecked();
		await expect
			.poll(() => github.repository(PLAN_REPOSITORY), { timeout: 20_000 })
			.toEqual({
				private: true,
				invited: { robin: 'push' },
			});
		await expect.poll(() => github.shareAsks()).toEqual([]);
		await expect(toast).toHaveCount(0);
		await captureFlow(app, 'plan-share-ask');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
