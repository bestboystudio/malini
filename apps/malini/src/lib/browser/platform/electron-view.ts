import {
	clipboard,
	dialog,
	Menu,
	session,
	shell,
	webContents,
	WebContentsView,
	type BrowserWindow,
	type ContextMenuParams,
	type MenuItemConstructorOptions,
	type Session,
	type WebContents,
} from 'electron';
import { AUTOFILL_MENU_CHANNEL } from '$contract/autofill';
import { DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import { BACKGROUND_WINDOW } from '$main/window';
import { rememberMediaAnswers } from './media-permission';
import { followMinimap } from './minimap';
import { copiedCookie } from './profiles';
import { MALINI_WORLD_ID, type PageContents, type PageEvents, type PageView } from './page';
import { pageMenu, type PageMenuAction } from './page-menu';
import { isAllowedNavigation } from './url';
import { googleSignInUserAgent, siteUserAgent } from './user-agent';

const DEFAULT_PARTITION = 'persist:malini-browser';
const GOOGLE_SIGN_IN_PAGES = 'https://accounts.google.com/*';
const MAX_FAVICON_BYTES = 64 * 1024;
const ERR_ABORTED = -3;
const PINCH_ZOOM_MAX = 3;
const ERROR_PAGE_FOLLOWS_THEME =
	"if (location.protocol === 'chrome-error:') document.documentElement.style.colorScheme = 'light dark';";

export function browserPartition(profile: string): string {
	return profile === DEFAULT_BROWSER_PROFILE
		? DEFAULT_PARTITION
		: `${DEFAULT_PARTITION}-profile-${profile}`;
}

export function browserSessions(
	prepare: (partition: Session) => void,
): (profile: string) => Session {
	const prepared = new Set<string>();
	return (profile) => {
		const name = browserPartition(profile);
		const partition = session.fromPartition(name);
		if (prepared.has(name)) return partition;
		prepared.add(name);
		prepare(partition);
		return partition;
	};
}

// ponytail: copies cookies only, so a sign-in kept in localStorage or IndexedDB starts signed out; copy the storage folder if a site needs it
export async function copyCookies(from: Session, to: Session): Promise<void> {
	const cookies = await from.cookies.get({});
	await Promise.allSettled(cookies.map((cookie) => to.cookies.set(copiedCookie(cookie))));
	await to.cookies.flushStore();
}

export function createElectronView(
	events: PageEvents,
	partition: Session,
	guest?: PageContents,
	follow: (view: WebContentsView) => void = () => undefined,
	detailsSaved: () => boolean = () => false,
): PageView<BrowserWindow> {
	const adopted = electronContents(guest);
	const view = new WebContentsView({
		...(adopted && { webContents: adopted }),
		webPreferences: {
			session: partition,
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			nodeIntegrationInSubFrames: false,
			nodeIntegrationInWorker: false,
			webviewTag: false,
		},
	});
	follow(view);
	const contents = view.webContents;
	void contents.setVisualZoomLevelLimits(1, PINCH_ZOOM_MAX).catch(() => undefined);
	const minimap = followMinimap(contents, async () => {
		await contents.setVisualZoomLevelLimits(1, 1);
		await contents.setVisualZoomLevelLimits(1, PINCH_ZOOM_MAX);
	});
	contents.on('will-navigate', (event) => {
		if (!isAllowedNavigation(contents.getURL(), event.url)) event.preventDefault();
	});
	contents.on('will-redirect', (event) => {
		if (event.isMainFrame && !isAllowedNavigation(contents.getURL(), event.url)) {
			event.preventDefault();
		}
	});
	contents.setWindowOpenHandler(({ url, disposition }) => {
		if (!isAllowedNavigation(contents.getURL(), url)) return { action: 'deny' };
		if (events.agentActs()) {
			void contents.loadURL(url).catch(() => undefined);
			return { action: 'deny' };
		}
		const background = disposition === 'background-tab';
		return {
			action: 'allow',
			outlivesOpener: true,
			createWindow: (options) => {
				const opened = electronContents(field(options, 'webContents'));
				events.openTab({ url, background, ...(opened && { guest: opened }) });
				return opened ?? contents;
			},
		};
	});
	let host: BrowserWindow | null = null;
	contents.on('context-menu', (_event, params) => {
		if (events.agentActs()) return;
		const menu = Menu.buildFromTemplate(
			menuTemplate(contents, events, params, detailsSaved() && params.frame === contents.mainFrame),
		);
		if (BACKGROUND_WINDOW || !host || host.isDestroyed()) return;
		menu.popup({ window: host, ...(params.frame && { frame: params.frame }) });
	});
	contents.on('did-start-loading', () => events.changed());
	contents.on('did-stop-loading', () => events.changed());
	contents.on('did-navigate', () => {
		events.committed();
		events.changed();
	});
	contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
		if (!isMainFrame) return;
		events.changed();
	});
	contents.on('page-title-updated', () => events.changed());
	contents.on('did-start-navigation', (details) => {
		if (details.isMainFrame && !details.isSameDocument) events.navigating(details.url);
	});
	contents.on('did-fail-provisional-load', (_event, code, description, _url, isMainFrame) => {
		if (isMainFrame && code !== ERR_ABORTED) events.failed(description);
	});
	contents.on('dom-ready', () => {
		void contents
			.executeJavaScriptInIsolatedWorld(MALINI_WORLD_ID, [{ code: ERROR_PAGE_FOLLOWS_THEME }])
			.catch(() => undefined);
	});
	let pageVisit = 0;
	contents.on('did-navigate', () => {
		pageVisit += 1;
		events.favicon(null);
	});
	contents.on('page-favicon-updated', async (_event, favicons) => {
		const visit = pageVisit;
		const favicon = await faviconDataUrl(contents.session, favicons[0]);
		if (visit === pageVisit && !contents.isDestroyed()) events.favicon(favicon);
	});
	contents.on('console-message', ({ message, level, sourceId, lineNumber }) => {
		const source = sourceId ? `${sourceId}:${lineNumber}` : '';
		events.console({ level, text: message, source });
	});
	contents.on('will-prevent-unload', (event) => {
		if (events.leaving()) event.preventDefault();
	});
	answerDialogs(contents, events);
	contents.on('focus', () => events.focused());
	contents.on('blur', () => events.blurred());
	contents.on('input-event', (_event, input) => {
		if (input.type === 'mouseDown') events.pressed();
	});
	const emitter: NodeJS.EventEmitter = contents;
	let closing = false;
	emitter.on('close', () => {
		closing = true;
	});
	contents.on('render-process-gone', () => events.gone());
	contents.on('destroyed', () => (closing ? events.closed() : events.gone()));
	return {
		contents,
		setBounds: (bounds) => {
			view.setBounds(bounds);
			minimap.moved(bounds);
		},
		setBorderRadius: (radius) => view.setBorderRadius(radius),
		placeIn: (window, layer) => {
			host = window;
			window.contentView.addChildView(view, layer === 'front' ? undefined : 0);
			view.setVisible(layer === 'front');
			minimap.placed(window, layer === 'front');
		},
		setVisible: (visible) => {
			view.setVisible(visible);
			minimap.shown(visible);
		},
		removeFrom: (window) => {
			window.contentView.removeChildView(view);
			minimap.removed(window);
		},
		close: () => {
			minimap.close();
			if (!contents.isDestroyed()) contents.close();
		},
	};
}

