import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { BRIDGE_AGENT_ATTACHMENTS_PATH } from '../../src/contract/protocol-contract.generated';
import {
	captureFlow,
	createSourceRepo,
	currentSessionId,
	expectAssistantReply,
	expectCleanConsole,
	fileExists,
	launchMalini,
	listEvents,
	openWorkstream,
	seedWorkstream,
	sendPrompt,
	showInspector,
	type LaunchedApp,
} from './harness';

const NOTES = 'notes.txt';

async function openSeededWorkstream(app: LaunchedApp, workstreamId: string): Promise<string> {
	const source = await createSourceRepo(app.root);
	const seeded = await seedWorkstream(app.page, source, workstreamId, 'Attachments workstream');
	await openWorkstream(app.page, seeded.workstreamId);
	await expect(app.page.getByTestId('extension-inspector-shell')).toHaveAttribute(
		'data-workstream-ready',
		'true',
		{ timeout: 20_000 },
	);
	return seeded.worktree;
}

function composer(page: Page): Locator {
	return page.getByTestId('chat-composer-input');
}

async function pasteNotes(
	page: Page,
	worktree: string,
): Promise<{ chip: Locator; staged: string }> {
	const input = composer(page);
	await input.click();
	await page.evaluate(`(() => {
		const data = new DataTransfer();
		data.items.add(new File(['notes for the agent\\n'], ${JSON.stringify(NOTES)}, { type: 'text/plain' }));
		document
			.querySelector('[data-testid="chat-composer-input"]')
			.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
	})()`);
	const chip = input.getByLabel(`Attached file: ${NOTES}`);
	await expect(chip).toBeVisible({ timeout: 20_000 });
	const stagedId = await chip.getAttribute('data-inline-attachment');
	return { chip, staged: join(worktree, BRIDGE_AGENT_ATTACHMENTS_PATH, stagedId ?? '') };
}

function tabRow(page: Page): Locator {
	return page.getByTestId('chat-agent-tabs');
}

async function expectNotesPreviewed(page: Page): Promise<void> {
	await expect(tabRow(page).getByRole('tab', { name: NOTES, exact: true })).toHaveAttribute(
		'aria-selected',
		'true',
		{ timeout: 20_000 },
	);
	await expect(page.getByRole('tabpanel', { name: NOTES })).toContainText('notes for the agent', {
		timeout: 20_000,
	});
}

async function sentPrompt(page: Page): Promise<Record<string, unknown> | undefined> {
	await expect.poll(() => currentSessionId(page), { timeout: 30_000 }).not.toBeNull();
	const events = await listEvents(page, currentSessionId(page) ?? '');
	return events.filter((entry) => entry.event.type === 'user.message').at(-1)?.event;
}

test('clicking a file chip previews the file, before and after sending, and keeps it attached', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const worktree = await openSeededWorkstream(app, 'e2e-chip-click-ws');
		await showInspector(page);
		await expect(page.getByRole('treeitem', { name: 'Open seed.txt' })).toBeVisible({
			timeout: 20_000,
		});
		const { chip } = await pasteNotes(page, worktree);

		await chip.click();
		await expectNotesPreviewed(page);
		await page.mouse.move(0, 0);
		await captureFlow(app, 'attachment-preview-from-composer');

		await tabRow(page).getByRole('tab', { name: 'New chat', exact: true }).click();
		await expect(chip).toBeVisible();
		await composer(page).focus();
		await page.keyboard.type(' Read the notes');
		await expect(chip).toBeVisible();
		await page.getByTestId('chat-composer-submit').click();
		await expectAssistantReply(page);

		const prompt = await sentPrompt(page);
		expect(String(prompt?.['text'])).toMatch(/^\[\[attachment:att-[0-9a-f]+\]\]\s+Read the notes/u);
		expect(prompt?.['attachments']).toEqual([
			expect.objectContaining({ displayName: NOTES, mediaType: 'text/plain' }),
		]);

		await page.getByRole('button', { name: `Open file ${NOTES}` }).click();
		await expectNotesPreviewed(page);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a file chip removed with Backspace and brought back with undo still sends its file', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const worktree = await openSeededWorkstream(app, 'e2e-chip-undo-ws');
		const { chip, staged } = await pasteNotes(page, worktree);

		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('Backspace');
		await expect(chip).toHaveCount(0);
		await page.keyboard.press('ControlOrMeta+z');
		await expect(chip).toBeVisible();
		expect(fileExists(staged)).toBe(true);

		await sendPrompt(page, 'Read the notes');
		await expectAssistantReply(page);
		const prompt = await sentPrompt(page);
		expect(prompt?.['attachments']).toEqual([
			expect.objectContaining({ displayName: NOTES, mediaType: 'text/plain' }),
		]);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a removed file chip stays gone, and its file is released once the prompt is sent', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const worktree = await openSeededWorkstream(app, 'e2e-chip-remove-ws');
		const { chip, staged } = await pasteNotes(page, worktree);

		await chip.hover();
		await composer(page).getByTestId('chat-composer-chip-remove').click();
		await expect(composer(page).locator('[data-prompt-chip]')).toHaveCount(0);
		await page.waitForTimeout(500);
		await expect(composer(page).locator('[data-prompt-chip]')).toHaveCount(0);
		expect(fileExists(staged)).toBe(true);

		await sendPrompt(page, 'Start over');
		await expectAssistantReply(page);
		const prompt = await sentPrompt(page);
		expect(prompt?.['text']).toBe('Start over');
		expect(prompt?.['attachments'] ?? []).toEqual([]);
		await expect.poll(() => fileExists(staged), { timeout: 10_000 }).toBe(false);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('closing a chat releases the files its draft still held', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		const worktree = await openSeededWorkstream(app, 'e2e-chip-close-ws');
		await sendPrompt(page, 'Explain login flow');
		await expectAssistantReply(page);
		const { staged } = await pasteNotes(page, worktree);

		await page.getByRole('tab', { name: /Explain login flow/u }).hover();
		await page.getByRole('button', { name: 'Close Explain login flow' }).click();
		await expect(page.getByRole('tab', { name: /Explain login flow/u })).toHaveCount(0, {
			timeout: 20_000,
		});

		await expect.poll(() => fileExists(staged), { timeout: 10_000 }).toBe(false);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});

