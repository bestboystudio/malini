import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
	captureFlow,
	createSourceRepo,
	expectCleanConsole,
	launchMalini,
	openSettingsFromMenu,
	openWorkstream,
	seedWorkstream,
	showInspector,
} from './harness';

const SITE = 'apply.example.com';
const BROWSER_PARTITION = 'persist:malini-browser';
const FILL = 'Fill in my details';

const DETAILS: Readonly<Record<string, string>> = {
	'First name': 'Ada',
	'Last name': 'Lovelace',
	Email: 'ada@example.com',
	Phone: '+44 20 7946 0018',
	Company: 'Analytical Engines',
	Country: 'United Kingdom',
};

const FORM_STYLE = `<style>body{margin:0;padding:16px;font:16px sans-serif}input,select,button{display:block;margin:4px 0 12px;font:16px sans-serif}</style>`;

const PAGES: Readonly<Record<string, string>> = {
	'/tokens': `<!doctype html><title>Token form</title>${FORM_STYLE}
		<form action="/thanks" method="post">
			<input id="given" name="f1" autocomplete="given-name">
			<input id="family" name="f2" autocomplete="family-name">
			<input id="email" name="f3" autocomplete="email">
			<input id="phone" name="f4" autocomplete="tel">
			<input id="org" name="f5" autocomplete="organization">
			<select id="country" name="f6" autocomplete="country">
				<option value="">Choose</option><option value="FR">France</option><option value="GB">United Kingdom</option>
			</select>
			<input id="coupon" name="f7" placeholder="Coupon code">
		</form>`,
	'/labels': `<!doctype html><title>Label form</title>${FORM_STYLE}
		<form action="/thanks" method="post">
			<label for="a">First name</label><input id="a" name="a">
			<label for="b">Last name</label><input id="b" name="b">
			<label>Email address <input id="c" name="c"></label>
			<span id="phone-label">Phone number</span><input id="d" name="d" aria-labelledby="phone-label">
			<label for="e">Current employer</label><input id="e" name="e">
		</form>`,
	'/react': `<!doctype html><title>Controlled form</title>${FORM_STYLE}
		<label for="first">First name</label><input id="first">
		<output id="state">state: empty</output>
		<script>
			const input = document.getElementById('first');
			const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
			let tracked = '';
			let state = '';
			Object.defineProperty(input, 'value', {
				configurable: true,
				get() { return native.get.call(this); },
				set(next) { tracked = String(next); native.set.call(this, next); },
			});
			input.addEventListener('input', () => {
				const now = native.get.call(input);
				if (now === tracked) return;
				tracked = now;
				state = now;
				input.value = state;
				document.getElementById('state').textContent = 'state: ' + state;
			});
		</script>`,
	'/login': `<!doctype html><title>Sign in</title>${FORM_STYLE}
		<form action="/thanks" method="post">
			<label for="login-email">Email</label><input id="login-email" name="email" type="email" autocomplete="email">
			<label for="password">Password</label><input id="password" name="password" type="password">
			<button id="sign-in">Sign in</button>
		</form>`,
	'/apply': `<!doctype html><title>Apply</title>${FORM_STYLE}
		<form action="/thanks" method="post">
			<label for="apply-first">First name</label><input id="apply-first" name="first" autocomplete="given-name">
			<label for="apply-email">Email</label><input id="apply-email" name="email" autocomplete="email">
			<label for="apply-phone">Phone</label><input id="apply-phone" name="phone" autocomplete="tel">
			<button id="send">Send application</button>
		</form>`,
	'/thanks': `<!doctype html><title>Thanks</title><p>Thanks.</p>`,
};

interface Point {
	readonly x: number;
	readonly y: number;
}

interface AxNode {
	readonly role?: { readonly value?: string };
	readonly name?: { readonly value?: string };
	readonly properties?: readonly {
		readonly name: string;
		readonly value: { readonly value?: unknown };
	}[];
	readonly backendDOMNodeId?: number;
}

function serveSite(electronApp: ElectronApplication): Promise<void> {
	return electronApp.evaluate(
		({ net, session }, { partition, site, pages }) => {
			session.fromPartition(partition).protocol.handle('https', (request) => {
				const { hostname, pathname } = new URL(request.url);
				if (hostname !== site) return net.fetch(request, { bypassCustomProtocolHandlers: true });
				const body = pages[pathname];
				return new Response(body ?? 'Not found', {
					status: body ? 200 : 404,
					headers: { 'content-type': 'text/html' },
				});
			});
		},
		{ partition: BROWSER_PARTITION, site: SITE, pages: PAGES },
	);
}