// ponytail: Electron's private -run-dialog event; the e2e browser dialog test fails if Electron renames it
function answerDialogs(contents: WebContents, events: PageEvents): void {
	const emitter: NodeJS.EventEmitter = contents;
	const electronDialogs = emitter.listeners('-run-dialog');
	emitter.removeAllListeners('-run-dialog');
	emitter.on('-run-dialog', (info: unknown, callback: unknown) => {
		if (typeof callback !== 'function') return;
		let answered = false;
		const answer = (accept: boolean, text = ''): void => {
			if (answered || contents.isDestroyed()) return;
			answered = true;
			Reflect.apply(callback, undefined, [accept, text]);
		};
		const showToUser = (): void => {
			for (const show of electronDialogs) Reflect.apply(show, contents, [info, answer]);
		};
		const type = field(info, 'dialogType');
		if (type === 'alert' || type === 'confirm') {
			events.dialog({
				type,
				message: String(field(info, 'messageText') ?? ''),
				answer,
				showToUser,
			});
		} else {
			showToUser();
		}
	});
	emitter.on('-cancel-dialogs', () => events.dialogsClosed());
}

function field(value: unknown, key: string): unknown {
	return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

function electronContents(value: unknown): WebContents | undefined {
	const id = field(value, 'id');
	return typeof id === 'number' ? webContents.fromId(id) : undefined;
}

function menuTemplate(
	contents: WebContents,
	events: PageEvents,
	params: ContextMenuParams,
	detailsSaved: boolean,
): MenuItemConstructorOptions[] {
	const history = {
		canGoBack: contents.navigationHistory.canGoBack(),
		canGoForward: contents.navigationHistory.canGoForward(),
	};
	return pageMenu(params, history, detailsSaved).flatMap((group, index) => [
		...(index === 0 ? [] : [{ type: 'separator' as const }]),
		...group.map(({ label, enabled, action }) => ({
			label,
			enabled,
			click: () => runMenuAction(contents, events, params, action),
		})),
	]);
}

function runMenuAction(
	contents: WebContents,
	events: PageEvents,
	{ x, y }: ContextMenuParams,
	action: PageMenuAction,
): void {
	if (contents.isDestroyed()) return;
	switch (action.kind) {
		case 'back':
			return contents.navigationHistory.goBack();
		case 'forward':
			return contents.navigationHistory.goForward();
		case 'reload':
			return contents.reload();
		case 'open-tab':
			return events.openTab({ url: action.url, background: action.background });
		case 'open-externally':
			void shell.openExternal(action.url).catch(() => undefined);
			return;
		case 'copy-text':
			void clipboard.writeText(action.text).catch(() => undefined);
			return;
		case 'cut':
			return contents.cut();
		case 'copy':
			return contents.copy();
		case 'paste':
			return contents.paste();
		case 'paste-and-match-style':
			return contents.pasteAndMatchStyle();
		case 'select-all':
			return contents.selectAll();
		case 'replace-misspelling':
			return contents.replaceMisspelling(action.word);
		case 'learn-spelling':
			contents.session.addWordToSpellCheckerDictionary(action.word);
			return;
		case 'copy-image':
			return contents.copyImageAt(x, y);
		case 'fill-details':
			return contents.send(AUTOFILL_MENU_CHANNEL);
		case 'inspect':
			if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: 'detach' });
			return contents.inspectElement(x, y);
	}
}

