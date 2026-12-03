import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	APP_ROOT,
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openWorkstream,
	seedWorkstream,
} from './harness';

const MEDIA = join(APP_ROOT, 'tests/e2e/fixtures/report-media');
const MINUTE = 60;

function silentWav(seconds = 1): Buffer {
	const rate = 8000;
	const samples = rate * seconds;
	const header = Buffer.alloc(44);
	header.write('RIFF', 0);
	header.writeUInt32LE(36 + samples, 4);
	header.write('WAVEfmt ', 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate, 28);
	header.writeUInt16LE(1, 32);
	header.writeUInt16LE(8, 34);
	header.write('data', 36);
	header.writeUInt32LE(samples, 40);
	return Buffer.concat([header, Buffer.alloc(samples, 128)]);
}

function placeInContext(
	worktree: string,
	file: string,
	contents: Buffer | string,
	age: number,
): void {
	const path = join(worktree, '.context', file);
	mkdirSync(join(path, '..'), { recursive: true });
	writeFileSync(path, contents);
	const at = Date.now() / 1000 - age;
	utimesSync(path, at, at);
}

function readFixture(name: string): Buffer {
	return readFileSync(join(MEDIA, name));
}

function gutter(page: Page): Locator {
	return page.getByTestId('extension-inspector-gutter');
}

