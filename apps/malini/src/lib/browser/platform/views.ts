import type { AgentRunProfile } from '$contract/agent';
import {
	DEFAULT_BROWSER_PROFILE,
	type BrowserBounds,
	type BrowserElementPrompt,
	type BrowserPickArgs,
	type BrowserResizeRequest,
	type BrowserState,
	type BrowserTabArgs,
	type BrowserTabOpened,
	type BrowserThreadStarted,
} from '$contract/browser';
import {
	BrowserDialogOpen,
	BrowserError,
	type BrowserConsole,
	type BrowserConsoleLine,
	type BrowserDialog,
	type BrowserDialogAnswer,
	type BrowserPageInfo,
	type BrowserPlatform,
	type BrowserScreenshotFile,
	type BrowserScreenshotPart,
	type BrowserScrollPosition,
	type BrowserSize,
	type BrowserTabProcess,
	type BrowserWait,
} from '../browser.platform';
import {
	ACTION_SETTLE_MS,
	agentIsPressing,
	captureFrame,
	captureRegion,
	captureVisible,
	clickTarget,
	evaluateScript,
	hoverTarget,
	openUrl,
	pageLoaded,
	pressKey,
	readPage,
	saveScreenshot,
	scrollPage,
	settleAfterAction,
	typeInto,
	untilSized,
	uploadFiles,
	visibleWidth,
	waitFor,
	within,
	worktreeUploads,
} from './automation';
import type {
	HostWindow,
	PageContents,
	PageDialog,
	PageEvents,
	PageImage,
	PageView,
	Rectangle,
} from './page';
import { pickElement, pickerPage, untilAborted } from './picker';
import {
	pinsOnPage,
	pinsPage,
	readPinAction,
	type PinAction,
	type PinsPage,
	type ThreadPin,
} from './thread-pins';
import { isFileAddress, normalizeBrowserUrl, worktreeFileUrl } from './url';
import { UNKNOWN_WORKSTREAM, WorkstreamError } from '$shared/repositories/repositories.platform';

export const DEFAULT_VIEW_SIZE = { width: 1_280, height: 800 } as const;
export const CORNER_RADIUS = 8;
export const NOTHING_OPEN = 'Nothing is open in the browser yet. Call browser_open first.';
export const RESIZE_ANSWER_MS = 5_000;
export const MAX_CONSOLE_LINES = 200;
export const MAX_CONSOLE_TEXT = 1_000;
export const NO_DIALOG = 'No dialog is open on the page.';
export const USER_FOCUS_MS = 300;
const PICK_WITHOUT_PAGE = 'Open a page before picking an element.';

export interface BrowserViewsDeps<W extends HostWindow> {
	getMainWindow(): W | null;
	onScreen(window: W): boolean;
	createView(events: PageEvents, profile: string): PageView<W>;
	profileUsed(profile: string): void;
	imageFromPng(png: Buffer): PageImage;
	watchRendererReset(window: W, reset: () => void): void;
	workstreamExists(workstreamId: string): boolean;
	worktree(workstreamId: string): string;
	stateChanged(state: BrowserState): void;
	tabOpened(tab: BrowserTabOpened): void;
	tabClosed(tab: BrowserTabArgs): void;
	resizeRequested(request: BrowserResizeRequest): void;
	threads(workstreamId: string): readonly ThreadPin[];
	startThread(
		tab: BrowserTabArgs,
		picked: BrowserElementPrompt,
		profile: AgentRunProfile,
	): Promise<string>;
	threadAction(tab: BrowserTabArgs, action: PinAction): Promise<void>;
}

interface OpenPick {
	readonly controller: AbortController;
	readonly done: Promise<unknown>;
}

interface Entry<W extends HostWindow> {
	readonly tab: BrowserTabArgs;
	readonly profile: string;
	readonly view: PageView<W>;
	favicon: string | null;
	window: W | null;
	alive: boolean;
	shown: boolean;
	bounds: Rectangle;
	lastUrl: string;
	failure: string | null;
	pending: string | null;
	pick: OpenPick | null;
	pinActions: AbortController | null;
	consoleLines: BrowserConsoleLine[];
	consoleDropped: number;
	dialog: PageDialog | null;
	interrupted: Promise<unknown> | null;
	pressedAt: number;
	userFocused: boolean;
}

