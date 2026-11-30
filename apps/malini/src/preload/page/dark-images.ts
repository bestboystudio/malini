import type { BrowserPageColors } from '../../contract/browser';

const MARK = 'data-malini-dark-image';
const MASK_MARK = 'data-malini-dark-mask';
const MASK_PARTS = ['self', 'before', 'after'] as const;
const MASK_SCAN_DELAY_MS = 1000;
const SAMPLE_PIXELS = 32 * 32;
const CLEAR_ALPHA = 0.05 * 255;
const DARK_LIGHTNESS = 0.4;
const DARK_SHARE = 0.7;
const CLEAR_SHARE = 0.1;

export type ImageFetch = (url: string) => Promise<Blob>;

export function followDarkImages(
	fetchImage: ImageFetch,
): (colors: BrowserPageColors | null) => void {
	const verdicts = new Map<string, Promise<boolean>>();
	const style = document.createElement('style');
	style.className = 'darkreader darkreader--malini-images';
	let on = false;
	let maskScan = 0;
	const masks = new MutationObserver(() => {
		maskScan ||= window.setTimeout(() => {
			maskScan = 0;
			markDarkMasks();
		}, MASK_SCAN_DELAY_MS);
	});
	const judge = async (image: HTMLImageElement): Promise<void> => {
		const url = image.currentSrc;
		if (!url) return;
		let verdict = verdicts.get(url);
		if (!verdict) {
			verdict = inkOnClear(image, url, fetchImage).catch(() => false);
			verdicts.set(url, verdict);
		}
		const dark = await verdict;
		if (image.currentSrc === url) image.toggleAttribute(MARK, dark);
	};
	document.addEventListener(
		'load',
		(event) => {
			if (on && event.target instanceof HTMLImageElement) void judge(event.target);
		},
		true,
	);
	return (colors) => {
		on = colors !== null;
		masks.disconnect();
		if (!colors) {
			style.remove();
			return;
		}
		style.textContent = `img[${MARK}] { filter: invert(${lightness(colors.text).toFixed(2)}) hue-rotate(180deg) !important; }
			[${MASK_MARK}~="self"], [${MASK_MARK}~="before"]::before, [${MASK_MARK}~="after"]::after { background-color: currentColor !important; }`;
		(document.head ?? document.documentElement).append(style);
		for (const image of document.images) if (image.complete) void judge(image);
		markDarkMasks();
		masks.observe(document, { childList: true, subtree: true, characterData: true });
	};
}

async function inkOnClear(
	image: HTMLImageElement,
	url: string,
	fetchImage: ImageFetch,
): Promise<boolean> {
	const width = image.naturalWidth;
	const height = image.naturalHeight;
	if (width === 0 || height === 0) return false;
	const scale = Math.min(1, Math.sqrt(SAMPLE_PIXELS / (width * height)));
	const sampleWidth = Math.ceil(width * scale);
	const sampleHeight = Math.ceil(height * scale);
	const read = (source: CanvasImageSource): Uint8ClampedArray => {
		const pixels = new OffscreenCanvas(sampleWidth, sampleHeight).getContext('2d');
		if (!pixels) return new Uint8ClampedArray();
		pixels.drawImage(source, 0, 0, sampleWidth, sampleHeight);
		return pixels.getImageData(0, 0, sampleWidth, sampleHeight).data;
	};
	try {
		return darkInkOnClear(read(image));
	} catch {
		const copy = URL.createObjectURL(await fetchImage(url));
		try {
			const fetched = new Image();
			fetched.src = copy;
			await fetched.decode();
			return darkInkOnClear(read(fetched));
		} finally {
			URL.revokeObjectURL(copy);
		}
	}
}

// ponytail: rescans the whole document a second after each change, scan only changed subtrees if busy pages stutter
function markDarkMasks(): void {
	for (const element of document.querySelectorAll('*')) {
		const marked = element.getAttribute(MASK_MARK)?.split(' ') ?? [];
		const parts = MASK_PARTS.filter((part) => {
			const style = getComputedStyle(element, part === 'self' ? null : `::${part}`);
			if (!style.maskImage.includes('url(')) return false;
			if (marked.includes(part)) return true;
			const [red = 0, green = 0, blue = 0, alpha = 0] = rgba(style.backgroundColor);
			return alpha >= CLEAR_ALPHA && rgbLightness(red, green, blue) < DARK_LIGHTNESS;
		}).join(' ');
		if (parts) element.setAttribute(MASK_MARK, parts);
		else element.removeAttribute(MASK_MARK);
	}
}

export function rgba(color: string): Uint8ClampedArray {
	const pixel = new OffscreenCanvas(1, 1).getContext('2d');
	if (!pixel) return new Uint8ClampedArray(4);
	pixel.fillStyle = color;
	pixel.fillRect(0, 0, 1, 1);
	return pixel.getImageData(0, 0, 1, 1).data;
}

function darkInkOnClear(data: Uint8ClampedArray): boolean {
	let clear = 0;
	let dark = 0;
	for (let index = 0; index < data.length; index += 4) {
		const [red = 0, green = 0, blue = 0, alpha = 0] = data.subarray(index, index + 4);
		if (alpha < CLEAR_ALPHA) clear += 1;
		else if (rgbLightness(red, green, blue) < DARK_LIGHTNESS) dark += 1;
	}
	const total = data.length / 4;
	return clear / total >= CLEAR_SHARE && dark / (total - clear) >= DARK_SHARE;
}

function lightness(hex: string): number {
	const channel = (at: number): number => Number.parseInt(hex.slice(at, at + 2), 16) || 0;
	return rgbLightness(channel(1), channel(3), channel(5));
}

function rgbLightness(red: number, green: number, blue: number): number {
	return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}
