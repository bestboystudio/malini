import type { BrowserPageColors } from '$contract/browser';
import { invoke } from '$shared/port/invoke';

const SURFACE = '--color-surface-100';
const TEXT = '--color-fg-default';

class PageColorsService {
	watch(onchange: (colors: BrowserPageColors | null) => void): () => void {
		const root = document.documentElement;
		let last: string | null = null;
		const read = (): void => {
			const colors = root.dataset['theme'] === 'dark' ? tokenColors(root) : null;
			const key = JSON.stringify(colors);
			if (key === last) return;
			last = key;
			onchange(colors);
		};
		const observer = new MutationObserver(read);
		observer.observe(root, { attributeFilter: ['data-theme'] });
		observer.observe(document.head, { childList: true, subtree: true, characterData: true });
		read();
		return () => observer.disconnect();
	}

	send(colors: BrowserPageColors | null): Promise<void> {
		return invoke('browser.page-colors', { colors });
	}

	dark(site: string): Promise<boolean> {
		return invoke('browser.dark-page', { site });
	}

	setDark(site: string, dark: boolean): Promise<void> {
		return invoke('browser.set-dark-page', { site, dark });
	}
}

function tokenColors(root: HTMLElement): BrowserPageColors {
	const style = getComputedStyle(root);
	return {
		background: hex(style.getPropertyValue(SURFACE)),
		text: hex(style.getPropertyValue(TEXT)),
	};
}

function hex(color: string): string {
	const pixel = new OffscreenCanvas(1, 1).getContext('2d');
	if (!pixel) return color.trim();
	pixel.fillStyle = color.trim();
	pixel.fillRect(0, 0, 1, 1);
	const [red = 0, green = 0, blue = 0] = pixel.getImageData(0, 0, 1, 1).data;
	return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

export const pageColorsService = new PageColorsService();
