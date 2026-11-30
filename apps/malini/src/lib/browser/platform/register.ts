import { join } from 'node:path';
import { app, nativeImage, webContents, type BrowserWindow } from 'electron';
import { pageSite, DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import {
	BROWSER_AUTOFILL_OFFERED_CHANNEL,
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
import {
	readBounds,
	readBrowserProfile,
	readDark,
	readDarkPageSite,
	readHides,
	readPageColors,
	readPick,
	readRequestId,
	readTab,
	readUrl,
} from './args';
import {
	Autofill,
	readAutofillAnswer,
	readAutofillDetails,
	readOfferId,
	type AutofillSealer,
} from './autofill';
import { darkPages } from './dark-pages';
import {
	answerPermissionRequests,
	browserSessions,
	copyCookies,
	createElectronView,
	presentAsElectron,
	watchRendererReset,
} from './electron-view';
import { focusHolder, focusThief, viewChanges } from './focus-holder';
import type { PageView } from './page';
import { pageStills } from './page-stills';
import { hidesByDefault } from './personal-data';
import { browserProfileInheritance } from './profiles';
import { siteChoice } from './site-choices';
import { movesPin, startElementThread, threadPin } from './threads';
import { BrowserViews } from './views';
import { serveWorktreeFiles } from './worktree-files';

export interface BrowserDeps {
	getMainWindow(): BrowserWindow | null;
	sealer: AutofillSealer;
}

export function registerBrowser(context: MainContext, deps: BrowserDeps): BrowserModule {
	const { commands, events, db, checkoutsRoot, appDataRoot } = context;
	const worktree = (workstreamId: string): string =>
		resolveWorkstreamCheckoutCanonical(checkoutsRoot, workstreamId);
	const changes = viewChanges();
	const stills = pageStills(join(appDataRoot, 'page-stills'), changes.note);
	const serveFiles = serveWorktreeFiles((host) => {
		const workstream = listWorkstreams(db).find(({ id }) => id.toLowerCase() === host);
		try {
			return workstream ? worktree(workstream.id) : null;
		} catch {
			return null;
		}
	}, stills);
	const answerPermissions = answerPermissionRequests(deps.getMainWindow);
	const dark = darkPages(db);
	const personalData = siteChoice(db, 'hides-personal-data');
	const hidesPersonalData = (url: string): boolean => {
		const site = pageSite(url);
		return (site === null ? undefined : personalData.get(site)) ?? hidesByDefault(url);
	};
	const autofill = new Autofill(db, deps.sealer, (offer) =>
		events.emit(BROWSER_AUTOFILL_OFFERED_CHANNEL, offer),
	);
	const sessionFor = browserSessions((partition) => {
		serveFiles(partition);
		answerPermissions(partition);
		presentAsElectron(partition);
		dark.prepare(partition);
	});
	const inherit = browserProfileInheritance(db, (profile) =>
		copyCookies(sessionFor(DEFAULT_BROWSER_PROFILE), sessionFor(profile)),
	);
	const views = new BrowserViews<BrowserWindow>({
		getMainWindow: deps.getMainWindow,
		onScreen: (window) => !app.isHidden() && !window.isMinimized(),
		createView: (events, profile, guest) =>
			noted(
				createElectronView(
					events,
					sessionFor(profile),
					guest,
					(view) => {
						dark.follow(view);
						autofill.follow(view.webContents, {
							userTab: () => views.userTab(view.webContents),
							agentActs: () => events.agentActs(),
						});
					},
					() => autofill.hasDetails(),
				),
				changes.note,
			),
		imageFromPng: (png) => nativeImage.createFromBuffer(png),
		imageFromBitmap: (bitmap, size) => nativeImage.createFromBitmap(bitmap, size),
		hidesPersonalData,
		personalValues: () => autofill.savedDetailValues(),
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
	commands.define('browser.page-colors', (args) => dark.setColors(readPageColors(args)));
	commands.define('browser.dark-page', (args) => dark.dark(readDarkPageSite(args)));
	commands.define('browser.set-dark-page', (args) =>
		dark.setDark(readDarkPageSite(args), readDark(args)),
	);
	commands.define('browser.hides-personal-data', (args) =>
		hidesPersonalData(readDarkPageSite(args)),
	);
	commands.define('browser.set-hides-personal-data', (args) =>
		personalData.set(readDarkPageSite(args), readHides(args)),
	);
	commands.define('browser.autofill-settings', () => autofill.settings());
	commands.define('browser.save-autofill-details', (args) =>
		autofill.save(readAutofillDetails(args)),
	);
	commands.define('browser.allow-autofill-offers', (args) =>
		autofill.allowOffers(readDarkPageSite(args)),
	);
	commands.define('browser.autofill-offer', (args) => autofill.offer(readOfferId(args)));
	commands.define('browser.answer-autofill-offer', (args) =>
		autofill.answer(readOfferId(args), readAutofillAnswer(args)),
	);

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