export function watchRendererReset(window: BrowserWindow, reset: () => void): void {
	window.webContents.on('did-start-navigation', (details) => {
		if (details.isMainFrame && !details.isSameDocument) reset();
	});
	window.webContents.on('render-process-gone', () => reset());
}

async function faviconDataUrl(partition: Session, url: string | undefined): Promise<string | null> {
	if (!url || !/^(?:https?|data):/u.test(url)) return null;
	try {
		const response = await partition.fetch(url);
		const type = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
		if (!response.ok || !type.startsWith('image/')) return null;
		const bytes = Buffer.from(await response.arrayBuffer());
		if (bytes.length === 0 || bytes.length > MAX_FAVICON_BYTES) return null;
		return `data:${type};base64,${bytes.toString('base64')}`;
	} catch {
		return null;
	}
}

export function presentAsElectron(partition: Session): void {
	const userAgent = siteUserAgent(partition.getUserAgent());
	const signInUserAgent = googleSignInUserAgent(userAgent);
	partition.setUserAgent(userAgent);
	partition.webRequest.onBeforeSendHeaders(
		{ urls: [GOOGLE_SIGN_IN_PAGES] },
		({ requestHeaders }, callback) =>
			callback({ requestHeaders: { ...requestHeaders, 'User-Agent': signInUserAgent } }),
	);
}

export function answerPermissionRequests(
	getWindow: () => BrowserWindow | null,
): (partition: Session) => void {
	const media = rememberMediaAnswers(async (question) => {
		const window = getWindow();
		const { response } = await (window
			? dialog.showMessageBox(window, question)
			: dialog.showMessageBox(question));
		return response !== question.cancelId;
	});
	return (partition) => {
		partition.setPermissionRequestHandler(async (_contents, permission, callback, details) => {
			callback(
				permission === 'pointerLock' ||
					(permission === 'media' &&
						'mediaTypes' in details &&
						(await media.request(
							details.securityOrigin ?? details.requestingUrl,
							details.mediaTypes ?? [],
						))),
			);
		});
		partition.setPermissionCheckHandler(
			(_contents, permission, requestingOrigin, details) =>
				permission === 'media' &&
				media.allowed(details.securityOrigin ?? requestingOrigin, details.mediaType),
		);
	};
}
