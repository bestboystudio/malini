import { createServer } from 'node:http';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openSettingsFromMenu,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

const WEB_HOST = 'web.example';
const IMAGE_HOST = 'images.example';
const IVORY = 'rgb(250, 249, 245)';

const LOGO = (ink: string): string =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect y="10" width="100" height="20" fill="${ink}"/></svg>`;

const IMAGES: Readonly<Record<string, string>> = {
	'/dark-logo.svg': LOGO('#222'),
	'/light-logo.svg': LOGO('#eee'),
};

const PAGES: Readonly<Record<string, string>> = {
	'/': `<!doctype html><title>Ivory page</title>
		<style>
			body { background: #faf9f5; color: #000; }
			.icon { display: inline-block; width: 24px; height: 24px; mask-image: url(/dark-logo.svg); }
			.icon { background-color: #202122; }
		</style>
		<h1>Ivory page</h1><p>Plain text and <a href="/">a link</a>.</p>
		<span class="icon" role="img" aria-label="Menu"></span>
		<img alt="Dark logo" src="/dark-logo.svg">
		<img alt="Light logo" src="/light-logo.svg">
		<img alt="Dark logo elsewhere" src="//${IMAGE_HOST}:PORT/dark-logo.svg">`,
	'/own-dark': `<!doctype html><title>Own dark page</title>
		<style>
			body { background: #fff; color: #000; }
			@media (prefers-color-scheme: dark) {
				:root { color-scheme: dark; }
				body { background: #111; color: #eee; }
			}
		</style>
		<h1>Own dark page</h1>`,
	'/local': `<!doctype html><title>Local page</title>
		<style>body { background: #fff; color: #000; }</style>
		<h1>Local page</h1>`,
};

type Rgb = readonly [number, number, number];

async function openTab(page: Page, url: string): Promise<void> {
	await page.getByRole('button', { name: 'Open inspector panel' }).click();
	await page.getByRole('menuitem', { name: 'Browser', exact: true }).click();
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await address.fill(url);
	await address.press('Enter');
}

async function chooseDarkMalini(page: Page): Promise<void> {
	await openSettingsFromMenu(page);
	await page
		.getByRole('navigation', { name: 'Settings' })
		.getByRole('link', { name: 'Appearance' })
		.click();
	await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();
}

function pageColors(
	electronApp: ElectronApplication,
	url: string,
): Promise<{ background: string; text: string } | null> {
	return electronApp.evaluate(async ({ webContents }, url) => {
		const contents = webContents.getAllWebContents().find((page) => page.getURL() === url);
		if (!contents) return null;
		return (await contents.executeJavaScript(
			`(() => { const style = getComputedStyle(document.body); return { background: style.backgroundColor, text: style.color }; })()`,
		)) as { background: string; text: string };
	}, url);
}

async function malinisToken(page: Page, name: string): Promise<Rgb> {
	return rgb(
		await page.evaluate(`(() => {
			const pixel = new OffscreenCanvas(1, 1).getContext('2d');
			pixel.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim();
			pixel.fillRect(0, 0, 1, 1);
			const [red, green, blue] = pixel.getImageData(0, 0, 1, 1).data;
			return \`rgb(\${red}, \${green}, \${blue})\`;
		})()`),
	);
}

function inPage(electronApp: ElectronApplication, url: string, script: string): Promise<unknown> {
	return electronApp.evaluate(
		({ webContents }, [url, script]) =>
			webContents
				.getAllWebContents()
				.find((page) => page.getURL() === url)
				?.executeJavaScript(script),
		[url, script] as const,
	);
}

function invertedImages(electronApp: ElectronApplication, url: string): Promise<unknown> {
	return inPage(
		electronApp,
		url,
		`Object.fromEntries([...document.images].map((image) => [image.alt, getComputedStyle(image).filter.includes('invert')]))`,
	);
}

function iconInk(electronApp: ElectronApplication, url: string): Promise<unknown> {
	return inPage(
		electronApp,
		url,
		`getComputedStyle(document.querySelector('.icon')).backgroundColor`,
	);
}

function rgb(css: unknown): Rgb {
	if (typeof css !== 'string') return [NaN, NaN, NaN];
	const [red = NaN, green = NaN, blue = NaN] = (css.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
	return [red, green, blue];
}

function distance(left: Rgb, right: Rgb): number {
	return Math.max(...left.map((channel, index) => Math.abs(channel - (right[index] ?? NaN))));
}

test('web pages take Malini’s dark colors, pages with their own dark theme and local addresses keep theirs, and the switch holds per site across a restart', async () => {
	test.setTimeout(180_000);
	let port = 0;
	const server = createServer((request, response) => {
		const image = IMAGES[request.url ?? '/'];
		const page = PAGES[request.url ?? '/'] ?? PAGES['/'] ?? '';
		response.writeHead(200, { 'content-type': image ? 'image/svg+xml' : 'text/html' });
		response.end(image ?? page.replace('PORT', String(port)));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	port = typeof address === 'object' && address ? address.port : 0;
	const white = `http://${WEB_HOST}:${port}/`;
	const ownDark = `http://${WEB_HOST}:${port}/own-dark`;
	const local = `http://127.0.0.1:${port}/local`;
	const first = await launchMalini({ hosts: [WEB_HOST, IMAGE_HOST] });
	let workstreamId = '';
	try {
		const { page, electronApp } = first;
		const source = await createSourceRepo(first.root);
		({ workstreamId } = await seedWorkstream(page, source, 'e2e-dark-pages-ws', 'Night reading'));
		await openWorkstream(page, workstreamId);
		await showInspector(page);
		await chooseDarkMalini(page);
		const surface = await malinisToken(page, '--color-surface-100');
		const text = await malinisToken(page, '--color-fg-default');
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const darkPages = page.getByRole('button', { name: 'Dark pages', exact: true });

		await openTab(page, white);
		await expect(inspector.getByRole('tab', { name: 'Ivory page', selected: true })).toBeVisible();
		await expect
			.poll(async () => distance(rgb((await pageColors(electronApp, white))?.background), surface))
			.toBeLessThanOrEqual(6);
		expect(distance(rgb((await pageColors(electronApp, white))?.text), text)).toBeLessThanOrEqual(
			3,
		);
		await expect(darkPages).toHaveAttribute('aria-pressed', 'true');
		await expect
			.poll(() => invertedImages(electronApp, white))
			.toEqual({ 'Dark logo': true, 'Light logo': false, 'Dark logo elsewhere': true });
		await expect
			.poll(async () => distance(rgb(await iconInk(electronApp, white)), text))
			.toBeLessThanOrEqual(3);
		const pick = page.getByRole('button', { name: 'Pick an element' });
		await pick.click();
		await expect
			.poll(() => inPage(electronApp, white, `Boolean(document.querySelector('malini-picker'))`))
			.toBe(true);
		await inPage(
			electronApp,
			white,
			`document.body.insertAdjacentHTML('beforeend', '<p id="later" style="color: #000">Later</p>')`,
		);
		await expect
			.poll(() => inPage(electronApp, white, `getComputedStyle(later).color`))
			.not.toBe('rgb(0, 0, 0)');
		expect(
			await inPage(
				electronApp,
				white,
				`(({ shadowRoot }) => [shadowRoot.adoptedStyleSheets.length, shadowRoot.querySelectorAll('style').length])(document.querySelector('malini-picker'))`,
			),
		).toEqual([1, 0]);
		await pick.click();

		await openTab(page, ownDark);
		await expect(
			inspector.getByRole('tab', { name: 'Own dark page', selected: true }),
		).toBeVisible();
		await expect
			.poll(() => pageColors(electronApp, ownDark))
			.toEqual({ background: 'rgb(17, 17, 17)', text: 'rgb(238, 238, 238)' });

		await openTab(page, local);
		await expect(inspector.getByRole('tab', { name: 'Local page', selected: true })).toBeVisible();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'false');
		await expect
			.poll(() => pageColors(electronApp, local))
			.toEqual({ background: 'rgb(255, 255, 255)', text: 'rgb(0, 0, 0)' });

		await inspector.getByRole('tab', { name: 'Ivory page' }).click();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'true');
		await darkPages.click();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(async () => (await pageColors(electronApp, white))?.background).toBe(IVORY);
		expect(await invertedImages(electronApp, white)).toEqual({
			'Dark logo': false,
			'Light logo': false,
			'Dark logo elsewhere': false,
		});
		expect(await iconInk(electronApp, white)).toBe('rgb(32, 33, 34)');
		await page.getByRole('button', { name: 'Reload' }).click();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(async () => (await pageColors(electronApp, white))?.background).toBe(IVORY);
		expectCleanConsole(first);
		await first.quit();
	} catch (error) {
		await first.close();
		server.close();
		throw error;
	}

	const app = await launchMalini({ profile: first.root, hosts: [WEB_HOST, IMAGE_HOST] });
	try {
		const { page, electronApp } = app;
		await openWorkstream(page, workstreamId);
		const inspector = page.getByRole('region', { name: 'Inspector' });
		const darkPages = page.getByRole('button', { name: 'Dark pages', exact: true });
		await inspector.getByRole('tab', { name: 'Ivory page' }).click();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(async () => (await pageColors(electronApp, white))?.background).toBe(IVORY);
		const surface = await malinisToken(page, '--color-surface-100');
		await darkPages.click();
		await expect(darkPages).toHaveAttribute('aria-pressed', 'true');
		await expect
			.poll(async () => distance(rgb((await pageColors(electronApp, white))?.background), surface))
			.toBeLessThanOrEqual(6);
		expectCleanConsole(app);
	} finally {
		await app.close();
		server.close();
	}
});