export class BrowserViews<W extends HostWindow> implements BrowserPlatform {
	private readonly entries = new Map<string, Entry<W>>();
	private readonly watchedWindows = new WeakSet<W>();
	private readonly turns = new Map<string, Promise<unknown>>();
	private readonly resizes = new Map<string, () => void>();
	private readonly acting = new Set<string>();
	private readonly dialogWaiters = new Map<string, Set<(dialog: BrowserDialog) => void>>();
	private resizeCount = 0;

	constructor(private readonly deps: BrowserViewsDeps<W>) {}

	show(tab: BrowserTabArgs, bounds: BrowserBounds): void {
		const entry = this.ensure(tab);
		const window = entry.window;
		if (!window || window.isDestroyed()) return;
		const zoom = window.webContents.getZoomFactor();
		entry.bounds = toDip(bounds, zoom);
		entry.view.setBounds(entry.bounds);
		entry.view.setBorderRadius(Math.round(CORNER_RADIUS * zoom));
		if (!entry.shown) entry.view.placeIn(window, 'front');
		entry.shown = true;
		const held = entry.dialog;
		if (held === null || this.acting.has(tabKey(tab)) || !this.deps.onScreen(window)) return;
		entry.dialog = null;
		entry.interrupted = null;
		held.showToUser();
	}

	hide(tab: BrowserTabArgs): void {
		const entry = this.entries.get(tabKey(tab));
		if (!entry?.alive || !entry.window || entry.window.isDestroyed()) return;
		entry.shown = false;
		entry.view.placeIn(entry.window, 'back');
	}

	navigate(tab: BrowserTabArgs, url: string, profile?: string): void {
		const address = this.address(tab, url);
		this.load(this.ensure(tab, profile), address);
	}

