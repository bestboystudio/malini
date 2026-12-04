import { rmSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectAssistantReply,
	expectCleanConsole,
	holdCheckouts,
	invoke,
	launchMalini,
	listProjects,
	openWorkstream,
	seedWorkstream,
	settleAnimations,
} from './harness';
import { seedWorkstreamOnFakeGithub, toastSaying } from './fake-github';

const PLAN_REPOSITORY = 'e2e/hutch-malini-plan';

test('a repository page is its scratchpad: checkbox lists tick and nest, every idea stays and one moves into a new workstream', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-alpha', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const repository = sidebar.getByRole('link', { name: 'Open alpha' });
		await repository.click({ timeout: 20_000 });
		await expect(repository).toHaveAttribute('aria-current', 'page');
		const main = page.getByRole('main', { name: 'alpha scratchpad' });
		const pad = main.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(pad).toBeFocused({ timeout: 20_000 });

		await page.keyboard.type('# Ideas');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Say hello to the fake bridge');
		await page.keyboard.press('Enter');
		await page.keyboard.type('[] Then say goodbye');
		const boxes = pad.getByRole('checkbox');
		await expect(boxes).toHaveCount(1);
		await expect(boxes.first()).not.toBeChecked();
		await page.keyboard.press('Enter');
		await page.keyboard.type('Pick a name');
		await page.keyboard.press('Tab');
		await expect(boxes).toHaveCount(2);
		await expect(pad.getByRole('listitem').first().getByRole('checkbox')).toHaveCount(2);
		await boxes.first().click();
		await expect(boxes.first()).toBeChecked();
		await page.reload();
		await expect(pad.getByRole('heading', { name: 'Ideas' })).toBeVisible({ timeout: 20_000 });
		await expect(boxes).toHaveCount(2);
		await expect(boxes.first()).toBeChecked();
		await expect(boxes.last()).not.toBeChecked();
		await expect(pad.getByRole('listitem').first()).toContainText('Then say goodbye');

		await repository.hover();
		const card = page.getByTestId('sidebar-repository-card');
		const cardPad = card.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(cardPad).toContainText('Say hello to the fake bridge');
		await cardPad.getByText('Say hello to the fake bridge').click();
		await settleAnimations(page);
		await page.keyboard.press('Meta+ArrowRight');
		await settleAnimations(page);
		await page.keyboard.press('Enter');
		const menu = page.getByRole('listbox', { name: 'Insert a block' });
		await page.keyboard.type('/');
		await expect(menu).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(card).toHaveCount(1);
		await page.keyboard.press('Backspace');
		await page.keyboard.type('/');
		await menu.getByRole('option', { name: 'Heading 2' }).click();
		await page.keyboard.type('Wave as well');
		await page.mouse.move(0, 0);
		await expect(cardPad.getByRole('heading', { name: 'Wave as well' })).toBeVisible();
		await expect(pad.getByRole('heading', { name: 'Wave as well' })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(card).toHaveCount(0);
		await expect(repository).toBeFocused();

		const workstreams = sidebar.getByTestId('sidebar-workstream');
		await pad.getByText('Say hello to the fake bridge').hover({ position: { x: 2, y: 8 } });
		const startButton = page.getByRole('button', { name: 'Move into a new workstream' });
		const target = await startButton.boundingBox();
		if (!target) throw new Error('the start button has no box');
		await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, {
			steps: 24,
		});
		await expect(startButton).toBeVisible();
		await startButton.click();
		await expect(pad.getByText('Say hello to the fake bridge')).toHaveCount(0);
		await expect(workstreams).toHaveCount(2);
		await expect(page).toHaveURL(/#\/repositories\//u);

		await pad.getByText('Then say goodbye', { exact: true }).click();
		await page.keyboard.press('Meta+Enter');
		await expect(boxes).toHaveCount(0);
		await expect(workstreams).toHaveCount(3);
		await page.keyboard.press('Meta+z');
		await expect(boxes).toHaveCount(2);
		await expect(workstreams).toHaveCount(3);
		await captureFlow(app, 'scratchpad-moved');

		await workstreams.filter({ hasNotText: 'Alpha work' }).first().click();
		await expect(page.getByTestId('transcript-pane')).toBeVisible({ timeout: 20_000 });
		await expectAssistantReply(page);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the hover card opens at the line last used on the page, and the page at the line last used in the card', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-spot', 'Alpha work');
		await invoke(page, 'scratchpad.save', {
			repositoryFullName: 'alpha',
			content: JSON.stringify({
				type: 'doc',
				content: Array.from({ length: 80 }, (_, index) => ({
					type: 'paragraph',
					content: [{ type: 'text', text: `Line ${index + 1}` }],
				})),
			}),
		});
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const repository = sidebar.getByRole('link', { name: 'Open alpha' });
		await repository.click({ timeout: 20_000 });
		const main = page.getByRole('main', { name: 'alpha scratchpad' });
		const pad = main.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await pad.getByText('Line 70', { exact: true }).click({ timeout: 20_000 });

		await repository.hover();
		const card = page.getByTestId('sidebar-repository-card');
		const cardPad = card.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(cardPad.getByText('Line 70', { exact: true })).toBeInViewport();
		await expect(cardPad.getByText('Line 1', { exact: true })).not.toBeInViewport();
		await cardPad.getByText('Line 2', { exact: true }).click();
		await page.keyboard.press('Escape');
		await expect(card).toHaveCount(0);

		await sidebar.getByTestId('sidebar-workstream').first().click();
		await expect(page.getByTestId('transcript-pane')).toBeVisible({ timeout: 20_000 });
		await repository.click();
		await expect(pad.getByText('Line 2', { exact: true })).toBeInViewport({ timeout: 20_000 });
		await expect(pad.getByText('Line 70', { exact: true })).not.toBeInViewport();
		await expect
			.poll(async () => {
				const settings = await invoke<Record<string, string>>(page, 'app.list-settings');
				return settings['scratchpad.spots'] ?? '';
			})
			.toContain('["alpha",');
		expectCleanConsole(app);
	} finally {
		await app.quit();
	}

	const relaunched = await launchMalini({ profile: app.root });
	try {
		const sidebar = relaunched.page.getByRole('navigation', { name: 'Connected repositories' });
		await sidebar.getByRole('link', { name: 'Open alpha' }).click({ timeout: 20_000 });
		const pad = relaunched.page
			.getByRole('main', { name: 'alpha scratchpad' })
			.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(pad.getByText('Line 2', { exact: true })).toBeInViewport({ timeout: 20_000 });
		await expect(pad.getByText('Line 70', { exact: true })).not.toBeInViewport();
		expectCleanConsole(relaunched);
	} finally {
		await relaunched.close();
	}
});