test('a pasted gif, screen recording and dropped sound send with their media types, an oversized one is refused', async () => {
	test.setTimeout(120_000);
	const app = await launchMalini();
	try {
		const { page } = app;
		await openSeededWorkstream(app, 'e2e-chip-video-ws');
		const input = composer(page);
		await input.click();
		await page.evaluate(`(() => {
			const gif = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));
			const data = new DataTransfer();
			data.items.add(new File([gif], 'loop.gif', { type: 'image/gif' }));
			data.items.add(new File([new Uint8Array(2048)], 'Screen Recording.mov', { type: 'video/quicktime' }));
			document
				.querySelector('[data-testid="chat-composer-input"]')
				.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
		})()`);
		await expect(input.getByLabel('Attached file: loop.gif')).toBeVisible({ timeout: 20_000 });
		await expect(input.getByLabel('Attached file: Screen Recording.mov')).toBeVisible();
		await page.evaluate(`(() => {
			const input = document.querySelector('[data-testid="chat-composer-input"] [contenteditable]');
			const box = input.getBoundingClientRect();
			const data = new DataTransfer();
			data.items.add(new File([new Uint8Array(1024)], 'whoosh.mp3', { type: 'audio/mpeg' }));
			input.dispatchEvent(new DragEvent('drop', { dataTransfer: data, clientX: box.right - 4, clientY: box.top + 4, bubbles: true, cancelable: true }));
		})()`);
		await expect(input.getByLabel('Attached file: whoosh.mp3')).toBeVisible({ timeout: 20_000 });

		await page.keyboard.type(' What broke here?');
		await page.getByTestId('chat-composer-submit').click();
		await expectAssistantReply(page);
		expect((await sentPrompt(page))?.['attachments']).toEqual([
			expect.objectContaining({ displayName: 'loop.gif', mediaType: 'image/gif' }),
			expect.objectContaining({
				displayName: 'Screen Recording.mov',
				mediaType: 'video/quicktime',
			}),
			expect.objectContaining({ displayName: 'whoosh.mp3', mediaType: 'application/octet-stream' }),
		]);
		await expect(
			page.getByTestId('chat-message-attachment-chip').filter({ hasText: 'whoosh.mp3' }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Open file whoosh.mp3' })).toHaveCount(0);

		await input.click();
		await page.evaluate(`(() => {
			const data = new DataTransfer();
			data.items.add(new File([new Uint8Array(100 * 1024 * 1024 + 1)], 'huge.mp4', { type: 'video/mp4' }));
			document
				.querySelector('[data-testid="chat-composer-input"]')
				.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
		})()`);
		await expect(page.getByTestId('chat-attachment-error')).toHaveText(
			'`huge.mp4` is over the 100 MB attachment limit',
		);
		await expect(input.getByLabel('Attached file: huge.mp4')).toHaveCount(0);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