	goBack(tab: BrowserTabArgs): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const contents = this.page(tab);
			if (!contents.navigationHistory.canGoBack()) {
				throw new BrowserError('no-history', 'There is no page to go back to.');
			}
			contents.navigationHistory.goBack();
			return settledPage(contents);
		});
	}

	goForward(tab: BrowserTabArgs): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const contents = this.page(tab);
			if (!contents.navigationHistory.canGoForward()) {
				throw new BrowserError('no-history', 'There is no page to go forward to.');
			}
			contents.navigationHistory.goForward();
			return settledPage(contents);
		});
	}

	reload(tab: BrowserTabArgs): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const contents = this.page(tab);
			contents.reload();
			return settledPage(contents);
		});
	}

	heldByUser(contents: unknown): boolean {
		return [...this.entries.values()].some(
			(entry) => entry.view.contents === contents && this.userHolds(entry),
		);
	}

	tabProcesses(): BrowserTabProcess[] {
		return [...this.entries.values()]
			.filter((entry) => entry.alive && !entry.view.contents.isDestroyed())
			.map(({ view: { contents }, shown }) => ({
				processId: contents.getOSProcessId(),
				title: contents.getTitle() || contents.getURL(),
				shown,
			}));
	}

	state(tab: BrowserTabArgs): BrowserState {
		const entry = this.entries.get(tabKey(tab));
		if (entry?.alive) return stateOf(entry);
		return {
			...tab,
			url: entry?.lastUrl ?? '',
			title: '',
			favicon: null,
			loading: false,
			canGoBack: false,
			canGoForward: false,
			failure: null,
		};
	}

	async snapshot(tab: BrowserTabArgs): Promise<string | null> {
		const contents = this.openContents(tab);
		const entry = this.entries.get(tabKey(tab));
		if (!contents || !entry) return null;
		const image = await this.rendered(entry, () => captureFrame(contents));
		return image && `data:image/jpeg;base64,${image.toJPEG(80).toString('base64')}`;
	}

	cover(tab: BrowserTabArgs, bounds: BrowserBounds): Promise<string | null> {
		const entry = this.entries.get(tabKey(tab));
		if (entry?.window && !entry.window.isDestroyed() && !entry.shown) {
			entry.bounds = toDip(bounds, entry.window.webContents.getZoomFactor());
			entry.view.setBounds(entry.bounds);
		}
		const snapshot = this.snapshot(tab);
		this.hide(tab);
		return snapshot;
	}

	async pick(args: BrowserPickArgs): Promise<BrowserThreadStarted | null> {
		const tab = { workstreamId: args.workstreamId, tabId: args.tabId };
		const contents = this.openContents(tab);
		const entry = this.entries.get(tabKey(tab));
		if (!entry || (!contents && !entry.view.contents.isLoading())) {
			throw new BrowserError('nothing-open', PICK_WITHOUT_PAGE);
		}
		const previous = entry.pick;
		const controller = new AbortController();
		const picking = (async () => {
			await previous?.done;
			return this.pickOnceLoaded(entry, controller.signal, args);
		})();
		const pick: OpenPick = { controller, done: picking.catch(() => null) };
		entry.pick = pick;
		previous?.controller.abort();
		try {
			return await picking;
		} finally {
			if (entry.pick === pick) {
				entry.pick = null;
				this.returnFocus(entry);
				this.showPins(entry);
			}
		}
	}

	showThreads(workstreamId: string): void {
		for (const entry of this.entries.values()) {
			if (entry.tab.workstreamId === workstreamId) this.showPins(entry);
		}
	}

	cancelPick(tab: BrowserTabArgs): void {
		this.entries.get(tabKey(tab))?.pick?.controller.abort();
	}

	destroy(tab: BrowserTabArgs): void {
		const entry = this.entries.get(tabKey(tab));
		if (!entry) return;
		this.entries.delete(tabKey(tab));
		this.dispose(entry);
	}

	destroyWorkstream(workstreamId: string): void {
		for (const entry of [...this.entries.values()]) {
			if (entry.tab.workstreamId === workstreamId) this.destroy(entry.tab);
		}
	}

	open(tab: BrowserTabArgs, url: string, profile?: string): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const address = this.address(tab, url);
			const fresh = this.openContents(tab) === null;
			const entry = this.ensure(tab, profile);
			const { contents } = entry.view;
			contents.setBackgroundThrottling(false);
			const opening = openUrl(contents, address);
			if (fresh) this.deps.tabOpened({ ...entry.tab, profile: entry.profile });
			await opening;
			return pageInfo(contents);
		});
	}

	readPage(tab: BrowserTabArgs): Promise<string> {
		return this.agentTurn(tab, async () => readPage(this.loaded(tab).contents));
	}

	screenshot(
		tab: BrowserTabArgs,
		worktree: string,
		part: BrowserScreenshotPart,
	): Promise<BrowserScreenshotFile> {
		return this.agentTurn(tab, async () => {
			const { contents, entry } = this.loaded(tab);
			return this.rendered(entry, async () => {
				const now = new Date();
				if (part.selector === undefined && !part.fullPage) {
					const image = await captureVisible(contents);
					return saveScreenshot(
						image,
						await visibleWidth(contents),
						contents.getURL(),
						worktree,
						now,
					);
				}
				const { png, width, pageHeight } = await captureRegion(contents, part);
				const image = this.deps.imageFromPng(png);
				const file = await saveScreenshot(image, width, contents.getURL(), worktree, now);
				return pageHeight === undefined ? file : { ...file, pageHeight };
			});
		});
	}

	click(tab: BrowserTabArgs, selector: string): Promise<BrowserPageInfo> {
		return this.act(tab, (contents) => clickTarget(contents, selector));
	}

	hover(tab: BrowserTabArgs, selector: string): Promise<BrowserPageInfo> {
		return this.act(tab, (contents) => hoverTarget(contents, selector));
	}

	press(tab: BrowserTabArgs, key: string, holdSeconds: number): Promise<BrowserPageInfo> {
		return this.act(tab, (contents) => pressKey(contents, key, holdSeconds));
	}

	type(
		tab: BrowserTabArgs,
		selector: string,
		text: string,
		submit: boolean,
	): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const { contents } = this.loaded(tab);
			await typeInto(contents, selector, text, submit);
			return pageInfo(contents);
		});
	}

	scroll(
		tab: BrowserTabArgs,
		by: { readonly x: number; readonly y: number; readonly selector?: string },
	): Promise<BrowserScrollPosition> {
		return this.agentTurn(tab, async () => {
			const { contents, entry } = this.loaded(tab);
			return this.rendered(entry, () => scrollPage(contents, by));
		});
	}

	wait(tab: BrowserTabArgs, until: BrowserWait): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const { contents } = this.loaded(tab);
			await waitFor(contents, until);
			return pageInfo(contents);
		});
	}

	evaluate(tab: BrowserTabArgs, script: string): Promise<string> {
		return this.agentTurn(tab, async () => evaluateScript(this.loaded(tab).contents, script));
	}

	upload(
		tab: BrowserTabArgs,
		worktree: string,
		selector: string,
		paths: readonly string[],
	): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const { contents, entry } = this.loaded(tab);
			const files = await worktreeUploads(worktree, paths);
			await this.rendered(entry, () => uploadFiles(contents, selector, files));
			return pageInfo(contents);
		});
	}

	answerDialog(tab: BrowserTabArgs, accept: boolean): Promise<BrowserDialogAnswer> {
		return this.inTurn(tab, async () => {
			const entry = this.entries.get(tabKey(tab));
			const dialog = entry?.alive ? entry.dialog : null;
			if (!entry || !dialog) throw new BrowserError('no-dialog', NO_DIALOG);
			const { interrupted } = entry;
			entry.dialog = null;
			entry.interrupted = null;
			const accepted = dialog.type === 'alert' || accept;
			dialog.answer(accepted);
			const { contents } = entry.view;
			await this.guarded(tab, async () => {
				await within(interrupted ?? Promise.resolve(), ACTION_SETTLE_MS);
				await settleAfterAction(contents);
			});
			return { dialog: plain(dialog), accepted, page: pageInfo(contents) };
		});
	}

	consoleLines(tab: BrowserTabArgs): Promise<BrowserConsole> {
		return this.inTurn(tab, async () => {
			const contents = this.page(tab);
			const entry = this.entries.get(tabKey(tab));
			return {
				url: contents.getURL(),
				lines: [...(entry?.consoleLines ?? [])],
				dropped: entry?.consoleDropped ?? 0,
			};
		});
	}

	resize(tab: BrowserTabArgs, width: number, height?: number): Promise<BrowserSize> {
		return this.agentTurn(tab, async () => {
			const { contents, entry } = this.loaded(tab);
			const window = entry.window;
			if (!entry.shown || !window || window.isDestroyed()) {
				const asked = { width, height: height ?? entry.bounds.height };
				entry.bounds = { ...entry.bounds, ...asked };
				entry.view.setBounds(entry.bounds);
				entry.view.setVisible(true);
				try {
					const size = await untilSized(contents, asked);
					if (size.width === asked.width && size.height === asked.height) return size;
					throw new BrowserError(
						'resize-failed',
						`The page stayed ${size.width} by ${size.height}px instead of ${asked.width} by ${asked.height}px. Call browser_resize again.`,
					);
				} finally {
					if (!entry.shown) {
						entry.view.setVisible(false);
						this.returnFocus(entry);
					}
				}
			}
			if (!this.deps.onScreen(window)) {
				throw new BrowserError(
					'window-hidden',
					`Malini's window is minimized or hidden while the user has the browser tab open, so its size did not change: the page is ${entry.bounds.width}px wide.`,
				);
			}
			this.resizeCount += 1;
			const requestId = String(this.resizeCount);
			const answered = new Promise<true>((resolve) =>
				this.resizes.set(requestId, () => resolve(true)),
			);
			const zoom = window.webContents.getZoomFactor();
			this.deps.resizeRequested({ ...tab, requestId, width: width / zoom });
			try {
				if (!(await within(answered, RESIZE_ANSWER_MS))) {
					throw new BrowserError(
						'resize-failed',
						`Malini did not resize the browser tab within ${RESIZE_ANSWER_MS / 1_000}s. Call browser_resize again.`,
					);
				}
			} finally {
				this.resizes.delete(requestId);
			}
			return { width: entry.bounds.width, height: entry.bounds.height };
		});
	}

	resized(requestId: string): void {
		this.resizes.get(requestId)?.();
	}

	close(tab: BrowserTabArgs): Promise<boolean> {
		return this.inTurn(tab, async () => {
			const wasOpen = this.entries.has(tabKey(tab));
			this.destroy(tab);
			this.deps.tabClosed({ workstreamId: tab.workstreamId, tabId: tab.tabId });
			return wasOpen;
		});
	}

	private async pickOnceLoaded(
		entry: Entry<W>,
		signal: AbortSignal,
		args: BrowserPickArgs,
	): Promise<BrowserThreadStarted | null> {
		await untilAborted(pageLoaded(entry.view.contents), signal);
		if (signal.aborted || entry.failure !== null) return null;
		const contents = this.openContents(entry.tab);
		if (!contents) throw new BrowserError('nothing-open', PICK_WITHOUT_PAGE);
		if (entry.window?.isFocused()) contents.focus();
		return pickElement(
			pickerPage(contents),
			signal,
			{ provider: args.provider, model: args.model, models: args.models },
			(picked) => this.deps.startThread(entry.tab, picked, args.profile),
		);
	}

	private act(
		tab: BrowserTabArgs,
		action: (contents: PageContents) => Promise<void>,
	): Promise<BrowserPageInfo> {
		return this.agentTurn(tab, async () => {
			const { contents, entry } = this.loaded(tab);
			await this.rendered(entry, () => action(contents));
			return pageInfo(contents);
		});
	}

	private inTurn<T>(tab: BrowserTabArgs, work: () => Promise<T>): Promise<T> {
		const key = tabKey(tab);
		const previous = this.turns.get(key);
		const turn = (async (): Promise<T> => {
			await previous;
			return work();
		})();
		const done = turn.catch(() => undefined);
		this.turns.set(key, done);
		void (async () => {
			await done;
			if (this.turns.get(key) === done) this.turns.delete(key);
		})();
		return turn;
	}

	private agentTurn<T>(tab: BrowserTabArgs, work: () => Promise<T>): Promise<T> {
		return this.inTurn(tab, () => this.guarded(tab, work));
	}

	private async guarded<T>(tab: BrowserTabArgs, work: () => Promise<T>): Promise<T> {
		const key = tabKey(tab);
		const held = this.entries.get(key)?.dialog;
		if (held) throw new BrowserDialogOpen(plain(held), false);
		let wake = (_dialog: BrowserDialog): void => undefined;
		const opened = new Promise<BrowserDialog>((resolve) => {
			wake = resolve;
		});
		const waiters = this.dialogWaiters.get(key) ?? new Set();
		waiters.add(wake);
		this.dialogWaiters.set(key, waiters);
		this.acting.add(key);
		try {
			const running = work();
			const ending = running.catch(() => undefined);
			const first = await Promise.race([
				(async () => ({ done: true, value: await running }) as const)(),
				(async () => ({ done: false, dialog: await opened }) as const)(),
			]);
			if (first.done) return first.value;
			const entry = this.entries.get(key);
			if (entry) entry.interrupted = ending;
			throw new BrowserDialogOpen(first.dialog, true);
		} finally {
			this.acting.delete(key);
			waiters.delete(wake);
			if (waiters.size === 0) this.dialogWaiters.delete(key);
		}
	}

	private userSees(entry: Entry<W>): boolean {
		const window = entry.window;
		return entry.shown && window !== null && !window.isDestroyed() && this.deps.onScreen(window);
	}

	private async rendered<T>(entry: Entry<W>, capture: () => Promise<T>): Promise<T> {
		const window = entry.window;
		if (!window || window.isDestroyed() || (entry.shown && this.deps.onScreen(window)))
			return capture();
		entry.view.removeFrom(window);
		entry.view.setVisible(true);
		try {
			return await capture();
		} finally {
			if (entry.alive && entry.window && !entry.window.isDestroyed()) {
				entry.view.placeIn(entry.window, entry.shown ? 'front' : 'back');
				if (!entry.shown) this.returnFocus(entry);
			}
		}
	}

	private address(tab: BrowserTabArgs, input: string): string {
		return isFileAddress(input)
			? worktreeFileUrl(input, tab.workstreamId, this.deps.worktree(tab.workstreamId))
			: normalizeBrowserUrl(input);
	}

	private loaded(tab: BrowserTabArgs): { contents: PageContents; entry: Entry<W> } {
		const contents = this.openContents(tab);
		const entry = this.entries.get(tabKey(tab));
		if (!contents || !entry) throw new BrowserError('nothing-open', NOTHING_OPEN);
		if (entry.failure !== null) {
			throw new BrowserError(
				'load-failed',
				`${contents.getURL()} did not load (${entry.failure}). Fix it, then call browser_reload or browser_open.`,
			);
		}
		return { contents, entry };
	}

	private page(tab: BrowserTabArgs): PageContents {
		const contents = this.openContents(tab);
		if (!contents) throw new BrowserError('nothing-open', NOTHING_OPEN);
		return contents;
	}

	private openContents(tab: BrowserTabArgs): PageContents | null {
		if (!this.entries.has(tabKey(tab))) return null;
		const { contents } = this.ensure(tab).view;
		return contents.getURL().length > 0 ? contents : null;
	}

	private ensure(tab: BrowserTabArgs, profile?: string): Entry<W> {
		const existing = this.entries.get(tabKey(tab));
		const wanted = profile ?? existing?.profile ?? DEFAULT_BROWSER_PROFILE;
		const entry =
			existing?.alive && !existing.view.contents.isDestroyed() && existing.profile === wanted
				? existing
				: this.create(tab, existing, wanted);
		this.attach(entry);
		return entry;
	}

	private create(tab: BrowserTabArgs, previous: Entry<W> | undefined, profile: string): Entry<W> {
		if (!this.deps.workstreamExists(tab.workstreamId)) {
			throw new WorkstreamError('unknown', `${UNKNOWN_WORKSTREAM}: ${tab.workstreamId}`);
		}
		if (previous) this.dispose(previous);
		this.deps.profileUsed(profile);
		const keepsPage = previous?.profile === profile;
		const entry: Entry<W> = {
			tab: { workstreamId: tab.workstreamId, tabId: tab.tabId },
			profile,
			favicon: null,
			view: this.deps.createView(
				{
					changed: () => this.changed(entry),
					favicon: (favicon) => {
						entry.favicon = favicon;
						this.changed(entry);
					},
					navigating: (url) => {
						entry.pending = url;
						entry.pick?.controller.abort();
						this.stopPins(entry);
						this.changed(entry);
					},
					ready: () => this.showPins(entry),
					movedInPage: () => this.showPins(entry),
					committed: () => {
						entry.failure = null;
						entry.pending = null;
						entry.consoleLines = [];
						entry.consoleDropped = 0;
					},
					console: (line) => {
						const text =
							line.text.length > MAX_CONSOLE_TEXT
								? `${line.text.slice(0, MAX_CONSOLE_TEXT)}…`
								: line.text;
						entry.consoleLines.push({ ...line, text });
						if (entry.consoleLines.length <= MAX_CONSOLE_LINES) return;
						entry.consoleLines.shift();
						entry.consoleDropped += 1;
					},
					failed: (reason) => {
						entry.failure = reason;
						entry.pending = null;
						this.changed(entry);
					},
					dialog: (dialog) => {
						const key = tabKey(entry.tab);
						if (!this.acting.has(key) && this.userSees(entry)) {
							dialog.showToUser();
							return;
						}
						entry.dialog = dialog;
						for (const wake of this.dialogWaiters.get(key) ?? []) wake(plain(dialog));
					},
					dialogsClosed: () => {
						entry.dialog = null;
					},
					leaving: () => this.acting.has(tabKey(entry.tab)),
					focused: () => setTimeout(() => this.keepFocusFromUser(entry), 0),
					blurred: () => {
						if (entry.window?.isFocused()) entry.userFocused = false;
					},
					pressed: () => {
						if (agentIsPressing(entry.view.contents)) return;
						entry.pressedAt = Date.now();
						if (entry.shown && entry.window?.isFocused() && !entry.view.contents.isFocused()) {
							entry.view.contents.focus();
						}
					},
					gone: () => {
						entry.alive = false;
						entry.pick?.controller.abort();
						this.stopPins(entry);
					},
				},
				profile,
			),
			window: null,
			alive: true,
			shown: false,
			bounds: previous?.bounds ?? { x: 0, y: 0, ...DEFAULT_VIEW_SIZE },
			lastUrl: keepsPage ? previous.lastUrl : '',
			failure: null,
			pending: null,
			pick: null,
			pinActions: null,
			consoleLines: [],
			consoleDropped: 0,
			dialog: null,
			interrupted: null,
			pressedAt: Number.NEGATIVE_INFINITY,
			userFocused: false,
		};
		entry.view.setBounds(entry.bounds);
		entry.view.setBorderRadius(CORNER_RADIUS);
		this.entries.set(tabKey(tab), entry);
		if (entry.lastUrl) this.load(entry, entry.lastUrl);
		return entry;
	}

	private load(entry: Entry<W>, url: string): void {
		entry.pending = url;
		void entry.view.contents.loadURL(url).catch(() => undefined);
	}

	private attach(entry: Entry<W>): void {
		const window = this.deps.getMainWindow();
		if (!window || window.isDestroyed() || entry.window === window) return;
		if (entry.window && !entry.window.isDestroyed()) entry.view.removeFrom(entry.window);
		entry.view.placeIn(window, 'back');
		entry.window = window;
		entry.shown = false;
		if (this.watchedWindows.has(window)) return;
		this.watchedWindows.add(window);
		this.deps.watchRendererReset(window, () => this.lowerAll(window));
	}

	private lowerAll(window: W): void {
		if (window.isDestroyed()) return;
		for (const entry of this.entries.values()) {
			if (!entry.alive || entry.window !== window) continue;
			entry.pick?.controller.abort();
			entry.shown = false;
			entry.view.placeIn(window, 'back');
		}
	}

	private changed(entry: Entry<W>): void {
		if (!entry.alive || this.entries.get(tabKey(entry.tab)) !== entry) return;
		if (!entry.view.contents.isLoading()) entry.pending = null;
		const state = stateOf(entry);
		if (state.url.length > 0) entry.lastUrl = state.url;
		this.deps.stateChanged(state);
	}

	private userHolds(entry: Entry<W>): boolean {
		return (
			entry.pick !== null ||
			(entry.shown && (entry.userFocused || Date.now() - entry.pressedAt <= USER_FOCUS_MS))
		);
	}

	private keepFocusFromUser(entry: Entry<W>): void {
		entry.userFocused = this.userHolds(entry);
		if (!entry.userFocused) this.returnFocus(entry);
	}

	private returnFocus(entry: Entry<W>): void {
		const window = entry.window;
		if (!entry.alive || !window || window.isDestroyed() || !window.isFocused()) return;
		if (entry.view.contents.isFocused()) window.webContents.focus();
	}

	private showPins(entry: Entry<W>): void {
		if (!entry.alive || this.entries.get(tabKey(entry.tab)) !== entry) return;
		const contents = this.openContents(entry.tab);
		if (!contents || entry.pick) return;
		const pins = pinsOnPage(this.deps.threads(entry.tab.workstreamId), contents.getURL());
		if (pins.length === 0 && entry.pinActions === null) return;
		const page = pinsPage(contents);
		void page.run({ kind: 'show', pins }).catch(() => undefined);
		if (entry.pinActions === null) void this.watchPins(entry, page);
	}

	private async watchPins(entry: Entry<W>, page: PinsPage): Promise<void> {
		const controller = new AbortController();
		entry.pinActions = controller;
		try {
			for (;;) {
				const action = readPinAction(
					await untilAborted(page.run({ kind: 'action' }), controller.signal),
				);
				if (action === null || controller.signal.aborted) return;
				await this.deps.threadAction(entry.tab, action);
			}
		} catch {
			return;
		} finally {
			if (entry.pinActions === controller) entry.pinActions = null;
		}
	}

	private stopPins(entry: Entry<W>): void {
		entry.pinActions?.abort();
		entry.pinActions = null;
	}

	private dispose(entry: Entry<W>): void {
		entry.alive = false;
		entry.pick?.controller.abort();
		this.stopPins(entry);
		if (entry.window && !entry.window.isDestroyed()) entry.view.removeFrom(entry.window);
		entry.view.close();
	}
}