test('a slash at the start of a line opens a menu that inserts a heading, a checklist or a code block', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-slash', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		await sidebar.getByRole('link', { name: 'Open alpha' }).click({ timeout: 20_000 });
		const pad = page.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(pad).toBeFocused({ timeout: 20_000 });
		const menu = page.getByRole('listbox', { name: 'Insert a block' });
		const options = menu.getByRole('option');

		await page.keyboard.type('/');
		await expect(options).toHaveCount(9);
		await expect(options.first()).toHaveAttribute('aria-selected', 'true');
		await expect(pad).toHaveAttribute('aria-activedescendant', /heading-1$/u);
		await page.keyboard.press('ArrowDown');
		await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('ArrowUp');
		await expect(options.last()).toHaveAttribute('aria-selected', 'true');
		await captureFlow(app, 'scratchpad-slash-menu');
		await page.keyboard.press('Escape');
		await expect(menu).toHaveCount(0);
		await expect(pad).toHaveText('/');
		await expect(pad).toBeFocused();
		await page.keyboard.press('Backspace');

		await page.keyboard.type('/head');
		await expect(options).toHaveCount(3);
		await page.keyboard.type('ing 2');
		await expect(options).toHaveCount(1);
		await page.keyboard.press('Enter');
		await expect(menu).toHaveCount(0);
		await page.keyboard.type('Launch');
		await expect(pad.getByRole('heading', { level: 2, name: 'Launch' })).toBeVisible();
		await expect(pad).toHaveText('Launch');

		await page.keyboard.press('Enter');
		await page.keyboard.type('/todo');
		await options.filter({ hasText: 'Checklist' }).click();
		await page.keyboard.type('Ship it');
		const boxes = pad.getByRole('checkbox');
		await expect(boxes).toHaveCount(1);
		await expect(pad.getByRole('listitem')).toContainText('Ship it');
		await expect(pad).toBeFocused();

		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await page.keyboard.type('/divider');
		await page.keyboard.press('Enter');
		await expect(pad.getByRole('separator')).toHaveCount(1);
		await page.keyboard.type('/quote');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Keep it short');
		await expect(pad.getByRole('blockquote')).toHaveText('Keep it short');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await page.keyboard.type('/number');
		await page.keyboard.press('Enter');
		await page.keyboard.type('First');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await page.keyboard.type('/bullet');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Second');
		await expect(pad.getByRole('list')).toHaveCount(3);
		await expect(pad.getByRole('listitem').filter({ hasText: 'First' })).toHaveCount(1);
		await expect(pad.getByRole('listitem').filter({ hasText: 'Second' })).toHaveCount(1);
		await expect(pad.getByRole('blockquote').getByRole('listitem')).toHaveCount(0);

		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await page.keyboard.type('/code');
		await page.keyboard.press('Tab');
		await page.keyboard.type('pnpm dist');
		await expect(pad.getByRole('code')).toHaveText('pnpm dist');
		await expect(boxes).toHaveCount(1);
		await page.keyboard.type(' /');
		await expect(menu).toHaveCount(0);

		await page.reload();
		await expect(pad.getByRole('heading', { level: 2, name: 'Launch' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(pad.getByRole('code')).toHaveText('pnpm dist /');
		await expect(pad.getByRole('separator')).toHaveCount(1);
		await expect(pad.getByRole('blockquote')).toHaveText('Keep it short');
		await expect(pad.getByRole('list')).toHaveCount(3);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('removing the repository whose page is open goes back to the repository list', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-remove', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const repository = sidebar.getByRole('link', { name: 'Open alpha' });
		await repository.click({ timeout: 20_000 });
		await expect(page).toHaveTitle('Malini · alpha');

		const menu = page.getByRole('menu', { name: 'Repository actions' });
		await repository.click({ button: 'right' });
		await menu.getByRole('menuitem', { name: 'Remove alpha' }).click();
		await menu.getByRole('menuitem', { name: 'Delete 1 workstream and remove alpha' }).click();
		await expect(page).toHaveTitle('Malini · Repositories', { timeout: 30_000 });
		await expect(page.getByTestId('repository-page-missing')).toHaveCount(0);
		await expect.poll(() => listProjects(page), { timeout: 30_000 }).toEqual([]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('an idea written as a heading moves into a new workstream with what sits under it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-heading', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const repository = sidebar.getByRole('link', { name: 'Open alpha' });
		await repository.click({ timeout: 20_000 });
		const pad = page.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(pad).toBeFocused({ timeout: 20_000 });

		await page.keyboard.type('# Say hello to the fake bridge');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Keep it short');

		await pad.getByRole('heading', { name: 'Say hello to the fake bridge' }).click();
		await page.keyboard.press('Meta+Enter');
		await expect(pad.getByRole('heading')).toHaveCount(0);
		await expect(pad.getByText('Keep it short')).toHaveCount(0);
		await expect(sidebar.getByTestId('sidebar-workstream')).toHaveCount(2);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('two ideas moved while the first still sets up each start a workstream', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const alpha = await createSourceRepo(app.root, 'alpha');
		await seedWorkstream(page, alpha, 'e2e-pad-two', 'Alpha work');
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const repository = sidebar.getByRole('link', { name: 'Open alpha' });
		await repository.click({ timeout: 20_000 });
		const pad = page.getByRole('textbox', { name: 'Scratchpad for alpha' });
		await expect(pad).toBeFocused({ timeout: 20_000 });
		await page.keyboard.type('Say hello to the fake bridge');
		await page.keyboard.press('Enter');
		await page.keyboard.type('Say goodbye to the fake bridge');

		const held = holdCheckouts(app);
		const workstreams = sidebar.getByTestId('sidebar-workstream');
		await pad.getByText('Say hello to the fake bridge').click();
		await page.keyboard.press('Meta+Enter');
		await expect(pad.getByText('Say hello to the fake bridge')).toHaveCount(0);
		await expect(workstreams).toHaveCount(2);
		await pad.getByText('Say goodbye to the fake bridge').click();
		await page.keyboard.press('Meta+Enter');
		await expect(pad.getByText('Say goodbye to the fake bridge')).toHaveCount(0);
		await expect(workstreams).toHaveCount(3);
		await expect(
			workstreams.getByRole('status', { name: 'Workstream status: Creating' }),
		).toHaveCount(2);

		rmSync(held);
		const started = await workstreams
			.filter({ hasNotText: 'Alpha work' })
			.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-workstream-id') ?? ''));
		expect(started).toHaveLength(2);
		for (const workstreamId of started) {
			await sidebar
				.locator(`[data-testid="sidebar-workstream"][data-workstream-id="${workstreamId}"]`)
				.click();
			await expect(page.getByTestId('transcript-pane')).toHaveAttribute(
				'data-presented-workstream-id',
				workstreamId,
				{ timeout: 20_000 },
			);
			await expectAssistantReply(page);
		}
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test("a shared scratchpad lands as the README of its private plan repository and a teammate's edit shows up", async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-pad-sync', null);
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open e2e/hutch', exact: true });
		await expect(link).toBeVisible({ timeout: 20_000 });
		await link.click();
		const pad = page.getByRole('textbox', { name: 'Scratchpad for e2e/hutch' });
		await expect(pad).toBeFocused({ timeout: 20_000 });
		await page.keyboard.type('# Launch');
		await page.keyboard.press('Enter');
		await page.keyboard.type('[] Checkout takes a card');
		const box = pad.getByRole('checkbox');
		await expect(box).not.toBeChecked();

		const bar = page.getByTestId('repository-bar');
		const sync = bar.getByRole('switch', { name: 'Share internally' });
		await expect(sync).not.toBeChecked();
		await sync.click();
		await expect(sync).toBeChecked();
		await expect.poll(() => github.notes(), { timeout: 20_000 }).toContain('# Launch');
		expect(github.notes()).toContain('- [ ] Checkout takes a card');
		await bar.getByText('Share internally').hover();
		await expect(page.getByRole('tooltip').getByText(/^Shared /u)).toBeVisible();

		github.editNotes('# Launch\n\n- [x] Checkout takes a card\n', 'robin');
		await page.reload();
		await expect(toastSaying(page, 'robin edited the scratchpad of e2e/hutch')).toBeVisible({
			timeout: 20_000,
		});
		await expect(box).toBeChecked();
		await expect(sync).toBeChecked();
		await captureFlow(app, 'scratchpad-synced');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a scratchpad of a public repository syncs only to a private plan repository its collaborators get', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-pad-public', null);
		github.makePublic();
		await page.reload();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const link = sidebar.getByRole('link', { name: 'Open e2e/hutch', exact: true });
		await expect(link).toBeVisible({ timeout: 20_000 });
		await link.click();
		const pad = page.getByRole('textbox', { name: 'Scratchpad for e2e/hutch' });
		await expect(pad).toBeFocused({ timeout: 20_000 });
		await page.keyboard.type('# Launch');
		const bar = page.getByTestId('repository-bar');
		const tooltip = page.getByRole('tooltip');
		await bar.getByText('Share internally').hover();
		await expect(
			tooltip.getByText(`Private repo ${PLAN_REPOSITORY}, as its README`, { exact: true }),
		).toBeVisible();
		await expect(
			tooltip.getByText('Only collaborators of e2e/hutch see it', { exact: true }),
		).toBeVisible();

		const sync = bar.getByRole('switch', { name: 'Share internally' });
		await sync.click();
		await expect(sync).toBeChecked();
		await expect.poll(() => github.notes(), { timeout: 20_000 }).toContain('# Launch');
		expect(github.repository(PLAN_REPOSITORY)).toEqual({
			private: true,
			invited: { robin: 'push' },
		});
		await pad.hover();
		await bar.getByText('Share internally').hover();
		await expect(
			tooltip.getByText(`Private repo ${PLAN_REPOSITORY}`, { exact: true }),
		).toBeVisible();
		await captureFlow(app, 'scratchpad-public-plan-repository');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a teammate asks to share the scratchpad, and Share in the toast makes its private plan repository and opens the page', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, github } = await seedWorkstreamOnFakeGithub(app, 'e2e-pad-ask', null);
		await openWorkstream(page, 'e2e-pad-ask');

		github.askToShare('robin');
		await page.reload();
		const toast = toastSaying(
			page,
			'robin wants to share a scratchpad. Only collaborators of e2e/hutch see it',
		);
		await expect(toast).toBeVisible({ timeout: 20_000 });
		await captureFlow(app, 'scratchpad-share-ask-toast');
		await toast.getByRole('button', { name: 'Share' }).click();

		await expect(page).toHaveURL(/#\/repositories\//u, { timeout: 20_000 });
		const bar = page.getByTestId('repository-bar');
		await expect(bar.getByRole('switch', { name: 'Share internally' })).toBeChecked({
			timeout: 20_000,
		});
		await expect
			.poll(() => github.repository(PLAN_REPOSITORY), { timeout: 20_000 })
			.toEqual({ private: true, invited: { robin: 'push' } });
		await expect.poll(() => github.shareAsks()).toEqual([]);
		await expect(toast).toHaveCount(0);
		await captureFlow(app, 'scratchpad-share-ask');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
