import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	APP_ROOT,
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectCleanConsole,
	launchMalini,
	listEvents,
	listSessions,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	untilStill,
} from './harness';

const MEDIA = join(APP_ROOT, 'tests/e2e/fixtures/report-media');

async function seedReport(
	page: Page,
	root: string,
	name: string,
	report: string,
	media: readonly string[],
	pages: Readonly<Record<string, string>> = {},
): Promise<Readonly<{ workstreamId: string; worktree: string }>> {
	const source = await createSourceRepo(root, name);
	const seeded = await seedWorkstream(page, source, `e2e-${name}`, name);
	mkdirSync(join(seeded.worktree, '.context'), { recursive: true });
	for (const file of media)
		copyFileSync(join(MEDIA, file), join(seeded.worktree, '.context', file));
	for (const [file, html] of Object.entries(pages))
		writeFileSync(join(seeded.worktree, '.context', file), html);
	writeFileSync(join(seeded.worktree, 'report.md'), report);
	await openWorkstream(page, seeded.workstreamId);
	await sendPrompt(page, 'Show me REPLY_FILE:report.md');
	return seeded;
}

const badge = (title: string): string => `<!doctype html><title>${title}</title><h1>${title}</h1>`;

async function seedBadgeVariants(page: Page, root: string, name: string): Promise<Locator> {
	await seedReport(
		page,
		root,
		name,
		[
			'![Variant A: Line - a quiet outline](.context/badge-a.html)',
			'![Variant B: Hairline - thinner still](.context/badge-b.html)',
			'![Variant C: Ticks - warming up](.context/badge-c.html)',
			'',
			'Outcome: Three badge directions.',
			'Needs: Pick a badge',
		].join('\n'),
		[],
		{
			'badge-a.html': badge('Badge A'),
			'badge-b.html': badge('Badge B'),
			'badge-c.html': badge('Badge C'),
			'notes.html': badge('Notes'),
		},
	);
	const media = page
		.getByRole('article', { name: 'Turn result' })
		.getByRole('tablist', { name: 'Report media' });
	await expect(media.getByRole('tab')).toHaveCount(3, { timeout: 30_000 });
	return media;
}

async function openBrowserTab(page: Page, address: string): Promise<Locator> {
	await page
		.getByTestId('extension-inspector-gutter')
		.getByRole('button', { name: 'Browser', exact: true })
		.click();
	const field = page.getByRole('textbox', { name: 'Page address' }).last();
	await field.fill(address);
	await field.press('Enter');
	return field;
}

async function playbackOf(recording: Locator): Promise<Readonly<{ src: string; at: number }>> {
	return recording.evaluate((video) => ({
		src: String(Reflect.get(video, 'currentSrc')),
		at: Number(Reflect.get(video, 'currentTime')),
	}));
}

async function pickSpeed(page: Page, controls: Locator, speed: string): Promise<void> {
	await controls.getByRole('button', { name: /^Playback speed/u }).click();
	await page.getByRole('menuitemradio', { name: speed, exact: true }).click();
}

async function frameHeight(frame: Locator): Promise<number> {
	const box = await frame.boundingBox();
	if (!box) throw new Error('the comparison frame is not on screen');
	return box.height;
}

