import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
	showInspector,
	type LaunchedApp,
} from './harness';

const execFileAsync = promisify(execFile);

const CODE = Array.from(
	{ length: 300 },
	(_, index) => `export const line${String(index + 1)} = ${String(index + 1)};`,
);

const GUIDE = [
	'# Guide',
	'',
	...Array.from({ length: 40 }, (_, index) => [
		`## Section ${String(index + 1)}`,
		'',
		`Notes for section ${String(index + 1)}.`,
		'',
	]).flat(),
];

const RELEASE = [
	'# Release guide',
	'',
	'Ship each release from main after the checks pass.',
	'',
	'## Steps',
	'',
	'- Run the checks.',
	'- Tag the release.',
	'- Push the tag.',
	'',
	'## Settings',
	'',
	'| Name | Default |',
	'| --- | --- |',
	'| channel | stable |',
	'| retries | 3 |',
	'',
	'## Script',
	'',
	'```sh',
	'pnpm build',
	'pnpm dist',
	'```',
	'',
	...Array.from({ length: 30 }, (_, index) => [
		`## Note ${String(index + 1)}`,
		'',
		`Keep note ${String(index + 1)} short.`,
		'',
	]).flat(),
];

function edited(
	lines: readonly string[],
	edits: Readonly<Record<string, readonly string[]>>,
): string {
	return `${lines.flatMap((line) => edits[line] ?? [line]).join('\n')}\n`;
}

async function workstreamWithFiles(
	app: LaunchedApp,
	workstreamId: string,
	committed: Readonly<Record<string, string>>,
	changed: Readonly<Record<string, string>> = {},
): Promise<string> {
	const source = await createSourceRepo(app.root);
	for (const [name, contents] of Object.entries(committed)) {
		writeFileSync(join(source, name), contents);
	}
	await execFileAsync('git', ['-C', source, 'add', '.']);
	await execFileAsync('git', ['-C', source, 'commit', '-m', 'files']);
	const seeded = await seedWorkstream(app.page, source, workstreamId, 'File changes');
	for (const [name, contents] of Object.entries(changed)) {
		writeFileSync(join(seeded.worktree, name), contents);
	}
	await openWorkstream(app.page, seeded.workstreamId);
	await showInspector(app.page);
	await expect(app.page.getByRole('treeitem', { name: 'Open seed.txt' })).toBeVisible({
		timeout: 20_000,
	});
	return seeded.worktree;
}

function fileTab(page: Page, name: string): Locator {
	return page.getByTestId('chat-agent-tabs').getByRole('tab', { name, exact: true });
}

function editor(page: Page, path: string): Locator {
	return page.getByRole('textbox', { name: `Edit ${path}` });
}

function scrollTopOf(content: Locator): Promise<number> {
	return content.evaluate((element) => element.parentElement?.scrollTop ?? 0);
}

function watchEmptyFrames(page: Page): Promise<void> {
	return page.evaluate(`(() => {
		const frames = [];
		globalThis.emptyFileTabFrames = frames;
		const shows = (element) =>
			element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
		new MutationObserver(() => {
			const shown = [...document.querySelectorAll('[role="tabpanel"][data-document-id]')].filter(shows);
			const painted = shown.some((panel) =>
				[...panel.querySelectorAll('[role="textbox"], article')].some(
					(content) => shows(content) && (content.textContent ?? '').trim() !== '',
				),
			);
			const name = shown[0]?.getAttribute('aria-label') ?? '';
			if (shown.length > 0 && !painted && frames.at(-1) !== name) frames.push(name);
		}).observe(document.body, { subtree: true, childList: true, attributes: true });
	})()`);
}

function emptyFrames(page: Page): Promise<unknown> {
	return page.evaluate('globalThis.emptyFileTabFrames');
}

async function openKept(page: Page, name: string): Promise<void> {
	await page.getByRole('treeitem', { name: `Open ${name}` }).click();
	await expect(fileTab(page, name)).toHaveAttribute('aria-selected', 'true');
	await fileTab(page, name).dblclick();
	await expect(fileTab(page, name)).toHaveAccessibleDescription('');
}