test('the gutter counts the media in .context, and its inspector panel lists, filters, plays and opens each kind', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root, 'media-panel');
		const seeded = await seedWorkstream(page, source, 'e2e-media-panel', 'Media panel');
		const { worktree } = seeded;
		mkdirSync(join(worktree, '.context/review'), { recursive: true });
		placeInContext(worktree, 'after.png', readFixture('after.png'), MINUTE);
		placeInContext(
			worktree,
			'review/logo.svg',
			'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#3b82f6"/><script>throw new Error("svg ran a script")</script></svg>',
			2 * MINUTE,
		);
		placeInContext(worktree, 'clip.mp4', readFixture('after.mp4'), 60 * MINUTE);
		placeInContext(worktree, 'voice.wav', silentWav(), 120 * MINUTE);
		placeInContext(
			worktree,
			'proto.html',
			'<!doctype html><title>Prototype</title><h1>Prototype</h1>',
			24 * 60 * MINUTE,
		);
		placeInContext(worktree, 'notes.md', '# Notes\n\nCafé — résumé\n', 48 * 60 * MINUTE);
		placeInContext(worktree, 'run.log', 'not media', MINUTE);
		writeFileSync(join(worktree, 'outside.png'), readFixture('before.png'));
		await openWorkstream(page, seeded.workstreamId);

		const media = gutter(page).getByRole('button', { name: /^Media/u });
		await expect(media).toHaveAccessibleName('Media 6 files', { timeout: 20_000 });
		await media.click();

		const inspector = page.getByRole('region', { name: 'Inspector' });
		const mediaTab = inspector.getByRole('tab', { name: 'Media', exact: true });
		await expect(mediaTab).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		const tabs = inspector.getByRole('tablist', { name: 'Media types' }).getByRole('tab');
		await expect(tabs).toHaveText([
			'All 6',
			'Images 2',
			'Videos 1',
			'Audio 1',
			'Pages 1',
			'Documents 1',
		]);
		await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
		const list = inspector.getByTestId('media-panel-list');
		const rows = list.getByRole('button');
		await expect(rows).toHaveText([
			/after\.png\s*Image · 1 minute ago/u,
			/review\/\s*logo\.svg\s*Image · 2 minutes ago/u,
			/clip\.mp4\s*Video · 0:01 · 1 hour ago/u,
			/voice\.wav\s*Audio · 0:01 · 2 hours ago/u,
			/proto\.html\s*Page · yesterday/u,
			/notes\.md\s*Document · 2 days ago/u,
		]);
		const still = rows.filter({ hasText: 'proto.html' }).locator('img');
		await expect
			.poll(
				() => still.evaluate((image) => ('naturalWidth' in image ? Number(image.naturalWidth) : 0)),
				{ timeout: 20_000 },
			)
			.toBeGreaterThan(0);
		await captureFlow(app, 'media-panel');

		const clip = rows.filter({ hasText: 'clip.mp4' });
		const clipVideo = clip.locator('video');
		const playing = (video: Locator) =>
			video.evaluate((element) => 'paused' in element && element.paused === false);
		await clip.hover();
		await expect.poll(() => playing(clipVideo)).toBe(true);
		await page.mouse.move(0, 0);
		await expect.poll(() => playing(clipVideo)).toBe(false);

		const voice = rows.filter({ hasText: 'voice.wav' });
		await expect(voice).toHaveAttribute('aria-pressed', 'false');
		await voice.click();
		await expect(voice).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(() => playing(voice.locator('audio'))).toBe(true);
		await voice.click();
		await expect(voice).toHaveAttribute('aria-pressed', 'false');

		await clip.click({ button: 'right' });
		await expect(page.getByRole('menuitem')).toHaveText(['Copy path']);
		await page.getByRole('menuitem', { name: 'Copy path' }).click();
		await expect
			.poll(() => app.electronApp.evaluate(({ clipboard }) => clipboard.readText()))
			.toBe(join(worktree, '.context', 'clip.mp4'));
		await expect(mediaTab).toHaveAttribute('aria-selected', 'true');

		await tabs.filter({ hasText: 'Images' }).click();
		await expect(tabs.filter({ hasText: 'Images' })).toHaveAttribute('aria-selected', 'true');
		await expect(rows).toHaveText([/after\.png/u, /review\/\s*logo\.svg/u]);
		const logo = rows.filter({ hasText: 'logo.svg' }).locator('img');
		await expect
			.poll(() =>
				logo.evaluate((image) => ('naturalWidth' in image ? Number(image.naturalWidth) : 0)),
			)
			.toBe(40);

		await rows.filter({ hasText: 'after.png' }).click();
		const viewer = page.getByRole('dialog', { name: 'Image gallery' });
		await expect(viewer).toBeVisible();
		await expect(viewer.getByRole('status')).toHaveText('1 of 2');
		await expect(viewer.getByRole('img', { name: 'after.png' })).toBeVisible();
		await captureFlow(app, 'media-panel-viewer');
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);
		await expect(mediaTab).toHaveAttribute('aria-selected', 'true');

		await tabs.first().click();
		await clip.click();
		await expect(viewer.getByRole('status')).toHaveText('3 of 3');
		await expect(viewer.getByLabel('clip.mp4', { exact: true })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);

		await rows.filter({ hasText: 'proto.html' }).click();
		const address = page.getByRole('textbox', { name: 'Page address' });
		await expect(address).toHaveValue('./.context/proto.html');
		await expect(mediaTab).toHaveAttribute('aria-selected', 'false');

		await mediaTab.click();
		await tabs.filter({ hasText: 'Documents' }).click();
		await rows.filter({ hasText: 'notes.md' }).click();
		const notes = page
			.getByTestId('chat-agent-tabs')
			.getByRole('tab', { name: 'notes.md', exact: true });
		await expect(notes).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByRole('textbox', { name: 'Edit .context/notes.md' })).toContainText(
			'Café — résumé',
		);
		await expect(mediaTab).toHaveAttribute('aria-selected', 'true');
		await captureFlow(app, 'media-panel-document');

		placeInContext(worktree, 'review/later.png', readFixture('before.png'), 0);
		await page.getByRole('button', { name: 'Hide inspector' }).click();
		await expect(media).toHaveAccessibleName('Media 7 files', { timeout: 20_000 });
		await media.click();
		await expect(mediaTab).toHaveAttribute('aria-selected', 'true');
		await tabs.first().click();
		await expect(rows.first()).toHaveText(/review\/\s*later\.png\s*Image · just now/u);

		await mediaTab.hover();
		await page.getByRole('button', { name: 'Close Media', exact: true }).click();
		await expect(mediaTab).toHaveCount(0);
		await page.getByRole('button', { name: 'Hide inspector' }).click();
		await expect(media).toHaveAccessibleName('Media 7 files');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a workstream with nothing in .context shows no Media row until an agent saves a file there', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root, 'media-empty');
		const seeded = await seedWorkstream(page, source, 'e2e-media-empty', 'Media empty');
		mkdirSync(join(seeded.worktree, '.context'), { recursive: true });
		placeInContext(seeded.worktree, 'run.log', 'not media', 0);
		await openWorkstream(page, seeded.workstreamId);

		await expect(gutter(page).getByRole('button', { name: /^Changes/u })).toBeVisible({
			timeout: 20_000,
		});
		const media = gutter(page).getByRole('button', { name: /^Media/u });
		await expect(media).toHaveCount(0);

		placeInContext(seeded.worktree, 'shot.png', readFixture('after.png'), 0);
		await expect(media).toHaveAccessibleName('Media 1 file', { timeout: 20_000 });
		await expect(gutter(page).getByRole('button')).toHaveText([/Changes/u, /Media/u, /Browser/u]);
		await captureFlow(app, 'media-panel-gutter');

		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a long Media list and its gallery mount only the rows in view, and a playing sound keeps its row', async () => {
	test.setTimeout(180_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const source = await createSourceRepo(app.root, 'media-long');
		const seeded = await seedWorkstream(page, source, 'e2e-media-long', 'Media long');
		const shot = readFixture('variant-c.png');
		const names = Array.from(
			{ length: 300 },
			(_, at) => `shot-${String(at + 1).padStart(3, '0')}.png`,
		);
		names.forEach((name, at) => placeInContext(seeded.worktree, name, shot, (at + 1) * MINUTE));
		placeInContext(seeded.worktree, 'voice.wav', silentWav(60), 0);
		await openWorkstream(page, seeded.workstreamId);

		const media = gutter(page).getByRole('button', { name: /^Media/u });
		await expect(media).toHaveAccessibleName('Media 301 files', { timeout: 20_000 });
		await media.click();
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const list = inspector.getByTestId('media-panel-list');
		const rows = list.getByRole('button');
		await expect(rows.first()).toHaveText(/voice\.wav/u);
		expect(await rows.count()).toBeLessThan(40);

		const voice = rows.filter({ hasText: 'voice.wav' });
		await voice.click();
		await expect(voice).toHaveAttribute('aria-pressed', 'true');
		await list.hover();
		await page.mouse.wheel(0, 3_000);
		await expect(voice).not.toBeInViewport();
		await captureFlow(app, 'media-panel-long-list');
		await page.mouse.wheel(0, 100_000);
		const last = rows.filter({ hasText: 'shot-300.png' });
		await expect(last).toBeInViewport();
		await expect(voice).not.toBeInViewport();
		await expect(voice).toHaveAttribute('aria-pressed', 'true');
		expect(await rows.count()).toBeLessThan(40);

		await last.click();
		const viewer = page.getByRole('dialog', { name: 'Image gallery' });
		await expect(viewer.getByRole('status')).toHaveText('300 of 300');
		const thumbnails = viewer.getByRole('group', { name: 'All images' });
		const current = thumbnails.getByRole('button', { name: 'Show image shot-300.png' });
		await expect(current).toHaveAttribute('aria-current', 'true');
		await expect(current).toBeInViewport();
		expect(await thumbnails.getByRole('button').count()).toBeLessThan(40);

		await page.keyboard.press('ArrowDown');
		await expect(viewer.getByRole('status')).toHaveText('1 of 300');
		await expect(viewer.getByRole('img', { name: 'shot-001.png' })).toBeVisible();
		const first = thumbnails.getByRole('button', { name: 'Show image shot-001.png' });
		await expect(first).toHaveAttribute('aria-current', 'true');
		await expect(first).toBeInViewport();
		await expect(first.locator('img')).toBeVisible();
		await expect(thumbnails.getByRole('button', { name: 'Show image shot-300.png' })).toHaveCount(
			0,
		);
		expect(await thumbnails.getByRole('button').count()).toBeLessThan(40);
		await captureFlow(app, 'media-panel-long-gallery');

		await page.keyboard.press('Escape');
		await expect(viewer).toHaveCount(0);
		await expect(voice).toHaveAttribute('aria-pressed', 'true');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the Media panel keeps its filter and scroll per workstream, across a switch and a restart', async () => {
	test.setTimeout(240_000);
	const first = await launchMalini();
	const profile = first.root;
	let keptId = '';
	const placeOf = (page: Page) => {
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const list = inspector.getByTestId('media-panel-list');
		return {
			images: inspector.getByRole('tab', { name: /^Images/u }),
			list,
			row: (name: string) => list.getByRole('button').filter({ hasText: name }),
		};
	};
	try {
		const { page } = first;
		const source = await createSourceRepo(first.root, 'media-memory');
		const kept = await seedWorkstream(page, source, 'e2e-media-memory', 'Media memory');
		const other = await seedWorkstream(page, source, 'e2e-media-elsewhere', 'Elsewhere');
		keptId = kept.workstreamId;
		const shot = readFixture('variant-c.png');
		for (let at = 1; at <= 120; at += 1) {
			placeInContext(kept.worktree, `shot-${String(at).padStart(3, '0')}.png`, shot, at * MINUTE);
		}
		placeInContext(kept.worktree, 'voice.wav', silentWav(), 0);
		await openWorkstream(page, kept.workstreamId);

		const media = gutter(page).getByRole('button', { name: /^Media/u });
		await expect(media).toHaveAccessibleName('Media 121 files', { timeout: 20_000 });
		await media.click();
		const { images, list, row } = placeOf(page);
		await images.click();
		await expect(images).toHaveAttribute('aria-selected', 'true');
		await expect(row('voice.wav')).toHaveCount(0);
		await list.hover();
		await page.mouse.wheel(0, 3_000);
		await expect(row('shot-001.png')).not.toBeInViewport();
		await expect(row('shot-050.png')).toBeInViewport();

		const sidebar = page.getByRole('navigation', { name: 'Connected repositories' });
		const switchTo = (workstreamId: string) =>
			sidebar
				.locator(`[data-testid="sidebar-workstream"][data-workstream-id="${workstreamId}"]`)
				.click();
		await switchTo(other.workstreamId);
		await expect(list).toHaveCount(0);
		await switchTo(kept.workstreamId);

		await expect(images).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
		await expect(row('voice.wav')).toHaveCount(0);
		await expect(row('shot-050.png')).toBeInViewport();
		await expect(row('shot-001.png')).not.toBeInViewport();
		expectCleanConsole(first);
	} finally {
		await first.quit();
	}

	const app = await launchMalini({ profile });
	try {
		await openWorkstream(app.page, keptId);
		const { images, row } = placeOf(app.page);
		await expect(images).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
		await expect(row('voice.wav')).toHaveCount(0);
		await expect(row('shot-050.png')).toBeInViewport();
		await expect(row('shot-001.png')).not.toBeInViewport();
		await captureFlow(app, 'media-panel-restart-after');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