function inPage(electronApp: ElectronApplication, url: string, script: string): Promise<unknown> {
	return electronApp.evaluate(
		({ webContents }, { url, script }) =>
			webContents
				.getAllWebContents()
				.find((contents) => contents.getURL() === url)
				?.executeJavaScript(script),
		{ url, script },
	);
}

function userInput(
	electronApp: ElectronApplication,
	url: string,
	target: string | Point,
	text = '',
): Promise<void> {
	return electronApp.evaluate(
		async ({ webContents }, { url, target, text }) => {
			const contents = webContents.getAllWebContents().find((each) => each.getURL() === url);
			if (!contents) throw new Error(`no page at ${url}`);
			const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
			const point =
				typeof target === 'string'
					? ((await contents.executeJavaScript(`(() => {
						const box = document.querySelector(${JSON.stringify(target)}).getBoundingClientRect();
						return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
					})()`)) as { x: number; y: number })
					: target;
			contents.sendInputEvent({ type: 'mouseMove', ...point });
			await pause();
			contents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 });
			await pause();
			contents.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 });
			for (const keyCode of text) {
				await pause();
				contents.sendInputEvent({ type: 'char', keyCode });
			}
			await pause();
		},
		{ url, target, text },
	);
}

function suggestion(electronApp: ElectronApplication, url: string): Promise<Point | null> {
	return electronApp.evaluate(
		async ({ webContents }, { url, name }) => {
			const contents = webContents.getAllWebContents().find((each) => each.getURL() === url);
			if (!contents) return null;
			const attached = contents.debugger.isAttached();
			if (!attached) contents.debugger.attach('1.3');
			try {
				const { nodes } = (await contents.debugger.sendCommand('Accessibility.getFullAXTree')) as {
					nodes: AxNode[];
				};
				const button = nodes.find(
					(node) => node.role?.value === 'button' && node.name?.value === name,
				);
				const disabled = button?.properties?.some(
					(property) => property.name === 'disabled' && property.value.value === true,
				);
				if (button?.backendDOMNodeId === undefined || disabled) return null;
				const { model } = (await contents.debugger.sendCommand('DOM.getBoxModel', {
					backendNodeId: button.backendDOMNodeId,
				})) as { model: { content: number[] } };
				const [left = 0, top = 0, , , right = 0, bottom = 0] = model.content;
				return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
			} finally {
				if (!attached) contents.debugger.detach();
			}
		},
		{ url, name: FILL },
	);
}

async function pickSuggestion(electronApp: ElectronApplication, url: string): Promise<void> {
	await expect.poll(() => suggestion(electronApp, url), { timeout: 10_000 }).not.toBeNull();
	const point = await suggestion(electronApp, url);
	if (!point) throw new Error('the suggestion went away');
	await userInput(electronApp, url, point);
}

function valuesOf(
	electronApp: ElectronApplication,
	url: string,
	selectors: readonly string[],
): Promise<unknown> {
	return inPage(
		electronApp,
		url,
		`${JSON.stringify(selectors)}.map((selector) => document.querySelector(selector).value)`,
	);
}

async function go(page: Page, url: string, title: string): Promise<void> {
	const address = page.getByRole('textbox', { name: 'Page address' }).last();
	await address.fill(url);
	await address.press('Enter');
	await expect(
		page
			.getByRole('region', { name: 'Inspector' })
			.getByRole('tab', { name: title, selected: true }),
	).toBeVisible({ timeout: 20_000 });
}

async function openAutofillSettings(page: Page): Promise<void> {
	await openSettingsFromMenu(page);
	await page
		.getByRole('navigation', { name: 'Settings' })
		.getByRole('link', { name: 'Autofill' })
		.click();
}

async function closeSettings(page: Page): Promise<void> {
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();
}