test('a file tab comes back at the place it was read, in Raw and in Rich', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await workstreamWithFiles(app, 'e2e-file-scroll', {
			'long.ts': `${CODE.join('\n')}\n`,
			'GUIDE.md': `${GUIDE.join('\n')}\n`,
			'short.ts': 'export const short = 1;\n',
		});

		await openKept(page, 'long.ts');
		const code = editor(page, 'long.ts');
		await expect(code).toContainText('line1 = 1;', { timeout: 20_000 });
		await code.hover();
		await page.mouse.wheel(0, 2400);
		await expect(code.getByText('export const line1 = 1;', { exact: true })).not.toBeInViewport();
		await expect.poll(() => scrollTopOf(code)).toBeGreaterThan(1000);
		const codeTop = await scrollTopOf(code);

		await openKept(page, 'GUIDE.md');
		const guide = page.getByRole('tabpanel', { name: 'GUIDE.md' });
		await guide.getByRole('button', { name: 'Rich' }).click({ timeout: 20_000 });
		const article = guide.getByRole('article');
		await expect(article.getByRole('heading', { name: 'Section 1', exact: true })).toBeVisible();
		await article.hover();
		await page.mouse.wheel(0, 1800);
		await expect(
			article.getByRole('heading', { name: 'Section 1', exact: true }),
		).not.toBeInViewport();
		await expect.poll(() => scrollTopOf(article)).toBeGreaterThan(1000);
		const guideTop = await scrollTopOf(article);

		await page.getByRole('treeitem', { name: 'Open short.ts' }).click();
		await expect(editor(page, 'short.ts')).toContainText('short = 1;', { timeout: 20_000 });

		await fileTab(page, 'long.ts').click();
		await expect(code).toContainText('line', { timeout: 20_000 });
		await expect.poll(() => scrollTopOf(code)).toBe(codeTop);

		await fileTab(page, 'GUIDE.md').click();
		await expect(guide.getByRole('button', { name: 'Rich' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect.poll(() => scrollTopOf(article)).toBe(guideTop);
		await captureFlow(app, 'file-tab-scroll-restored');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a changed file maps its changes beside the scroll, and a click on a mark goes there', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await workstreamWithFiles(
			app,
			'e2e-file-change-map',
			{ 'long.ts': `${CODE.join('\n')}\n` },
			{
				'long.ts': edited(CODE, {
					'export const line20 = 20;': ['export const line20 = 2000;'],
					'export const line150 = 150;': [],
					'export const line151 = 151;': [],
					'export const line290 = 290;': [
						'export const line290 = 290;',
						'export const late = true;',
						'export const later = true;',
					],
				}),
			},
		);

		await openKept(page, 'long.ts');
		const code = editor(page, 'long.ts');
		await expect(code).toContainText('line20 = 2000;', { timeout: 20_000 });
		const map = page.getByRole('scrollbar', { name: 'Changes in long.ts' });
		await expect(map).toBeVisible();
		await expect(code.getByText('later = true;')).not.toBeInViewport();

		const last = map.locator('[data-change]').last();
		const box = await last.boundingBox();
		if (!box) throw new Error('the last change has no mark');
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		await expect(code.getByText('later = true;')).toBeInViewport();
		await expect(map).not.toHaveAttribute('aria-valuenow', '0');

		await map.hover();
		await page.mouse.wheel(0, -100_000);
		await expect(map).toHaveAttribute('aria-valuenow', '0');
		await expect(code.getByText('export const line1 = 1;', { exact: true })).toBeInViewport();
		await captureFlow(app, 'file-tab-change-map');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('Rich shows what the branch changed in a Markdown file, word by word', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await workstreamWithFiles(
			app,
			'e2e-file-rich-changes',
			{ 'RELEASE.md': `${RELEASE.join('\n')}\n` },
			{
				'RELEASE.md': edited(RELEASE, {
					'Ship each release from main after the checks pass.': [
						'Ship each release from main once every check passes.',
					],
					'- Tag the release.': [],
					'- Push the tag.': ['- Push the tag.', '- Write the notes.'],
					'| retries | 3 |': ['| retries | 3 |', '| timeout | 30s |'],
					'pnpm dist': ['pnpm dist --publish'],
					'Keep note 28 short.': ['Keep note 28 shorter.'],
				}),
			},
		);

		await openKept(page, 'RELEASE.md');
		const release = page.getByRole('tabpanel', { name: 'RELEASE.md' });
		await release.getByRole('button', { name: 'Rich' }).click({ timeout: 20_000 });
		const article = release.getByRole('article');
		await expect(article.getByRole('heading', { name: 'Release guide' })).toBeVisible();
		await captureFlow(app, 'file-tab-rich-changes');

		await expect(article).toContainText(
			'Removed: Ship each release from main after the checks pass.',
		);
		await expect(article).toContainText(
			'Added: Ship each release from main once every check passes.',
		);
		await expect(article.getByRole('deletion').first()).toBeVisible();
		await expect(article.getByRole('insertion').first()).toBeVisible();
		await expect(article.getByRole('listitem')).toHaveText([
			'Run the checks.',
			'Removed: Tag the release.',
			'Push the tag.',
			'Added: Write the notes.',
		]);
		await expect(article.getByRole('row', { name: /timeout/u })).toContainText('Added: timeout');
		await expect(article.getByRole('code')).toContainText('Removed: pnpm dist');
		await expect(article.getByRole('code')).toContainText('Added: pnpm dist --publish');
		await expect(release.getByRole('scrollbar', { name: 'Changes in RELEASE.md' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('opening and switching file tabs never paints an empty tab', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await workstreamWithFiles(app, 'e2e-file-no-flash', {
			'long.ts': `${CODE.join('\n')}\n`,
			'GUIDE.md': `${GUIDE.join('\n')}\n`,
			'short.ts': 'export const short = 1;\n',
		});
		await watchEmptyFrames(page);

		await openKept(page, 'long.ts');
		await expect(editor(page, 'long.ts')).toContainText('line1 = 1;', { timeout: 20_000 });
		await openKept(page, 'GUIDE.md');
		const guide = page.getByRole('tabpanel', { name: 'GUIDE.md' });
		await guide.getByRole('button', { name: 'Rich' }).click({ timeout: 20_000 });
		await expect(guide.getByRole('heading', { name: 'Section 1', exact: true })).toBeVisible();
		for (const [name, shown] of [
			['long.ts', editor(page, 'long.ts')],
			['GUIDE.md', guide.getByRole('heading', { name: 'Section 1', exact: true })],
			['long.ts', editor(page, 'long.ts')],
		] as const) {
			await fileTab(page, name).click();
			await expect(shown).toBeVisible({ timeout: 20_000 });
		}
		await page.getByRole('treeitem', { name: 'Open short.ts' }).click();
		await expect(editor(page, 'short.ts')).toContainText('short = 1;', { timeout: 20_000 });

		expect(await emptyFrames(page)).toEqual([]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
