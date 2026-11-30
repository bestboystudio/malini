import { join } from 'node:path';
import type { Session, WebContents, WebContentsView } from 'electron';
import {
	DARK_PAGE_CHANNEL,
	DARK_PAGE_RESOURCE_CHANNEL,
	pageSite,
	type BrowserPageColors,
	type BrowserPageResource,
} from '$contract/browser';
import type { MaliniDatabase } from '$main/db/driver';
import { siteChoice } from './site-choices';
import { BLANK_PAGE, isPrivateSite } from './url';

const PAGE_PRELOAD = join(__dirname, '../preload/page.js');
// eslint-disable-next-line @malini/desktop/no-literal-product-colors
const LIGHT_PAGE = '#ffffff';
const MAX_RESOURCE_BYTES = 8 * 1024 * 1024;
const RESOURCE_TYPE = /^(?:text\/css|image\/[\w.+-]+)\s*(?:;|$)/i;

export interface DarkPages {
	prepare(partition: Session): void;
	follow(view: WebContentsView): void;
	setColors(colors: BrowserPageColors | null): void;
	dark(site: string): boolean;
	setDark(site: string, dark: boolean): void;
}

export function darkPages(db: MaliniDatabase): DarkPages {
	const chosen = siteChoice(db, 'dark-pages');
	const followed = new Set<WebContentsView>();
	let colors: BrowserPageColors | null = null;

	const dark = (site: string): boolean => chosen.get(site) ?? !isPrivateSite(site);
	const themeFor = (url: unknown): BrowserPageColors | null => {
		const site = typeof url === 'string' ? pageSite(url) : null;
		return colors && site && dark(site) ? colors : null;
	};
	const paint = (view: WebContentsView, url: string): void =>
		view.setBackgroundColor(
			(url === '' || url === BLANK_PAGE ? colors : themeFor(url))?.background ?? LIGHT_PAGE,
		);
	const refresh = (): void => {
		for (const view of followed) {
			const contents = view.webContents;
			paint(view, contents.getURL());
			for (const frame of contents.mainFrame.framesInSubtree) {
				frame.send(DARK_PAGE_CHANNEL, themeFor(frame.url));
			}
		}
	};

	return {
		prepare: (partition) => {
			partition.registerPreloadScript({
				type: 'frame',
				filePath: PAGE_PRELOAD,
				matches: ['http://*/*', 'https://*/*'],
			});
		},
		follow: (view) => {
			const contents = view.webContents;
			followed.add(view);
			paint(view, contents.getURL());
			contents.ipc.on(DARK_PAGE_CHANNEL, (event, url: unknown) => {
				event.returnValue = themeFor(url);
			});
			contents.ipc.handle(DARK_PAGE_RESOURCE_CHANNEL, (event, url: unknown) =>
				pageResource(contents, event.senderFrame?.url ?? contents.getURL(), url),
			);
			contents.on('did-start-navigation', ({ isMainFrame, isSameDocument, url }) => {
				if (isMainFrame && !isSameDocument) paint(view, url);
			});
			contents.once('destroyed', () => followed.delete(view));
		},
		setColors: (next) => {
			colors = next;
			refresh();
		},
		dark,
		setDark: (site, value) => {
			chosen.set(site, value);
			refresh();
		},
	};
}

async function pageResource(
	contents: WebContents,
	pageUrl: string,
	url: unknown,
): Promise<BrowserPageResource | null> {
	if (typeof url !== 'string') return null;
	const site = pageSite(url);
	const page = pageSite(pageUrl);
	if (!site || !page || (isPrivateSite(site) && !isPrivateSite(page))) return null;
	try {
		const response = await contents.session.fetch(url, {
			credentials: 'omit',
			cache: 'force-cache',
		});
		const type = response.headers.get('content-type') ?? '';
		const size = Number(response.headers.get('content-length') ?? 0);
		if (!response.ok || !RESOURCE_TYPE.test(type) || size > MAX_RESOURCE_BYTES) return null;
		const body = new Uint8Array(await response.arrayBuffer());
		return body.byteLength <= MAX_RESOURCE_BYTES ? { type, body } : null;
	} catch {
		return null;
	}
}