test('the browser fills your saved details into forms you pick it for, asks before it saves what you submit, and never touches a password', async () => {
	test.setTimeout(240_000);
	const origin = `https://${SITE}`;
	const app = await launchMalini();
	try {
		const { page, electronApp } = app;
		await serveSite(electronApp);
		const source = await createSourceRepo(app.root);
		const { workstreamId } = await seedWorkstream(page, source, 'e2e-autofill-ws', 'Job hunt');
		await openWorkstream(page, workstreamId);
		await showInspector(page);

		await openAutofillSettings(page);
		const settings = page.getByRole('dialog', { name: 'Settings' });
		for (const [label, value] of Object.entries(DETAILS)) {
			await settings.getByRole('textbox', { name: label, exact: true }).fill(value);
		}
		await settings.getByRole('button', { name: 'Save details' }).click();
		await expect(settings.getByRole('button', { name: 'Save details' })).toBeDisabled();
		await closeSettings(page);

		await page.getByRole('button', { name: 'Open inspector panel' }).click();
		await page.getByRole('menuitem', { name: 'Browser', exact: true }).click();
		const tokens = `${origin}/tokens`;
		await go(page, tokens, 'Token form');
		await userInput(electronApp, tokens, '#given');
		await pickSuggestion(electronApp, tokens);
		await expect
			.poll(() =>
				valuesOf(electronApp, tokens, [
					'#given',
					'#family',
					'#email',
					'#phone',
					'#org',
					'#country',
					'#coupon',
				]),
			)
			.toEqual([
				'Ada',
				'Lovelace',
				'ada@example.com',
				'+44 20 7946 0018',
				'Analytical Engines',
				'GB',
				'',
			]);

		const labels = `${origin}/labels`;
		await go(page, labels, 'Label form');
		await userInput(electronApp, labels, '#c');
		await pickSuggestion(electronApp, labels);
		await expect
			.poll(() => valuesOf(electronApp, labels, ['#a', '#b', '#c', '#d', '#e']))
			.toEqual(['Ada', 'Lovelace', 'ada@example.com', '+44 20 7946 0018', 'Analytical Engines']);

		const react = `${origin}/react`;
		await go(page, react, 'Controlled form');
		await userInput(electronApp, react, '#first');
		await pickSuggestion(electronApp, react);
		await expect
			.poll(() => inPage(electronApp, react, `document.getElementById('state').textContent`))
			.toBe('state: Ada');

		const login = `${origin}/login`;
		await go(page, login, 'Sign in');
		await userInput(electronApp, login, '#password');
		await page.waitForTimeout(1_000);
		expect(await suggestion(electronApp, login)).toBeNull();
		await userInput(electronApp, login, '#login-email');
		await pickSuggestion(electronApp, login);
		await expect
			.poll(() => valuesOf(electronApp, login, ['#login-email', '#password']))
			.toEqual(['ada@example.com', '']);
		await userInput(electronApp, login, '#password', 'hunter22');
		await userInput(electronApp, login, '#sign-in');
		await expect(
			page
				.getByRole('region', { name: 'Inspector' })
				.getByRole('tab', { name: 'Thanks', selected: true }),
		).toBeVisible({ timeout: 20_000 });
		const offer = page.getByRole('region', { name: 'Save these details?' });
		await page.waitForTimeout(1_000);
		await expect(offer).toBeHidden();

		const apply = `${origin}/apply`;
		await go(page, apply, 'Apply');
		await userInput(electronApp, apply, '#apply-first', 'Ada');
		await userInput(electronApp, apply, '#apply-email', 'ada@lovelace.example');
		await userInput(electronApp, apply, '#send');
		await expect(offer).toBeVisible({ timeout: 20_000 });
		await expect(offer.getByRole('list', { name: 'Details to save' })).toHaveText(
			/Email\s*a••@l•••••••\.e••••••/u,
		);
		await expect(offer).not.toContainText('First name');
		await captureFlow(app, 'browser-autofill-offer');
		await offer.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(offer).toBeHidden();

		await go(page, apply, 'Apply');
		await userInput(electronApp, apply, '#apply-phone', '+1 555 0100');
		await userInput(electronApp, apply, '#send');
		await expect(offer).toBeVisible({ timeout: 20_000 });
		await expect(offer.getByRole('list', { name: 'Details to save' })).toContainText('Phone');
		await offer.getByRole('button', { name: 'Not now' }).click();
		await expect(offer).toBeHidden();

		await openAutofillSettings(page);
		await expect(settings.getByRole('textbox', { name: 'Email', exact: true })).toHaveValue(
			'ada@lovelace.example',
		);
		await expect(settings.getByRole('textbox', { name: 'Phone', exact: true })).toHaveValue(
			'+44 20 7946 0018',
		);
		await expect(settings.getByRole('textbox', { name: 'First name', exact: true })).toHaveValue(
			'Ada',
		);
		await closeSettings(page);
		expectCleanConsole(app);
	} finally {
		await app.close();
	}
});
