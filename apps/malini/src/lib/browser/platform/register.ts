import { join } from 'node:path';
import { app, nativeImage, webContents, type BrowserWindow } from 'electron';
import { DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import {
	BROWSER_RESIZE_REQUESTED_CHANNEL,
	BROWSER_STATE_CHANGED_CHANNEL,
	BROWSER_TAB_CLOSED_CHANNEL,
	BROWSER_TAB_OPENED_CHANNEL,
	BROWSER_THREAD_OPENED_CHANNEL,
	CHAT_AGENT_EVENT_CHANNEL,
	REPOSITORIES_WORKSTREAM_REMOVED_CHANNEL,
} from '$contract/events';
import type { FocusLeftWindow, FocusLossArgs, ViewChange } from '$contract/system';
import type { MainContext } from '$main/context';
import { resolveWorkstreamCheckoutCanonical } from '$main/git/paths';
import { listElementThreads, threadWorkstreamId } from '$lib/chat/chat.platform';
import { getWorkstream, listWorkstreams } from '$shared/repositories/repositories.platform';
import type { BrowserModule } from '../browser.platform';
import { readBounds, readBrowserProfile, readPick, readRequestId, readTab, readUrl } from './args';
import {
	answerPermissionRequests,
	browseAsChrome,
	browserSessions,
	copyCookies,
	createElectronView,
	watchRendererReset,
} from './electron-view';
import { focusHolder, focusThief, viewChanges } from './focus-holder';
import type { PageView } from './page';
import { pageStills } from './page-stills';
import { browserProfileInheritance } from './profiles';
import { movesPin, startElementThread, threadPin } from './threads';
import { BrowserViews } from './views';
import { serveWorktreeFiles } from './worktree-files';

export interface BrowserDeps {
	getMainWindow(): BrowserWindow | null;
}

export function registerBrowser(context: MainContext, deps: BrowserDeps): BrowserModule {
	const { commands, events, db, checkoutsRoot, appDataRoot } = context;
	const worktree = (workstreamId: string): string =>
		resolveWorkstreamCheckoutCanonical(checkoutsRoot, workstreamId);
	const changes = viewChanges();
	const stills = pageStills(join(appDataRoot, 'page-stills'), deps.getMainWindow, changes.note);
	const serveFiles = serveWorktreeFiles((host) => {
		const workstream = listWorkstreams(db).find(({ id }) => id.toLowerCase() === host);
		try {
			return workstream ? worktree(workstream.id) : null;
		} catch {
			return null;
		}
	}, stills);
	const answerPermissions = answerPermissionRequests(deps.getMainWindow);
	const sessionFor = browserSessions((partition) => {
		serveFiles(partition);
		answerPermissions(partition);
		browseAsChrome(partition);
	});
	const inherit = browserProfileInheritance(db, (profile) =>
		copyCookies(sessionFor(DEFAULT_BROWSER_PROFILE), sessionFor(profile)),
	);
	const views = new BrowserViews<BrowserWindow>({
		getMainWindow: deps.getMainWindow,
		onScreen: (window) => !app.isHidden() && !window.isMinimized(),
		createView: (events, profile) =>
			noted(createElectronView(events, sessionFor(profile)), changes.note),
		imageFromPng: (png) => nativeImage.createFromBuffer(png),
		watchRendererReset,
		workstreamExists: (workstreamId) => getWorkstream(db, workstreamId) !== null,
		worktree,
		stateChanged: (state) => events.emit(BROWSER_STATE_CHANGED_CHANNEL, state),
		tabOpened: (tab) => events.emit(BROWSER_TAB_OPENED_CHANNEL, tab),
		tabClosed: (tab) => events.emit(BROWSER_TAB_CLOSED_CHANNEL, tab),
		resizeRequested: (request) => events.emit(BROWSER_RESIZE_REQUESTED_CHANNEL, request),
		threads: (workstreamId) => listElementThreads(db, workstreamId).map(threadPin),
		startThread: (tab, picked, profile) => startElementThread(commands, tab, picked, profile),
		threadAction: async (tab, { kind, sessionId }) => {
			if (threadWorkstreamId(db, sessionId) !== tab.workstreamId) return;
			if (kind === 'open') {
				events.emit(BROWSER_THREAD_OPENED_CHANNEL, { workstreamId: tab.workstreamId, sessionId });
				return;
			}
			try {
				await commands.call('chat.archive-session', { sessionId });
			} finally {
				views.showThreads(tab.workstreamId);
			}
		},
	});

	commands.define('browser.show', (args) => views.show(readTab(args), readBounds(args)));
	commands.define('browser.hide', (args) => views.hide(readTab(args)));
	commands.define('browser.cover', (args) => views.cover(readTab(args), readBounds(args)));
	commands.define('browser.navigate', async (args) => {
		const tab = readTab(args);
		const url = readUrl(args);
		const profile = readBrowserProfile(args);
		await inherit(profile);
		views.navigate(tab, url, profile);
	});
	commands.define('browser.go-back', async (args) => {
		await views.goBack(readTab(args));
	});
	commands.define('browser.go-forward', async (args) => {
		await views.goForward(readTab(args));
	});
	commands.define('browser.reload', async (args) => {
		await views.reload(readTab(args));
	});
	commands.define('browser.state', (args) => views.state(readTab(args)));
	commands.define('browser.snapshot', (args) => views.snapshot(readTab(args)));
	commands.define('browser.pick-element', (args) => views.pick(readPick(args)));
	commands.define('browser.cancel-pick', (args) => views.cancelPick(readTab(args)));
	commands.define('browser.close', (args) => views.destroy(readTab(args)));
	commands.define('browser.resized', (args) => views.resized(readRequestId(args)));

	events.subscribe(REPOSITORIES_WORKSTREAM_REMOVED_CHANNEL, ({ workstreamId }) => {
		views.destroyWorkstream(workstreamId);
		void stills.forget(workstreamId).catch(() => undefined);
	});
	events.subscribe(CHAT_AGENT_EVENT_CHANNEL, ({ sessionId, event, ephemeral }) => {
		if (ephemeral || !movesPin(event['type'])) return;
		const workstreamId = threadWorkstreamId(db, sessionId);
		if (workstreamId) views.showThreads(workstreamId);
	});

	const focusLoss = ({ blurredAt, userMayHaveLeft }: FocusLossArgs): FocusLeftWindow | null => {
		const window = deps.getMainWindow();
		if (!window || window.isDestroyed()) return null;
		const holder = focusHolder({
			windowFocused: window.isFocused(),
			focused: webContents.getFocusedWebContents(),
			renderer: window.webContents,
			devtools: window.webContents.devToolsWebContents,
			isStill: stills.holds,
			heldByUser: (contents) => views.heldByUser(contents),
		});
		const thief = focusThief(holder, userMayHaveLeft);
		return thief === null
			? null
			: { cause: `window_to_${thief}`, after: changes.before(blurredAt) };
	};

	return { platform: views, focusLoss };
}

function noted(
	view: PageView<BrowserWindow>,
	note: (change: ViewChange) => void,
): PageView<BrowserWindow> {
	return {
		...view,
		placeIn: (window, layer) => {
			note(layer === 'front' ? 'view_front' : 'view_back');
			view.placeIn(window, layer);
		},
		setVisible: (visible) => {
			note(visible ? 'view_shown' : 'view_hidden');
			view.setVisible(visible);
		},
		removeFrom: (window) => {
			note('view_removed');
			view.removeFrom(window);
		},
		close: () => {
			note('view_closed');
			view.close();
		},
	};
}