test('a before and after shows as one picture that wipes, flips and diffs at one height, and zooms into each change', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-compare',
			[
				'![Before: pricing page](.context/before.png)',
				'![After: pricing page](.context/after.png)',
				'',
				'- Changed: the Pro button is solid and says Start free trial.',
				'- Verified: contrast 7.1:1 in light and dark.',
				'',
				'Outcome: The Pro button is the primary action.',
				'Needs: nothing',
			].join('\n'),
			['before.png', 'after.png'],
		);
		const card = page.getByRole('article', { name: 'Turn result' });
		const compare = card.getByTestId('report-image-compare');
		const frame = compare.getByRole('group', { name: 'Before and after' });
		await expect(frame).toBeVisible({ timeout: 30_000 });
		await expect(card.getByRole('img', { name: 'Changed' })).toBeVisible();
		await expect(card.getByRole('img', { name: 'Verified' })).toBeVisible();
		const modes = compare.getByRole('group', { name: 'Compare mode' });
		const diff = modes.getByRole('button', { name: 'Diff' });
		await expect(diff).toBeEnabled({ timeout: 20_000 });
		const changes = frame.getByRole('button', { name: /^Change \d$/u });
		await expect(changes).toHaveCount(3);
		await untilStill(page);

		const wipeHeight = await frameHeight(frame);
		await expect(
			frame.getByRole('slider', { name: 'Wipe between before and after' }),
		).toBeVisible();
		await modes.getByRole('button', { name: 'Flip' }).click();
		const flip = frame.getByRole('button', { name: 'Showing after, click to show before' });
		await flip.click();
		await expect(
			frame.getByRole('button', { name: 'Showing before, click to show after' }),
		).toHaveAttribute('aria-pressed', 'true');
		expect(await frameHeight(frame)).toBeCloseTo(wipeHeight, 0);
		await diff.click();
		await expect(compare.getByText('3 changed areas')).toBeVisible();
		expect(await frameHeight(frame)).toBeCloseTo(wipeHeight, 0);

		await changes.nth(2).click();
		await expect(frame.getByRole('button', { name: 'Show all' })).toBeVisible();
		await expect(changes.nth(2)).toHaveAttribute('aria-pressed', 'true');
		expect(await frameHeight(frame)).toBeCloseTo(wipeHeight, 0);
		await captureFlow(app, 'report-compare-zoomed-diff');
		await page.keyboard.press('Escape');
		await expect(frame.getByRole('button', { name: 'Show all' })).toHaveCount(0);

		await frame.hover();
		await page.keyboard.down('Control');
		await page.mouse.wheel(0, -100);
		await page.keyboard.up('Control');
		await expect(compare.getByText(/^\d+(\.\d)?× · scroll to pan$/u)).toBeVisible();
		await frame.getByRole('button', { name: 'Show all' }).click();
		await expect(compare.getByText('Changed pixels in pink')).toBeVisible();

		await compare.getByRole('button', { name: 'Open in gallery' }).click();
		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		await gallery.getByRole('img', { name: 'After: pricing page' }).click();
		await expect(gallery).toBeHidden();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a before and after recording plays side by side in the one player, starts at the marked moment and moves as one', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const { worktree } = await seedReport(
			page,
			app.root,
			'report-motion',
			[
				'![Before: toast entrance](.context/before.mp4)',
				'![After: toast entrance](.context/after.mp4#t=0.45)',
				'',
				'- Changed: the toast enters in 220 ms with ease-out.',
				'',
				'Outcome: The toast feels snappier.',
				'Needs: nothing',
			].join('\n'),
			['before.mp4', 'after.mp4'],
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const compare = offer.getByTestId('video-compare');
		const before = compare.getByLabel('Before: toast entrance', { exact: true });
		const after = compare.getByLabel('After: toast entrance', { exact: true });
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const scrubber = controls.getByRole('slider', { name: 'Scrub the recording' });
		const at = async (recording: Locator) => (await playbackOf(recording)).at;
		const both = () =>
			Promise.all(
				[before, after].map((recording) =>
					recording.evaluate((video) => [
						Reflect.get(video, 'paused'),
						Reflect.get(video, 'playbackRate'),
					]),
				),
			);
		await expect.poll(() => at(after), { timeout: 30_000 }).toBeCloseTo(0.45, 2);
		await expect.poll(() => at(before)).toBeCloseTo(0.45, 2);
		await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

		const rail = await scrubber.boundingBox();
		if (!rail) throw new Error('the timeline is not on screen');
		await page.mouse.click(rail.x + rail.width * 0.75, rail.y + rail.height / 2);
		await expect.poll(() => at(after)).toBeGreaterThan(0.6);
		await expect
			.poll(async () => Math.abs((await at(after)) - (await at(before))))
			.toBeLessThan(0.01);
		await scrubber.fill('1.2');
		await expect.poll(() => at(after)).toBeCloseTo(1.2, 2);
		await expect.poll(() => at(before)).toBeCloseTo(1.2, 2);
		await scrubber.focus();
		await page.keyboard.press('.');
		const stepped = 1.2 + 1 / 60;
		await expect.poll(() => at(after)).toBeCloseTo(stepped, 2);
		await expect.poll(() => at(before)).toBeCloseTo(stepped, 2);

		await pickSpeed(page, controls, '0.5×');
		const pausedSrc = (await playbackOf(after)).src;
		expect(pausedSrc).toMatch(/\?v=0$/u);
		copyFileSync(join(MEDIA, 'after.mp4'), join(worktree, '.context', 'after.mp4'));
		await expect
			.poll(async () => (await playbackOf(after)).src, { timeout: 20_000 })
			.not.toBe(pausedSrc);
		await expect.poll(() => at(after)).toBeCloseTo(stepped, 2);
		await controls.getByRole('button', { name: 'Play', exact: true }).click();
		await expect.poll(both).toEqual([
			[false, 0.5],
			[false, 0.5],
		]);
		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await expect.poll(both).toEqual([
			[true, 0.5],
			[true, 0.5],
		]);
		await expect
			.poll(async () => Math.abs((await at(after)) - (await at(before))))
			.toBeLessThan(0.01);

		const frame = await compare.boundingBox();
		if (!frame) throw new Error('the recordings are not on screen');
		for (const [side, file] of [
			[0.25, 'before.mp4'],
			[0.75, 'after.mp4'],
		] satisfies [number, string][]) {
			await page.mouse.click(frame.x + frame.width * side, frame.y + frame.height / 3, {
				button: 'right',
			});
			await page.getByRole('menuitem', { name: 'Copy path' }).click();
			await expect
				.poll(() => app.electronApp.evaluate(({ clipboard }) => clipboard.readText()))
				.toBe(join(worktree, '.context', file));
		}

		await controls.getByRole('button', { name: 'Maximize' }).click();
		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		await expect(gallery.getByTestId('video-compare').locator('video')).toHaveCount(2, {
			timeout: 20_000,
		});
		await captureFlow(app, 'report-motion-compare');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the user picks a variant with a reason, sees the pick in the chat, and the next result carries the decision', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-variants',
			[
				'![Variant A: Calm - serif headline, lots of air](.context/variant-a.png)',
				'![Variant B: Bold - dark, high contrast](.context/variant-b.png)',
				'![Variant C: Playful - warm and loud](.context/variant-c.png)',
				'',
				'Outcome: Three directions for the pricing hero.',
				'Needs: Pick a direction',
			].join('\n'),
			['variant-a.png', 'variant-b.png', 'variant-c.png'],
		);
		const cards = page.getByRole('article', { name: 'Turn result' });
		const offer = cards.first();
		const variants = offer.getByRole('tablist', { name: 'Report media' });
		await expect(variants.getByRole('tab')).toHaveCount(3, { timeout: 30_000 });
		await expect(offer.getByText('Pick a direction')).toBeVisible();
		await variants.getByRole('tab', { name: /^Variant B · Bold/u }).click();
		const reason = `darker reads better. ${'The headline needs more weight on a phone. '.repeat(30)}`;
		await offer.getByRole('textbox', { name: 'Why this variant' }).fill(reason);
		await captureFlow(app, 'report-variants-offer');
		await offer.getByRole('button', { name: 'Go with B' }).click();

		const pick = page.getByTestId('chat-prompt-pick');
		await expect(pick).toContainText('Go with B · Bold', { timeout: 30_000 });
		await expect(pick).toContainText('darker reads better');
		await untilStill(page);
		await captureFlow(app, 'report-variants-pick');
		const pickBubble = page.getByTestId('chat-message-bubble-user').filter({ has: pick });
		await expect
			.poll(async () => (await pickBubble.boundingBox())?.height)
			.toBeLessThanOrEqual(160);
		await expect(cards).toHaveCount(2, { timeout: 30_000 });
		await expect(cards.last().getByTestId('turn-report-outcome')).toHaveText('Variant B is built.');
		await expect(cards.last().getByTestId('turn-pick-step')).toContainText(
			'You picked B · Bold over A, C',
		);
		await expect(cards.last().getByTestId('turn-pick-step')).toContainText('darker reads better');
		await expect(offer.getByRole('img', { name: 'Picked' })).toBeVisible();
		await expect(offer.getByText('Your turn')).toHaveCount(0);
		await captureFlow(app, 'report-variants-decision');

		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		await offer.getByRole('button', { name: 'Open image Variant B · Bold in gallery' }).click();
		await gallery.getByRole('img', { name: 'Variant B: Bold - dark, high contrast' }).click();
		await expect(gallery).toBeHidden();

		const pickStep = cards.last().getByTestId('turn-pick-step');
		await pickStep.getByText('You picked').click();
		await pickStep
			.getByRole('button', { name: 'Open image Variant C · Playful in gallery' })
			.click();
		await gallery.getByRole('img', { name: 'Variant C: Playful - warm and loud' }).click();
		await expect(gallery).toBeHidden();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('variants and the before and after share one frame, and the evidence keeps the chosen variant', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-variants-evidence',
			[
				'![Variant A: Calm - serif headline, lots of air](.context/variant-a.png)',
				'![Variant B: Bold - dark, high contrast](.context/variant-b.png)',
				'![Variant C: Playful - warm and loud](.context/variant-c.png)',
				'![Before: pricing page](.context/before.png)',
				'![After: pricing page](.context/after.png)',
				'',
				'- Changed: the Pro button is solid and says Start free trial.',
				'',
				'Outcome: Three directions for the pricing hero.',
				'Needs: Pick a direction',
			].join('\n'),
			['variant-a.png', 'variant-b.png', 'variant-c.png', 'before.png', 'after.png'],
		);
		const card = page.getByRole('article', { name: 'Turn result' });
		const media = card.getByRole('tablist', { name: 'Report media' });
		await expect(media.getByRole('tab')).toHaveCount(4, { timeout: 30_000 });
		await expect(card.getByTestId('report-stage')).toHaveCount(1);
		const compare = card.getByRole('group', { name: 'Before and after' });
		await expect(compare).toBeHidden();

		await media.getByRole('tab', { name: /^Variant B · Bold/u }).click();
		const evidence = media.getByRole('tab', { name: 'Before and after' });
		await evidence.click();
		await expect(evidence).toHaveAttribute('aria-selected', 'true');
		await expect(compare).toBeVisible();
		await expect(
			card.getByRole('button', { name: 'Open image Variant B · Bold in gallery' }),
		).toBeHidden();
		await expect(card.getByRole('button', { name: 'Go with B' })).toBeVisible();
		await untilStill(page);
		await captureFlow(app, 'report-variants-evidence');

		await page.keyboard.press('ArrowLeft');
		const playful = media.getByRole('tab', { name: /^Variant C · Playful/u });
		await expect(playful).toBeFocused();
		await expect(playful).toHaveAttribute('aria-selected', 'true');
		await expect(compare).toBeHidden();
		await expect(card.getByRole('button', { name: 'Go with C' })).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('variants preview as pictures, looping recordings and live HTML pages', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-live-variants',
			[
				'![Variant A: Still - one screenshot](.context/variant-a.png)',
				'![Variant B: Motion - the toast entrance](.context/after.mp4)',
				'![Variant C: Live - the page itself](.context/variant-live.html)',
				'',
				'Outcome: Three ways to show the pricing hero.',
				'Needs: Pick a direction',
			].join('\n'),
			['variant-a.png', 'after.mp4', 'variant-live.html', 'variant-live.css'],
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const variants = offer.getByRole('tablist', { name: 'Report media' });
		await expect(variants.getByRole('tab')).toHaveCount(3, { timeout: 30_000 });

		await variants.getByRole('tab', { name: /^Variant B · Motion/u }).click();
		const recording = offer.getByLabel('Variant B · Motion', { exact: true });
		await expect
			.poll(() => recording.evaluate((video) => Number(Reflect.get(video, 'currentTime'))), {
				timeout: 20_000,
			})
			.toBeGreaterThan(0);
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const slider = controls.getByRole('slider', { name: 'Scrub the recording' });
		await offer.getByRole('button', { name: 'Pause Variant B · Motion' }).hover();
		const scrubber = await slider.boundingBox();
		if (!scrubber) throw new Error('the scrubber is not on screen');
		await page.mouse.move(scrubber.x + scrubber.width / 2, scrubber.y + scrubber.height / 2);
		await page.mouse.down();
		await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		await page.mouse.move(scrubber.x + scrubber.width / 4, scrubber.y + scrubber.height / 2);
		await expect
			.poll(async () =>
				Math.abs(
					(await recording.evaluate((video) => Number(Reflect.get(video, 'currentTime')))) -
						Number(await slider.inputValue()),
				),
			)
			.toBeLessThan(0.001);
		await page.mouse.up();
		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		await offer.getByRole('button', { name: 'Play Variant B · Motion' }).click();
		await expect(controls.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
		await expect(gallery, 'a click on the picture plays it').toHaveCount(0);
		await controls.getByRole('button', { name: 'Maximize' }).click();
		await expect(
			gallery.getByLabel('Variant B: Motion - the toast entrance', { exact: true }),
		).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(gallery).toBeHidden();

		const liveFrame = offer.locator('iframe[title="Variant C · Live"]');
		await expect(liveFrame, 'a hidden page variant runs no page').toHaveCount(0);
		const liveTab = variants.getByRole('tab', { name: /^Variant C · Live/u });
		await expect
			.poll(
				() =>
					liveTab.locator('img').evaluate((still) => Number(Reflect.get(still, 'naturalWidth'))),
				{ message: 'the tab shows a still of the page', timeout: 20_000 },
			)
			.toBeGreaterThan(0);
		await expect(offer.locator('iframe'), 'a thumbnail runs no page').toHaveCount(0);
		const hiddenStill = offer
			.getByRole('tabpanel', { name: /^Variant C · Live/u, includeHidden: true })
			.locator('img');
		await expect
			.poll(() => hiddenStill.evaluate((still) => Number(Reflect.get(still, 'naturalWidth'))), {
				message:
					'a hidden page variant keeps its still ready, so a switch never shows a blank frame',
				timeout: 20_000,
			})
			.toBeGreaterThan(0);
		await liveTab.click();
		const live = liveFrame.contentFrame();
		await expect(live.getByRole('heading', { name: 'Pricing that moves' })).toBeVisible({
			timeout: 20_000,
		});
		await expect
			.poll(() =>
				live
					.locator('.pulse')
					.evaluate(
						(pulse) => pulse.ownerDocument.defaultView?.getComputedStyle(pulse).animationName,
					),
			)
			.toBe('pulse');
		await expect(offer.getByRole('button', { name: /Variant C · Live in gallery/u })).toHaveCount(
			0,
		);
		await captureFlow(app, 'report-live-variants');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('only the newest report runs its page, and an older one shows a still until you press play', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const { worktree } = await seedReport(
			page,
			app.root,
			'report-paused-page',
			[
				'![Variant A: Live - the page itself](.context/variant-live.html)',
				'![Variant B: Still - one screenshot](.context/variant-a.png)',
				'',
				'Outcome: Two ways to show the pricing hero.',
				'Needs: Pick a direction',
			].join('\n'),
			['variant-live.html', 'variant-live.css', 'variant-a.png'],
		);
		const cards = page.getByRole('article', { name: 'Turn result' });
		const older = cards.first();
		await expect(older.locator('iframe[title="Variant A · Live"]')).toHaveCount(1, {
			timeout: 30_000,
		});

		writeFileSync(
			join(worktree, 'report.md'),
			[
				'![Pricing page, live](.context/variant-live.html)',
				'',
				'Outcome: The pricing page runs.',
			].join('\n'),
		);
		await sendPrompt(page, 'Show me REPLY_FILE:report.md');
		await expect(cards).toHaveCount(2, { timeout: 30_000 });
		const newest = cards.last();
		await expect(newest.locator('iframe')).toHaveCount(1);
		await expect(older.locator('iframe'), 'an older report runs no page').toHaveCount(0);
		const still = older.getByRole('img', { name: 'Variant A · Live' });
		await expect
			.poll(() => still.evaluate((image) => Number(Reflect.get(image, 'naturalWidth'))), {
				message: 'the older report shows a still of its page',
				timeout: 20_000,
			})
			.toBeGreaterThan(0);
		const play = older.getByRole('button', { name: 'Play Variant A · Live' });
		await older.scrollIntoViewIfNeeded();
		await untilStill(page);
		await captureFlow(app, 'report-paused-page');

		await play.click();
		await expect(play).toHaveCount(0);
		const live = older.locator('iframe[title="Variant A · Live"]').contentFrame();
		await expect(live.getByRole('heading', { name: 'Pricing that moves' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(newest.locator('iframe'), 'the newest report keeps running').toHaveCount(1);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('the browser puts a variants strip under a page the report offers and flips between the variants', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedBadgeVariants(page, app.root, 'report-variant-pages');
		const address = await openBrowserTab(page, './.context/badge-b.html?v=2');
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const variants = inspector.getByRole('navigation', { name: 'Variants' });
		const shows = (title: string) =>
			expect(inspector.getByRole('tab', { name: title, exact: true })).toBeVisible();
		await shows('Badge B');
		await expect(variants.getByRole('button', { name: 'Variant B · Hairline' })).toHaveAttribute(
			'aria-current',
			'page',
		);

		await variants.getByRole('button', { name: 'Variant C · Ticks' }).click();
		await shows('Badge C');
		await expect(variants.getByRole('button', { name: 'Variant C · Ticks' })).toHaveAttribute(
			'aria-current',
			'page',
		);
		await variants.getByRole('button', { name: 'Next variant' }).click();
		await shows('Badge A');
		await page.keyboard.press('ArrowLeft');
		await shows('Badge C');
		await captureFlow(app, 'browser-variant-strip');

		await address.fill('./.context/notes.html');
		await address.press('Enter');
		await shows('Notes');
		await expect(variants).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a variant chosen in the report moves the browser to it, and a variant stepped in the browser is chosen in the report', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const media = await seedBadgeVariants(page, app.root, 'report-variant-sync');
		await openBrowserTab(page, './.context/badge-a.html');
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const variants = inspector.getByRole('navigation', { name: 'Variants' });
		const shows = (title: string) =>
			expect(inspector.getByRole('tab', { name: title, exact: true })).toBeVisible();
		await shows('Badge A');

		await media.getByRole('tab', { name: /^Variant B · Hairline/u }).click();
		await shows('Badge B');
		await expect(variants.getByRole('button', { name: 'Variant B · Hairline' })).toHaveAttribute(
			'aria-current',
			'page',
		);

		await variants.getByRole('button', { name: 'Next variant' }).click();
		await shows('Badge C');
		await expect(media.getByRole('tab', { name: /^Variant C · Ticks/u })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		const offer = page.getByRole('article', { name: 'Turn result' });
		await expect(offer.getByRole('button', { name: 'Go with C' })).toBeVisible();
		await captureFlow(app, 'browser-variant-sync');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a recording keeps its place and keeps playing or paused when its file changes', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const { worktree } = await seedReport(
			page,
			app.root,
			'report-rewritten-recording',
			[
				'![Variant A: Still - one screenshot](.context/variant-a.png)',
				'![Variant B: Motion - the toast entrance](.context/after.mp4)',
				'',
				'Outcome: Two ways to show the toast.',
				'Needs: Pick a direction',
			].join('\n'),
			['variant-a.png', 'after.mp4'],
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		await offer.getByRole('tab', { name: /^Variant B · Motion/u }).click({ timeout: 30_000 });
		const recording = offer.getByLabel('Variant B · Motion', { exact: true });
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const rewrite = () =>
			copyFileSync(join(MEDIA, 'after.mp4'), join(worktree, '.context', 'after.mp4'));
		await expect
			.poll(async () => (await playbackOf(recording)).at, { timeout: 20_000 })
			.toBeGreaterThan(0);

		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await controls.getByRole('slider', { name: 'Scrub the recording' }).fill('0.8');
		await expect.poll(async () => (await playbackOf(recording)).at).toBeCloseTo(0.8, 2);
		const paused = await playbackOf(recording);
		rewrite();
		await expect
			.poll(async () => (await playbackOf(recording)).src, { timeout: 20_000 })
			.not.toBe(paused.src);
		await expect.poll(async () => (await playbackOf(recording)).at).toBeCloseTo(0.8, 2);
		await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

		await pickSpeed(page, controls, '0.5×');
		await controls.getByRole('button', { name: 'Play', exact: true }).click();
		const playing = await playbackOf(recording);
		rewrite();
		await expect
			.poll(async () => (await playbackOf(recording)).src, { timeout: 20_000 })
			.not.toBe(playing.src);
		await expect(controls.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
		await expect(controls.getByRole('button', { name: /^Playback speed/u })).toHaveText('0.5×');
		await expect
			.poll(() => recording.evaluate((video) => Reflect.get(video, 'playbackRate')))
			.toBe(0.5);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a recording hands its moment, sound and speed to the gallery and takes them back when it minimizes', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-recording-handoff',
			[
				'![The toast entrance](.context/after.mp4)',
				'',
				'Outcome: The toast slides in.',
				'Needs: nothing',
			].join('\n'),
			['after.mp4'],
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const recording = offer.getByLabel('The toast entrance', { exact: true });
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		const enlarged = gallery.getByLabel('The toast entrance', { exact: true });
		const galleryControls = gallery.getByRole('group', { name: 'Video controls' });
		const stateOf = (video: Locator) =>
			video.evaluate((element) => ({
				paused: Boolean(Reflect.get(element, 'paused')),
				muted: Boolean(Reflect.get(element, 'muted')),
				speed: Number(Reflect.get(element, 'playbackRate')),
			}));
		await expect
			.poll(async () => (await playbackOf(recording)).at, { timeout: 30_000 })
			.toBeGreaterThan(0);

		await controls.getByRole('button', { name: 'Unmute' }).click();
		await pickSpeed(page, controls, '0.5×');
		await controls.getByRole('button', { name: 'Maximize' }).click();
		await expect(enlarged).toBeVisible({ timeout: 20_000 });
		await expect.poll(() => stateOf(enlarged)).toEqual({ paused: false, muted: false, speed: 0.5 });
		await expect.poll(async () => (await stateOf(recording)).paused).toBe(true);

		await galleryControls.getByRole('button', { name: 'Pause', exact: true }).click();
		await galleryControls.getByRole('slider', { name: 'Scrub the recording' }).fill('1.2');
		await expect.poll(async () => (await playbackOf(enlarged)).at).toBeCloseTo(1.2, 2);
		await page.keyboard.press('Escape');
		await expect(gallery).toBeHidden();
		await expect.poll(async () => (await playbackOf(recording)).at).toBeCloseTo(1.2, 2);
		await expect.poll(() => stateOf(recording)).toEqual({ paused: true, muted: false, speed: 0.5 });

		await controls.getByRole('slider', { name: 'Scrub the recording' }).fill('0.4');
		await controls.getByRole('button', { name: 'Maximize' }).click();
		await expect(enlarged).toBeVisible({ timeout: 20_000 });
		await expect.poll(async () => (await playbackOf(enlarged)).at).toBeCloseTo(0.4, 2);
		await expect(galleryControls.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		await galleryControls.getByRole('button', { name: 'Play', exact: true }).click();
		await galleryControls.getByRole('button', { name: 'Minimize' }).click();
		await expect(gallery).toBeHidden();
		await expect.poll(async () => (await stateOf(recording)).paused).toBe(false);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('sound and speed set on one recording carry to every recording, and stay after a reload', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-shared-sound',
			[
				'![Variant A: Quick - the fast entrance](.context/after.mp4)',
				'![Variant B: Gentle - the slow entrance](.context/before.mp4)',
				'',
				'Outcome: Two toast entrances.',
				'Needs: Pick a direction',
			].join('\n'),
			['after.mp4', 'before.mp4'],
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const soundOf = (video: Locator) =>
			video.evaluate((element) => ({
				muted: Boolean(Reflect.get(element, 'muted')),
				volume: Number(Reflect.get(element, 'volume')),
				speed: Number(Reflect.get(element, 'playbackRate')),
			}));
		const quick = offer.getByLabel('Variant A · Quick', { exact: true });
		await expect
			.poll(async () => (await playbackOf(quick)).at, { timeout: 30_000 })
			.toBeGreaterThan(0);
		await controls.getByRole('button', { name: 'Unmute' }).click();
		await controls.getByRole('slider', { name: 'Volume' }).fill('0.4');
		await pickSpeed(page, controls, '0.5×');
		await expect.poll(() => soundOf(quick)).toEqual({ muted: false, volume: 0.4, speed: 0.5 });

		const variantB = offer.getByRole('tab', { name: /^Variant B · Gentle/u });
		const variantA = offer.getByRole('tab', { name: /^Variant A · Quick/u });
		const gentle = offer.getByLabel('Variant B · Gentle', { exact: true });
		await variantB.click();
		await expect
			.poll(async () => (await playbackOf(gentle)).at, { timeout: 20_000 })
			.toBeGreaterThan(0);
		await expect
			.poll(() => soundOf(gentle), {
				message: 'a variant you switch to plays with the shared sound',
			})
			.toEqual({ muted: false, volume: 0.4, speed: 0.5 });
		await expect(controls.getByRole('button', { name: 'Mute' })).toBeVisible();
		await expect(controls.getByRole('button', { name: /^Playback speed/u })).toHaveText('0.5×');

		await variantA.click();
		await expect
			.poll(() => gentle.evaluate((video) => Boolean(Reflect.get(video, 'paused'))))
			.toBe(true);
		await gentle.evaluate((video) => Reflect.set(video, 'currentTime', 1));
		await expect.poll(async () => (await playbackOf(gentle)).at).toBeGreaterThanOrEqual(1);
		await variantB.click();
		await expect
			.poll(async () => (await playbackOf(gentle)).at, {
				message: 'a variant you switch back to starts from the beginning',
				timeout: 1_000,
			})
			.toBeLessThan(0.5);
		await expect.poll(() => soundOf(gentle)).toEqual({ muted: false, volume: 0.4, speed: 0.5 });

		await page.reload();
		const again = page
			.getByRole('article', { name: 'Turn result' })
			.first()
			.getByLabel('Variant A · Quick', { exact: true });
		await expect
			.poll(async () => (await playbackOf(again)).at, { timeout: 30_000 })
			.toBeGreaterThan(0);
		await expect.poll(() => soundOf(again)).toEqual({ muted: true, volume: 0.4, speed: 0.5 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

const WALKTHROUGH_REPORT = [
	'![The settings walkthrough](.context/walkthrough.mp4)',
	'',
	'Outcome: The theme saves.',
	'Needs: nothing',
].join('\n');

const LONG_CHAPTERS_VTT = [
	'WEBVTT',
	'',
	'00:00.000 --> 00:12.000',
	'Go',
	'',
	'00:12.000 --> 00:40.000',
	'Open the settings, pick a theme for the editor and save it',
].join('\n');

test('the controls keep their place when a long chapter title or the volume slider fills the row', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		await seedReport(
			page,
			app.root,
			'report-recording-long-chapter',
			WALKTHROUGH_REPORT,
			['walkthrough.mp4'],
			{ 'walkthrough.vtt': LONG_CHAPTERS_VTT },
		);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const recording = offer.getByLabel('The settings walkthrough', { exact: true });
		const player = offer.getByTestId('video-player');
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const scrubber = controls.getByRole('slider', { name: 'Scrub the recording' });
		const chaptersButton = controls.getByRole('button', { name: 'Chapters' });
		const width = async (locator: Locator) => (await locator.boundingBox())?.width ?? 0;
		const top = async (locator: Locator) => (await locator.boundingBox())?.y ?? 0;
		const resize = (to: number): Promise<void> =>
			electronApp.evaluate(
				({ BrowserWindow }, to) => BrowserWindow.getAllWindows()[0]?.setContentSize(to, 800),
				to,
			);
		await expect
			.poll(async () => (await playbackOf(recording)).at, { timeout: 30_000 })
			.toBeGreaterThan(0);
		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await resize(900);
		await expect.poll(() => width(player)).toBeGreaterThan(0);
		await resize(900 - ((await width(player)) - 480));
		await expect.poll(() => width(player)).toBeGreaterThanOrEqual(448);
		await expect.poll(() => width(player)).toBeLessThanOrEqual(536);

		await scrubber.fill('0');
		await expect(chaptersButton).toHaveText('Go');
		const settled = await top(scrubber);
		await scrubber.fill('12');
		await expect(chaptersButton).toContainText('Open the settings');
		expect(await top(scrubber)).toBe(settled);

		await controls.getByRole('button', { name: /^(Mute|Unmute)$/u }).hover();
		await expect(controls.getByRole('slider', { name: 'Volume' })).toBeInViewport();
		expect(await top(scrubber)).toBe(settled);
	} finally {
		await app.close();
	}
});

test('a recording with a chapters file splits its timeline, names the chapter under the pointer, and takes the player keys', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(page, app.root, 'report-recording-chapters', WALKTHROUGH_REPORT, [
			'walkthrough.mp4',
			'walkthrough.vtt',
		]);
		const offer = page.getByRole('article', { name: 'Turn result' }).first();
		const recording = offer.getByLabel('The settings walkthrough', { exact: true });
		const controls = offer.getByRole('group', { name: 'Video controls' });
		const scrubber = controls.getByRole('slider', { name: 'Scrub the recording' });
		const at = async () => (await playbackOf(recording)).at;
		const property = (name: string) =>
			recording.evaluate((video, key) => Reflect.get(video, key), name);
		await expect.poll(at, { timeout: 30_000 }).toBeGreaterThan(0);
		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await scrubber.fill('0');
		await expect(scrubber).toHaveAttribute('aria-valuetext', '0:00 of 0:40, Open the settings');

		await controls.getByRole('button', { name: 'Chapters' }).click();
		const chapters = page.getByRole('menuitemradio');
		await expect(chapters).toHaveText([/Open the settings/u, /Pick a theme/u, /Save & reload/u]);
		await chapters.filter({ hasText: 'Pick a theme' }).click();
		await expect.poll(at).toBeCloseTo(12, 1);
		await expect(scrubber).toHaveAttribute('aria-valuetext', '0:12 of 0:40, Pick a theme');

		const rail = await scrubber.boundingBox();
		if (!rail) throw new Error('the timeline is not on screen');
		await page.mouse.move(rail.x + rail.width * 0.8, rail.y + rail.height / 2);
		const preview = offer.getByTestId('media-timeline-preview');
		await expect(preview).toHaveAttribute('data-shown', 'true');
		await expect(preview).toContainText('Save & reload');

		await scrubber.focus();
		await page.keyboard.press('Alt+ArrowRight');
		await expect.poll(at).toBeCloseTo(25, 1);
		await expect(offer.getByTestId('video-notice')).toHaveText('Save & reload');
		await page.keyboard.press('Alt+ArrowLeft');
		await expect.poll(at).toBeCloseTo(12, 1);
		await page.keyboard.press('ArrowRight');
		await expect(offer.getByTestId('video-skip')).toHaveText('1 second');
		await expect.poll(at).toBeCloseTo(13, 1);
		await page.keyboard.press('l');
		await expect(offer.getByTestId('video-skip')).toHaveText('11 seconds');
		await expect.poll(at).toBeCloseTo(23, 1);
		await page.keyboard.press('j');
		await expect.poll(at).toBeCloseTo(13, 1);
		await page.keyboard.press('Home');
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		await expect.poll(at).toBeCloseTo(2, 1);
		for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('ArrowLeft');
		await page.keyboard.up('ArrowLeft');
		await expect(
			offer.getByTestId('video-skip'),
			'a held arrow stacks a second per repeat and stops counting at the start',
		).toHaveText('2 seconds');
		await expect.poll(at).toBe(0);
		await page.keyboard.press('j');
		await expect.poll(at).toBe(0);
		await page.keyboard.press('l');
		await expect.poll(at).toBeCloseTo(10, 1);
		await page.keyboard.press('5');
		await expect.poll(at).toBeCloseTo(20, 1);
		await page.keyboard.press('.');
		await expect.poll(at).toBeCloseTo(20 + 1 / 60, 2);
		await page.keyboard.press('Home');
		await expect.poll(at).toBe(0);

		await page.keyboard.press('ArrowUp');
		await expect(offer.getByTestId('video-notice')).toHaveText('100%');
		await expect.poll(() => property('muted')).toBe(false);
		await page.keyboard.press('ArrowDown');
		await expect.poll(() => property('volume')).toBe(0.95);
		await page.keyboard.press('m');
		await expect(offer.getByTestId('video-notice')).toHaveText('Muted');
		await page.keyboard.press('>');
		await expect(offer.getByTestId('video-notice')).toHaveText('1.25×');
		await expect.poll(() => property('playbackRate')).toBe(1.25);
		await page.keyboard.press('<');
		await expect.poll(() => property('playbackRate')).toBe(1);

		await page.keyboard.down('Space');
		await expect(offer.getByTestId('video-boost')).toBeVisible();
		await expect.poll(() => property('playbackRate')).toBe(2);
		await expect.poll(() => property('paused')).toBe(false);
		await page.keyboard.up('Space');
		await expect.poll(() => property('playbackRate')).toBe(1);
		await expect.poll(() => property('paused')).toBe(true);
		await page.keyboard.press('k');
		await expect.poll(() => property('paused')).toBe(false);
		await page.keyboard.press('Space');
		await expect.poll(() => property('paused')).toBe(true);

		await page.keyboard.press('?');
		const sheet = offer.getByRole('region', { name: 'Keyboard shortcuts' });
		await expect(sheet).toBeVisible();
		await expect(sheet.getByText('Skip a chapter')).toBeVisible();
		await expect(sheet.getByText('Louder or quieter')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(recording).toBeVisible();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a long recording starts where you left it after a reload, and a double-click maximizes and minimizes it', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(page, app.root, 'report-recording-resume', WALKTHROUGH_REPORT, [
			'walkthrough.mp4',
		]);
		const offer = () => page.getByRole('article', { name: 'Turn result' }).first();
		const recording = () => offer().getByLabel('The settings walkthrough', { exact: true });
		const at = async () => (await playbackOf(recording())).at;
		const controls = offer().getByRole('group', { name: 'Video controls' });
		await expect.poll(at, { timeout: 30_000 }).toBeGreaterThan(0);
		await expect(controls.getByRole('button', { name: 'Chapters' })).toHaveCount(0);
		await expect(offer().getByTestId('media-timeline-segment')).toHaveCount(2);
		await controls.getByRole('button', { name: 'Pause', exact: true }).click();
		await controls.getByRole('slider', { name: 'Scrub the recording' }).fill('20');
		await expect.poll(at).toBeCloseTo(20, 1);

		await page.reload();
		await expect.poll(at, { timeout: 30_000 }).toBeGreaterThanOrEqual(20);
		expect(await at()).toBeLessThan(30);

		const gallery = page.getByRole('dialog', { name: 'Image gallery' });
		await offer()
			.getByRole('button', { name: /^(Play|Pause) The settings walkthrough$/u })
			.dblclick();
		await expect(gallery).toBeVisible({ timeout: 20_000 });
		const enlarged = gallery.getByLabel('The settings walkthrough', { exact: true });
		await expect
			.poll(async () => (await playbackOf(enlarged)).at, { timeout: 20_000 })
			.toBeGreaterThanOrEqual(20);
		await gallery
			.getByRole('button', { name: /^(Play|Pause) The settings walkthrough$/u })
			.dblclick();
		await expect(gallery).toBeHidden();
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a report puts every picture in one frame, and a lone prototype there shows as its live page', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-lone-page',
			[
				'![Before: pricing page](.context/before.png)',
				'![After: pricing page](.context/after.png)',
				'![Variant A: Live - the page itself](.context/variant-live.html)',
				'',
				'- Changed: the Pro button is solid.',
				'',
				'Outcome: The pricing hero has a live prototype.',
				'Needs: your go-ahead to build the hero from this prototype',
			].join('\n'),
			['before.png', 'after.png', 'variant-live.html', 'variant-live.css'],
		);
		const card = page.getByRole('article', { name: 'Turn result' });
		const media = card.getByRole('tablist', { name: 'Report media' });
		await expect(media.getByRole('tab')).toHaveCount(2, { timeout: 30_000 });
		await expect(media.getByRole('tab', { name: 'Before and after' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(card.getByRole('group', { name: 'Before and after' })).toBeVisible();
		await media.getByRole('tab', { name: 'Live - the page itself' }).click();
		await expect(card.getByRole('group', { name: 'Before and after' })).toBeHidden();
		const live = card.locator('iframe[title="Live - the page itself"]:not([inert])').contentFrame();
		await expect(live.getByRole('heading', { name: 'Pricing that moves' })).toBeVisible({
			timeout: 20_000,
		});
		await expect(card.getByRole('img', { name: /Variant A/u })).toHaveCount(0);
		await untilStill(page);
		await captureFlow(app, 'report-lone-page');
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a page that scrolls itself into place on load leaves the chat at its bottom', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-page-scroll',
			[
				'![Variant A: Plans - the page opens on its plans](.context/plans.html)',
				'',
				...Array.from({ length: 40 }, (_, line) => `- Changed: pricing line ${line + 1}.`),
				'',
				'Outcome: The pricing page opens on its plans.',
				'Needs: nothing',
			].join('\n'),
			[],
			{
				'plans.html': [
					'<!doctype html>',
					'<html lang="en"><head><meta charset="utf-8" /><title>Plans</title></head><body>',
					'<h1>Pricing</h1><div style="height: 3000px"></div><h2 id="plans">Plans</h2>',
					"<script>document.getElementById('plans').scrollIntoView({ block: 'start' })</script>",
					'</body></html>',
				].join('\n'),
			},
		);
		const plans = page
			.getByRole('article', { name: 'Turn result' })
			.locator('iframe:not([inert])')
			.contentFrame();
		await expect(plans.getByRole('heading', { name: 'Plans' })).toBeAttached({ timeout: 30_000 });
		await expect
			.poll(() => plans.locator('body').evaluate((body) => body.ownerDocument.defaultView?.scrollY))
			.toBeGreaterThan(2000);
		await untilStill(page);
		const scroller = page.getByTestId('chat-message-scroller');
		expect(
			await scroller.evaluate((element) =>
				Math.round(element.scrollHeight - element.clientHeight - element.scrollTop),
			),
			'px the page pulled the chat above its bottom',
		).toBeLessThanOrEqual(1);
		await expect(page.getByTestId('chat-message-viewport')).toHaveAttribute(
			'data-scroll-follow',
			'bottom',
		);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a report picture that is gone from the worktree says so instead of showing a broken image', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await seedReport(
			page,
			app.root,
			'report-gone-picture',
			[
				'![Milestone badge above the peeking card](.context/badge-crop.png)',
				'',
				'Outcome: The badge is rebuilt.',
				'Needs: nothing',
			].join('\n'),
			[],
		);
		const picture = page
			.getByRole('article', { name: 'Turn result' })
			.getByRole('img', { name: 'Milestone badge above the peeking card' });
		await expect(picture).toContainText('Picture not found', { timeout: 30_000 });
		await expect(picture).toContainText('.context/badge-crop.png');
		expect(app.pageErrors).toEqual([]);
		expect(app.consoleErrors.filter((error) => !error.includes('status of 404'))).toEqual([]);
	} finally {
		await app.close();
	}
});

test('a next step ships as the next prompt, ships in a forked chat with ⌘, or is noted', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const { workstreamId } = await seedReport(
			page,
			app.root,
			'report-next',
			[
				'- Changed: the dark mode toggle lives in Settings.',
				'- Next: Refresh the screenshot on the Appearance docs page',
				'- Next: Add the toggle to the onboarding tour',
				'- Next: Mention the toggle in the changelog',
				'',
				'Outcome: The dark mode toggle lives in Settings.',
				'Needs: nothing',
			].join('\n'),
			[],
		);
		const card = page.getByRole('article', { name: 'Turn result' });
		const steps = card.getByRole('region', { name: 'Next steps' });
		await expect(steps).toBeVisible({ timeout: 30_000 });
		await expect(card.getByRole('img', { name: 'Done' })).toBeVisible();
		await expect(steps.getByRole('button', { name: 'Ship', exact: true })).toHaveCount(3);
		await captureFlow(app, 'report-next-steps');
		const parent = currentSessionId(page);
		if (!parent) throw new Error('the report chat did not commit a session id');

		await page.keyboard.down('Meta');
		const forks = steps.getByRole('button', { name: 'Slice, fork, ship' });
		await expect(forks).toHaveCount(3);
		await captureFlow(app, 'report-next-steps-command');
		await forks.last().click({ modifiers: ['Meta'] });
		await page.keyboard.up('Meta');
		await expect(steps).toContainText('Shipped in a new chat');
		await expect(steps.getByRole('button', { name: 'Ship', exact: true })).toHaveCount(2);
		expect(currentSessionId(page)).toBe(parent);
		const forkedPrompt = async (): Promise<Record<string, unknown> | null> => {
			for (const session of await listSessions(page, workstreamId)) {
				if (session.id === parent) continue;
				const prompt = (await listEvents(page, session.id)).find(
					(entry) => entry.event.type === 'user.message',
				)?.event;
				if (prompt) return prompt;
			}
			return null;
		};
		await expect.poll(forkedPrompt, { timeout: 30_000 }).toEqual(
			expect.objectContaining({
				text: expect.stringContaining('Mention the toggle in the changelog'),
				attachments: [
					expect.objectContaining({ displayName: expect.stringMatching(/^Transcript of /u) }),
				],
			}),
		);

		await steps.getByRole('button', { name: 'Note it' }).last().click();
		await expect(steps).toContainText('In the scratchpad');
		await expect(page.getByText('Added to the scratchpad')).toBeVisible();
		const repository = page
			.getByRole('navigation', { name: 'Connected repositories' })
			.getByRole('link', { name: 'Open report-next' });
		await repository.hover();
		const repositoryCard = page.getByTestId('sidebar-repository-card');
		await expect(
			repositoryCard.getByRole('textbox', { name: 'Scratchpad for report-next' }),
		).toContainText('Add the toggle to the onboarding tour');
		await page.mouse.move(0, 0);
		await expect(repositoryCard).toHaveCount(0);

		await steps.getByRole('button', { name: 'Ship', exact: true }).first().click();
		await expect(steps).toContainText('Sent');
		await expect(
			page
				.getByTestId('chat-message-bubble-user')
				.filter({ hasText: 'Refresh the screenshot on the Appearance docs page' }),
		).toBeVisible({ timeout: 30_000 });
		await expect(
			page.getByTestId('chat-message-bubble').filter({ hasText: 'Hello from the fake bridge' }),
			'the sent step runs to its reply before the app quits',
		).toHaveCount(2, { timeout: 30_000 });
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a next step stays on one line and a tooltip shows the text that is cut off', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const shortStep = 'Add the toggle to the onboarding tour';
		const longStep =
			'Refresh every screenshot on the Appearance docs page so the dark mode toggle, the theme picker and the contrast notes all match the build that ships this week';
		await seedReport(
			page,
			app.root,
			'report-next-long',
			[
				`- Next: ${shortStep}`,
				`- Next: ${longStep}`,
				'',
				'Outcome: The dark mode toggle lives in Settings.',
				'Needs: nothing',
			].join('\n'),
			[],
		);
		const steps = page
			.getByRole('article', { name: 'Turn result' })
			.getByRole('region', { name: 'Next steps' });
		await expect(steps).toBeVisible({ timeout: 30_000 });
		const stepText = (text: string): Locator =>
			steps.getByTestId('next-step-text').filter({ hasText: text });

		await stepText(longStep).hover();
		const tooltip = page.getByRole('tooltip');
		await expect(tooltip).toHaveText(/^….+ships this week$/u);
		const remainder = ((await tooltip.textContent()) ?? '').slice(1);
		expect(longStep.endsWith(remainder), 'the tooltip carries the end of the step').toBe(true);
		expect(remainder, 'the tooltip leaves out what is on screen').not.toContain(
			'Refresh every screenshot',
		);
		await captureFlow(app, 'report-next-step-truncated');
		await stepText(shortStep).hover();
		await expect(page.getByRole('tooltip')).toHaveCount(0);
		const heights = await steps
			.getByTestId('next-step-text')
			.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
		expect(new Set(heights).size, 'a long step takes the height of a short one').toBe(1);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
