import { disable, enable, setFetchMethod } from 'darkreader';
import { ipcRenderer } from 'electron';
import {
	DARK_PAGE_CHANNEL,
	DARK_PAGE_RESOURCE_CHANNEL,
	type BrowserPageColors,
} from '../../contract/browser';
import { followDarkImages, rgba } from './dark-images';

const DARK_LUMINANCE = 0.18;

export function followDarkPages(): void {
	let colors = pageColors(ipcRenderer.sendSync(DARK_PAGE_CHANNEL, location.href));
	let darkOnItsOwn = false;
	let applied = '';
	const showImages = followDarkImages(async (url) => (await pageResource(url)).blob());
	const apply = (): void => {
		const wanted = darkOnItsOwn ? null : colors;
		const key = wanted ? `${wanted.background} ${wanted.text}` : '';
		if (key === applied || !document.documentElement) return;
		applied = key;
		if (wanted) {
			enable({ darkSchemeBackgroundColor: wanted.background, darkSchemeTextColor: wanted.text });
		} else {
			disable();
		}
		showImages(wanted);
	};
	const check = (): void => {
		if (colors) darkOnItsOwn = looksDarkWithoutDarkReader();
		apply();
	};
	setFetchMethod(pageResource);
	apply();
	const root = new MutationObserver(() => {
		if (!document.documentElement) return;
		root.disconnect();
		apply();
	});
	if (!document.documentElement) root.observe(document, { childList: true });
	ipcRenderer.on(DARK_PAGE_CHANNEL, (_event, next: unknown) => {
		colors = pageColors(next);
		if (document.readyState === 'loading') apply();
		else check();
	});
	document.addEventListener('DOMContentLoaded', check, { once: true });
	addEventListener('load', check, { once: true });
}

function looksDarkWithoutDarkReader(): boolean {
	const styles = [...document.querySelectorAll<HTMLStyleElement>('style.darkreader')].filter(
		(style) => !style.disabled,
	);
	for (const style of styles) style.disabled = true;
	try {
		return looksDark();
	} finally {
		for (const style of styles) style.disabled = false;
	}
}

function looksDark(): boolean {
	const root = document.documentElement;
	for (const element of [document.body, root]) {
		if (!element) continue;
		const [red = 0, green = 0, blue = 0, alpha = 0] = rgba(
			getComputedStyle(element).backgroundColor,
		);
		if (alpha > 127) return luminance(red, green, blue) < DARK_LUMINANCE;
	}
	return getComputedStyle(root).colorScheme.split(' ').includes('dark');
}

function luminance(red: number, green: number, blue: number): number {
	const linear = (value: number): number => {
		const channel = value / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function pageColors(value: unknown): BrowserPageColors | null {
	if (typeof value !== 'object' || value === null) return null;
	const background: unknown = Reflect.get(value, 'background');
	const text: unknown = Reflect.get(value, 'text');
	return typeof background === 'string' && typeof text === 'string' ? { background, text } : null;
}

async function pageResource(url: string): Promise<Response> {
	const found: unknown = await ipcRenderer
		.invoke(DARK_PAGE_RESOURCE_CHANNEL, url)
		.catch(() => null);
	const type: unknown = typeof found === 'object' && found ? Reflect.get(found, 'type') : null;
	const body: unknown = typeof found === 'object' && found ? Reflect.get(found, 'body') : null;
	if (typeof type !== 'string' || !(body instanceof Uint8Array)) {
		return new Response('', { headers: { 'content-type': 'text/css' } });
	}
	return new Response(new Blob([new Uint8Array(body)], { type }), {
		headers: { 'content-type': type },
	});
}