export function toDip(bounds: BrowserBounds, zoom: number): Rectangle {
	const x = Math.round(bounds.x * zoom);
	const y = Math.round(bounds.y * zoom);
	return {
		x,
		y,
		width: Math.round((bounds.x + bounds.width) * zoom) - x,
		height: Math.round((bounds.y + bounds.height) * zoom) - y,
	};
}

function tabKey(tab: BrowserTabArgs): string {
	return `${tab.workstreamId}/${tab.tabId}`;
}

function stateOf<W extends HostWindow>({
	tab,
	view,
	favicon,
	failure,
	pending,
}: Entry<W>): BrowserState {
	const { contents } = view;
	const shown = contents.getURL();
	const url = pending ?? shown;
	return {
		...tab,
		url,
		title: contents.getTitle(),
		favicon,
		loading: contents.isLoading(),
		canGoBack: contents.navigationHistory.canGoBack(),
		canGoForward: contents.navigationHistory.canGoForward(),
		failure: url === shown ? failure : null,
	};
}

async function settledPage(contents: PageContents): Promise<BrowserPageInfo> {
	await settleAfterAction(contents);
	return pageInfo(contents);
}

function plain({ type, message }: BrowserDialog): BrowserDialog {
	return { type, message };
}

function pageInfo(contents: PageContents): BrowserPageInfo {
	return { url: contents.getURL(), title: contents.getTitle() };
}
