import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const appRoot = join(root, 'apps/malini');
const contextRoot = join(root, '.context');
const { _electron: electron } = createRequire(join(appRoot, 'package.json'))('@playwright/test');
const REPAINT_MS = 300;
const BROWSER_VIEW_RADIUS = 8;

export async function launch(topic, { foreground = false, executablePath, temp } = {}) {
	const userDataDir = join(realpathSync(tmpdir()), `malini-profile-${topic}`);
	const tempDir = temp ?? join(userDataDir, 'tmp');
	mkdirSync(tempDir, { recursive: true });
	const theme = process.env.MALINI_THEME;
	const app = await electron.launch({
		...(executablePath ? { executablePath } : {}),
		args: ['.', `--user-data-dir=${userDataDir}`],
		cwd: appRoot,
		colorScheme: theme === 'light' || theme === 'dark' ? theme : null,
		env: {
			...process.env,
			MALINI_USAGE_DATA: 'off',
			MALINI_CLAUDE_UPDATES: 'off',
			MALINI_SCRATCH_ROOT: join(userDataDir, 'scratch'),
			TMPDIR: tempDir,
			...(foreground ? {} : { MALINI_BACKGROUND_WINDOW: '1' }),
		},
	});
	const page = await app.firstWindow().catch(async (error) => {
		await app.close();
		throw error;
	});
	const errors = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	page.on('pageerror', (error) => errors.push(error.message));

	async function shot(name) {
		await page.waitForFunction(() =>
			document
				.getAnimations()
				.every(
					(animation) =>
						animation.playState !== 'running' ||
						animation.timeline !== document.timeline ||
						animation.effect?.getTiming().iterations === Infinity,
				),
		);
		await app.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()[0]?.webContents.invalidate(),
		);
		await page.waitForTimeout(REPAINT_MS);
		const png = await app.evaluate(async ({ BrowserWindow, nativeImage }, radius) => {
			const window = BrowserWindow.getAllWindows()[0];
			if (!window) return null;
			const { width } = window.getContentBounds();
			const image = await window.capturePage();
			const size = image.getSize();
			const scale = size.width / width;
			const canvas = image.toBitmap();
			for (const view of window.contentView.children) {
				if (!view.getVisible() || !view.webContents) continue;
				const bounds = view.getBounds();
				const left = Math.round(bounds.x * scale);
				const top = Math.round(bounds.y * scale);
				const page = (await view.webContents.capturePage()).resize({
					width: Math.round(bounds.width * scale),
					height: Math.round(bounds.height * scale),
				});
				const { width: pageWidth, height: pageHeight } = page.getSize();
				if (left < 0 || top < 0 || pageWidth === 0) continue;
				const pixels = page.toBitmap();
				const corner = radius * scale;
				for (let y = 0; y < pageHeight && top + y < size.height; y += 1) {
					const edge = Math.min(y, pageHeight - 1 - y);
					const inset =
						edge < corner
							? Math.ceil(corner - Math.sqrt(corner ** 2 - (corner - edge - 0.5) ** 2))
							: 0;
					const end = Math.min(pageWidth - inset, size.width - left);
					if (end <= inset) continue;
					canvas.set(
						pixels.subarray((y * pageWidth + inset) * 4, (y * pageWidth + end) * 4),
						((top + y) * size.width + left + inset) * 4,
					);
				}
			}
			return nativeImage
				.createFromBitmap(canvas, size)
				.resize({ width, quality: 'best' })
				.toPNG()
				.toString('base64');
		}, BROWSER_VIEW_RADIUS);
		if (!png) throw new Error('Malini has no window to capture');
		mkdirSync(contextRoot, { recursive: true });
		const path = join(contextRoot, `${name}.png`);
		writeFileSync(path, Buffer.from(png, 'base64'));
		return path;
	}

	return { app, page, errors, shot, close: () => app.close() };
}
