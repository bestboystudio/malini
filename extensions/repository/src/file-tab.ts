import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
	Annotation,
	EditorState,
	RangeSet,
	RangeSetBuilder,
	RangeValue,
	StateEffect,
	StateField,
	Transaction,
	type Extension,
	type Range,
	type Text,
} from '@codemirror/state';
import {
	BlockType,
	Decoration,
	EditorView,
	GutterMarker,
	ViewPlugin,
	WidgetType,
	drawSelection,
	gutterLineClass,
	highlightActiveLine,
	highlightActiveLineGutter,
	highlightSpecialChars,
	keymap,
	lineNumberWidgetMarker,
	lineNumbers,
	placeholder,
	type BlockInfo,
	type DecorationSet,
	type ViewUpdate,
} from '@codemirror/view';
import {
	basename,
	extensionPanelInstanceId,
	highlightCodeLines,
	installExtensionPanelStyles,
	languageForPath,
	markLineChanges,
	resolveLanguage,
	type CodeToken,
	type ExtensionDisposable,
	type ExtensionPanelComponent,
	type ExtensionPanelContext,
	type ExtensionPanelInstance,
	type ExtensionPanelOpenOptions,
} from '@malini/extension-api';
import {
	changeLabel,
	changeTag,
	diffLineSides,
	diffLineTokens,
	tokenSpans,
	type ChangeTag,
} from './code-tokens.js';
import { ChangeMap, type ChangeMark } from './change-map.js';
import type { RepositoryPanelController, RepositoryViewState } from './controller.js';
import type { RepositoryDiff } from './domain.js';
import {
	isMarkdownFile,
	MARKDOWN_ARTICLE_STYLES,
	markdownHeading,
	markdownLineAt,
	markdownLineTop,
	markdownLink,
	renderMarkdownChanges,
	type MarkdownChanges,
	type MarkdownLink,
} from './markdown.js';
import type { RepositoryPanelHost } from './panel.js';

export const REPOSITORY_FILE_PANEL_TEMPLATE_ID = 'malini.repository.file';

const SAVE_DELAY_MS = 400;

type FileTabMode = 'rich' | 'raw';

type FilePlace = Readonly<{ raw: ReturnType<EditorView['scrollSnapshot']> | null; rich: number }>;

type FileTabDisplay = Readonly<{
	mode: FileTabMode;
	onmode: (mode: FileTabMode) => void;
	place: FilePlace | null;
	onplace: (place: FilePlace) => void;
}>;

const FILE_TAB_MODES: readonly Readonly<{ mode: FileTabMode; label: string }>[] = [
	{ mode: 'rich', label: 'Rich' },
	{ mode: 'raw', label: 'Raw' },
];

type MarkdownView = Readonly<{
	modes: HTMLElement;
	buttons: readonly (readonly [FileTabMode, HTMLButtonElement])[];
	prose: HTMLElement;
	article: HTMLElement;
}>;

export type RepositoryFileTabTarget = Readonly<{
	path: string;
	line: number | null;
	pinned: boolean;
	background?: boolean;
}>;

export type RepositoryFileTabRow = Readonly<
	{ kind: 'line'; line: number; added: boolean } | { kind: 'removed'; line: number; text: string }
>;

export class RepositoryFileTabs {
	readonly #api: RepositoryPanelHost;
	readonly #controller: RepositoryPanelController;
	readonly #views = new Map<string, RepositoryFileTabView>();
	readonly #pendingLines = new Map<string, number>();
	readonly #modes = new Map<string, FileTabMode>();
	readonly #places = new Map<string, FilePlace>();
	readonly #registration: ExtensionDisposable;

	constructor(api: RepositoryPanelHost, controller: RepositoryPanelController) {
		this.#api = api;
		this.#controller = controller;
		this.#registration = api.panels.register({
			id: REPOSITORY_FILE_PANEL_TEMPLATE_ID,
			label: 'File',
			icon: 'file',
			component: this.#component(),
		});
	}

	open(target: RepositoryFileTabTarget): void {
		const path = target.path;
		const view = this.#views.get(path);
		if (target.line === null) this.#pendingLines.delete(path);
		else if (view) view.revealLine(target.line);
		else this.#pendingLines.set(path, target.line);
		view?.reload();

		this.#api.panels.open(fileTabId(path), {
			...fileTabOptions(path, target.pinned),
			...(target.background ? { background: true } : {}),
		});
	}

	async dispose(): Promise<void> {
		this.#views.clear();
		this.#pendingLines.clear();
		this.#modes.clear();
		this.#places.clear();
		await this.#registration.dispose();
	}

	#component(): ExtensionPanelComponent {
		return {
			workstreamScope: 'context',
			mount: async (target, context): Promise<ExtensionPanelInstance> => {
				const path = context.instanceKey;
				if (!path) throw new Error('A file tab needs the path of the file it shows');

				const root = document.createElement('section');
				root.dataset.maliniExtension = this.#api.manifest.id;
				root.dataset.repositoryFileTab = path;
				root.className = 'repository-file-tab malini-panel-column';
				root.setAttribute('aria-label', `Contents of ${path}`);
				target.append(root);

				const styles = installExtensionPanelStyles(
					REPOSITORY_FILE_PANEL_TEMPLATE_ID,
					REPOSITORY_FILE_TAB_STYLES + MARKDOWN_ARTICLE_STYLES,
				);
				const place = `${context.workstream?.id ?? ''}\n${path}`;
				const view = new RepositoryFileTabView(this.#api, this.#controller, path, root, {
					mode: this.#modes.get(path) ?? 'raw',
					onmode: (mode) => this.#modes.set(path, mode),
					place: this.#places.get(place) ?? null,
					onplace: (next) => this.#places.set(place, next),
				});
				this.#views.set(path, view);
				const pendingLine = this.#pendingLines.get(path);
				if (pendingLine !== undefined) {
					this.#pendingLines.delete(path);
					view.revealLine(pendingLine);
				}
				view.mask(context.maskPrivateData === true);
				await view.load(context);
				if (this.#views.get(path) === view) this.#controller.showFile(path);
				const following = this.#controller.subscribe((state) => view.follow(state));

				return {
					update: (next) => {
						view.mask(next.maskPrivateData === true);
						return view.load(next);
					},
					dispose: async () => {
						following.dispose();
						if (this.#views.get(path) === view) {
							this.#views.delete(path);
							this.#controller.hideFile(path);
						}
						await view.dispose();
						await styles.dispose();
						root.remove();
					},
				};
			},
		};
	}
}

const fileTabsByController = new WeakMap<RepositoryPanelController, RepositoryFileTabs>();

export function repositoryFileTabs(
	api: RepositoryPanelHost,
	controller: RepositoryPanelController,
): RepositoryFileTabs {
	const existing = fileTabsByController.get(controller);
	if (existing) return existing;
	const created = new RepositoryFileTabs(api, controller);
	fileTabsByController.set(controller, created);
	return created;
}

function fileTabId(path: string): string {
	return extensionPanelInstanceId(REPOSITORY_FILE_PANEL_TEMPLATE_ID, path);
}

function fileTabOptions(path: string, pinned: boolean): ExtensionPanelOpenOptions {
	return {
		label: basename(path),
		icon: `path:${path}`,
		tooltip: path,
		...(pinned ? { pinned: true } : {}),
	};
}

const fromDisk = Annotation.define<true>();

class RepositoryFileTabView {
	readonly #api: RepositoryPanelHost;
	readonly #controller: RepositoryPanelController;
	readonly #path: string;
	readonly #root: HTMLElement;
	readonly #body: HTMLElement;
	readonly #source: HTMLElement;
	readonly #markdown: MarkdownView | null;
	readonly #onmode: (mode: FileTabMode) => void;
	readonly #onplace: (place: FilePlace) => void;
	readonly #map: ChangeMap;
	readonly #resizes: ResizeObserver;
	readonly #mediaUrls = new Map<string, string>();
	readonly #problem: HTMLElement;
	readonly #veil: HTMLElement;
	#mode: FileTabMode;
	#place: FilePlace;
	#settlingRich: number | null;
	#mapFrame = 0;
	#renderedDoc: Text | null = null;
	#renderedChanges: BranchChangeMarks | null = null;
	#workstreamId: string | null = null;
	#loadedWorkstreamId: string | null = null;
	#treeDiffKey: string | null = null;
	#reads = 0;
	#editor: EditorView | null = null;
	#language = 'text';
	#saved = '';
	#requestedLine: number | null = null;
	#pinned = false;
	#revealed = false;
	#closing = false;
	#saveTimer: ReturnType<typeof setTimeout> | null = null;
	#saving: Promise<void> = Promise.resolve();

	constructor(
		api: RepositoryPanelHost,
		controller: RepositoryPanelController,
		path: string,
		root: HTMLElement,
		display: FileTabDisplay,
	) {
		this.#api = api;
		this.#controller = controller;
		this.#path = path;
		this.#root = root;
		this.#body = document.createElement('div');
		this.#body.className = 'repository-file-tab__body malini-panel-column';
		this.#source = document.createElement('div');
		this.#source.className = 'repository-file-tab__source';
		this.#markdown = isMarkdownFile(path) ? this.#markdownView() : null;
		this.#mode = this.#markdown ? display.mode : 'raw';
		this.#onmode = display.onmode;
		this.#place = display.place ?? { raw: null, rich: 0 };
		this.#settlingRich = display.place && display.place.rich > 0 ? display.place.rich : null;
		this.#onplace = display.onplace;
		this.#map = new ChangeMap(`Changes in ${basename(path)}`);
		this.#body.append(
			...(this.#markdown
				? [this.#markdown.modes, this.#source, this.#markdown.prose]
				: [this.#source]),
			this.#map.element,
		);
		this.#resizes = new ResizeObserver(() => {
			this.#settleRich();
			this.#refreshMap();
		});
		this.#resizes.observe(this.#body);
		if (this.#markdown) this.#resizes.observe(this.#markdown.article);
		this.#veil = privacyVeil(path, () => {
			this.#revealed = true;
			this.mask(false);
		});
		this.#problem = document.createElement('p');
		this.#problem.className = 'repository-file-tab__problem malini-panel-meta';
		this.#problem.setAttribute('role', 'alert');
		this.#problem.hidden = true;
		root.append(this.#body, this.#veil, this.#problem);
		this.#applyMode();
	}

	async load(context: ExtensionPanelContext): Promise<void> {
		const workstreamId = context.workstream?.id ?? null;
		if (workstreamId !== null && workstreamId === this.#loadedWorkstreamId) return;
		this.#workstreamId = workstreamId;
		this.#loadedWorkstreamId = workstreamId;
		const state = this.#controller.snapshot();
		this.#treeDiffKey = treeDiffKey(state, this.#path, workstreamId);
		const contents = selectedContents(state, this.#path, workstreamId);
		if (contents !== null) {
			this.#reads += 1;
			this.#show(contents, branchDiff(state, this.#path, workstreamId));
			return;
		}
		await this.#read();
	}

	follow(state: RepositoryViewState): void {
		const key = treeDiffKey(state, this.#path, this.#workstreamId);
		if (key === null || key === this.#treeDiffKey) return;
		this.#treeDiffKey = key;
		void this.#read();
	}

	reload(): void {
		void this.#read();
	}

	revealLine(line: number): void {
		this.#requestedLine = line;
		this.#setMode('raw');
		const editor = this.#editor;
		if (!editor) return;
		const target = editor.state.doc.line(Math.min(line, editor.state.doc.lines));
		editor.dispatch({
			selection: { anchor: target.from },
			effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
		});
	}

	mask(masked: boolean): void {
		const hidden = masked && !this.#revealed && isPrivateFile(this.#path);
		this.#root.toggleAttribute('data-masked', hidden);
		this.#veil.hidden = !hidden;
		this.#body.inert = hidden;
	}

	async dispose(): Promise<void> {
		this.#closing = true;
		this.#resizes.disconnect();
		cancelAnimationFrame(this.#mapFrame);
		await this.#saveNow();
		this.#editor?.destroy();
		this.#editor = null;
	}

	async #read(): Promise<void> {
		const read = ++this.#reads;
		try {
			const contents = await this.#api.workstream.readFile(
				this.#path,
				this.#workstreamId ?? undefined,
			);
			if (read !== this.#reads) return;
			this.#show(contents, branchDiff(this.#controller.snapshot(), this.#path, this.#workstreamId));
		} catch (error) {
			if (read !== this.#reads) return;
			this.#loadedWorkstreamId = null;
			this.#showProblem(error instanceof Error ? error.message : 'This file is not readable.');
		}
	}

	#show(contents: string, diff: RepositoryDiff | null): void {
		const editor = this.#editor;
		if (!editor) {
			this.#mount(contents, diff);
			return;
		}
		const shown = editor.state.doc.toString();
		if (shown !== this.#saved) return;
		if (contents !== shown) editor.dispatch(replacementFromDisk(shown, contents));
		this.#saved = contents;
		editor.dispatch({ effects: showBranchChanges.of({ diff, language: this.#language }) });
	}

	#mount(contents: string, diff: RepositoryDiff | null): void {
		this.#language = resolveLanguage(languageForPath(this.#path), contents);
		this.#saved = contents;
		const placed = this.#requestedLine === null ? this.#place.raw : null;
		const editor = new EditorView({
			...(placed ? { scrollTo: placed } : {}),
			state: EditorState.create({
				doc: contents,
				extensions: [
					lineNumbers(),
					highlightActiveLineGutter(),
					highlightSpecialChars(),
					history(),
					drawSelection({ cursorBlinkRate: 0 }),
					highlightActiveLine(),
					EditorState.tabSize.of(2),
					keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
					placeholder('This file is empty.'),
					codeTokens(this.#language),
					branchChanges,
					lineNumberWidgetMarker.of((_view, widget) =>
						widget instanceof RemovedLine ? new LineNumber(widget.line) : null,
					),
					EditorView.contentAttributes.of({ 'aria-label': `Edit ${this.#path}` }),
					EditorView.scrollMargins.of(() =>
						this.#markdown ? { top: readingInset(this.#markdown.prose) } : null,
					),
					EditorView.updateListener.of((update) => this.#changed(update)),
					EditorView.domEventHandlers({ blur: () => void this.#saveNow() }),
					FILE_TAB_THEME,
				],
			}),
		});
		editor.scrollDOM.classList.add('styled-scrollbar');
		editor.scrollDOM.addEventListener('scroll', () => this.#scrolled('raw'));
		this.#source.replaceChildren(editor.dom);
		this.#editor = editor;
		editor.dispatch({ effects: showBranchChanges.of({ diff, language: this.#language }) });
		this.#applyMode();
		this.#settleRich();
		if (this.#requestedLine !== null) {
			this.revealLine(this.#requestedLine);
			return;
		}
		if (placed) return;
		const firstChange = firstChangePosition(editor.state);
		if (firstChange !== null) {
			editor.dispatch({ effects: EditorView.scrollIntoView(firstChange, { y: 'center' }) });
		}
	}

	#showProblem(message: string): void {
		this.#editor?.destroy();
		this.#editor = null;
		const problem = document.createElement('p');
		problem.className = 'malini-panel-empty malini-panel-empty-heading';
		problem.textContent = message;
		this.#source.replaceChildren(problem);
		this.#applyMode();
	}

	#markdownView(): MarkdownView {
		const modes = document.createElement('div');
		modes.className = 'repository-file-tab__modes';
		modes.setAttribute('role', 'group');
		modes.setAttribute('aria-label', `Show ${basename(this.#path)} as`);
		const buttons = FILE_TAB_MODES.map(({ mode, label }) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'repository-file-tab__mode';
			button.textContent = label;
			button.addEventListener('click', () => this.#setMode(mode));
			return [mode, button] as const;
		});
		modes.append(...buttons.map(([, button]) => button));
		const prose = document.createElement('div');
		prose.className = 'repository-file-tab__prose styled-scrollbar';
		const article = document.createElement('article');
		article.className = 'repository-file-tab__article';
		prose.append(article);
		prose.addEventListener('scroll', () => this.#scrolled('rich'));
		for (const input of ['wheel', 'pointerdown', 'keydown'] as const) {
			prose.addEventListener(input, () => (this.#settlingRich = null), { passive: true });
		}
		prose.addEventListener('click', (event) => this.#follow(event));
		prose.addEventListener('auxclick', (event) => {
			if (event.button === 1) this.#follow(event);
		});
		return { modes, buttons, prose, article };
	}

	#setMode(mode: FileTabMode): void {
		if (!this.#markdown || mode === this.#mode) return;
		const line = this.#readingLine();
		this.#settlingRich = null;
		this.#mode = mode;
		this.#onmode(mode);
		this.#applyMode();
		if (line !== null) this.#showLine(line);
	}

	#readingLine(): number | null {
		const editor = this.#editor;
		const markdown = this.#markdown;
		if (!editor || !markdown) return null;
		const inset = readingInset(markdown.prose);
		if (this.#mode === 'rich') {
			if (markdown.prose.scrollTop === 0) return 1;
			return markdownLineAt(markdown.article, markdown.prose.getBoundingClientRect().top + inset);
		}
		if (editor.scrollDOM.scrollTop === 0) return 1;
		const top = editor.scrollDOM.getBoundingClientRect().top + inset - editor.documentTop;
		return editor.state.doc.lineAt(editor.lineBlockAtHeight(top).from).number;
	}

	#showLine(line: number): void {
		const editor = this.#editor;
		const markdown = this.#markdown;
		if (!editor || !markdown) return;
		const inset = readingInset(markdown.prose);
		if (this.#mode === 'rich') {
			const top = line > 1 ? markdownLineTop(markdown.article, line) : null;
			const prose = markdown.prose;
			prose.scrollTop =
				top === null ? 0 : prose.scrollTop + top - prose.getBoundingClientRect().top - inset;
			return;
		}
		if (line <= 1) {
			editor.scrollDOM.scrollTop = 0;
			return;
		}
		const target = editor.state.doc.line(Math.min(line, editor.state.doc.lines));
		editor.dispatch({
			effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 0 }),
		});
	}

	#applyMode(): void {
		const markdown = this.#markdown;
		if (!markdown) return;
		const rich = this.#mode === 'rich' && this.#editor !== null;
		markdown.modes.hidden = this.#editor === null;
		this.#source.hidden = rich;
		markdown.prose.hidden = !rich;
		for (const [mode, button] of markdown.buttons) {
			button.setAttribute('aria-pressed', String(mode === this.#mode));
		}
		this.#render();
		this.#refreshMap();
	}

	#render(): void {
		const editor = this.#editor;
		const markdown = this.#markdown;
		if (!editor || !markdown || this.#mode !== 'rich') return;
		const changes = editor.state.field(branchChanges);
		if (editor.state.doc === this.#renderedDoc && changes === this.#renderedChanges) return;
		this.#renderedDoc = editor.state.doc;
		this.#renderedChanges = changes;
		markdown.article.replaceChildren(
			renderMarkdownChanges(
				editor.state.doc.toString(),
				markdownChanges(editor.state.doc, changeRows(editor.state)),
				this.#path,
				(path) => this.#mediaUrl(path),
			),
		);
		this.#refreshMap();
	}

	#scrolled(mode: FileTabMode): void {
		const editor = this.#editor;
		const markdown = this.#markdown;
		if (!editor || (markdown !== null && mode !== this.#mode)) return;
		this.#place =
			mode === 'raw'
				? { ...this.#place, raw: editor.scrollSnapshot() }
				: { ...this.#place, rich: markdown?.prose.scrollTop ?? 0 };
		this.#onplace(this.#place);
		this.#map.scrolled();
	}

	#settleRich(): void {
		const markdown = this.#markdown;
		if (this.#settlingRich === null || !markdown || markdown.prose.hidden) return;
		markdown.prose.scrollTop = this.#settlingRich;
	}

	#refreshMap(): void {
		if (this.#mapFrame !== 0) return;
		this.#mapFrame = requestAnimationFrame(() => {
			this.#mapFrame = 0;
			this.#drawMap();
		});
	}

	#drawMap(): void {
		const editor = this.#editor;
		const markdown = this.#markdown;
		if (!editor) this.#map.show(null, []);
		else if (markdown && this.#mode === 'rich') {
			this.#map.show(markdown.prose, richMarks(markdown.article, markdown.prose));
		} else this.#map.show(editor.scrollDOM, rawMarks(editor));
	}

	#mediaUrl(path: string): string | null {
		const shown = this.#mediaUrls.get(path);
		if (shown !== undefined) return shown;
		try {
			const url = this.#api.workstream.mediaUrl?.(path, this.#workstreamId ?? undefined) ?? null;
			if (url !== null) this.#mediaUrls.set(path, url);
			return url;
		} catch {
			return null;
		}
	}

	#follow(event: MouseEvent): void {
		const anchor = event.composedPath().find(isAnchor);
		if (!anchor) return;
		event.preventDefault();
		const link = markdownLink(anchor.getAttribute('href') ?? '', this.#path);
		if (link?.kind === 'heading') {
			if (this.#markdown) {
				markdownHeading(this.#markdown.article, link.slug)?.scrollIntoView({ block: 'start' });
			}
			return;
		}
		if (link) void this.#open(link);
	}

	async #open(link: Exclude<MarkdownLink, { kind: 'heading' }>): Promise<void> {
		const target = link.kind === 'web' ? link.url : link.path;
		try {
			if (link.kind === 'web') await this.#api.ui.openExternal(link.url);
			else await this.#api.commands.execute('malini.repository.open-file', { path: link.path });
		} catch (error) {
			await this.#api.notifications.show({
				title: `Could not open ${target}`,
				body: error instanceof Error ? error.message : String(error),
				level: 'error',
			});
		}
	}

	#changed(update: ViewUpdate): void {
		const marked = update.transactions.some((transaction) =>
			transaction.effects.some((effect) => effect.is(showBranchChanges)),
		);
		if (update.docChanged || marked) this.#render();
		if (update.docChanged || marked || update.geometryChanged || update.heightChanged) {
			this.#refreshMap();
		}
		if (!update.docChanged) return;
		if (update.transactions.every((transaction) => transaction.annotation(fromDisk))) return;
		this.#pin();
		if (this.#saveTimer !== null) clearTimeout(this.#saveTimer);
		this.#saveTimer = setTimeout(() => void this.#saveNow(), SAVE_DELAY_MS);
	}

	#pin(): void {
		if (this.#pinned) return;
		this.#pinned = true;
		this.#api.panels.open(fileTabId(this.#path), fileTabOptions(this.#path, true));
	}

	#saveNow(): Promise<void> {
		if (this.#saveTimer !== null) clearTimeout(this.#saveTimer);
		this.#saveTimer = null;
		const editor = this.#editor;
		if (editor) this.#saving = this.#saveAfter(this.#saving, editor);
		return this.#saving;
	}

	async #saveAfter(previous: Promise<void>, editor: EditorView): Promise<void> {
		await previous;
		const contents = editor.state.doc.toString();
		if (contents === this.#saved) return;
		try {
			await this.#api.workstream.writeFile(this.#path, contents, this.#workstreamId ?? undefined);
			this.#saved = contents;
			this.#problem.hidden = true;
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			const title = `Could not save ${basename(this.#path)}`;
			this.#problem.textContent = `${title}: ${reason}`;
			this.#problem.hidden = false;
			if (this.#closing) void this.#api.notifications.show({ title, body: reason, level: 'error' });
		}
	}
}

function replacementFromDisk(shown: string, contents: string) {
	let start = 0;
	while (start < shown.length && start < contents.length && shown[start] === contents[start]) {
		start += 1;
	}
	let end = 0;
	while (
		end < shown.length - start &&
		end < contents.length - start &&
		shown[shown.length - 1 - end] === contents[contents.length - 1 - end]
	) {
		end += 1;
	}
	return {
		changes: {
			from: start,
			to: shown.length - end,
			insert: contents.slice(start, contents.length - end),
		},
		annotations: [fromDisk.of(true), Transaction.addToHistory.of(false)],
	};
}

function readingInset(prose: HTMLElement): number {
	return Number.parseFloat(getComputedStyle(prose).paddingTop) || 0;
}

function isAnchor(target: EventTarget): target is HTMLElement {
	return target instanceof HTMLElement && target.tagName === 'A';
}

const PRIVATE_FILE_NAME = /^(?:\.env(?:\..+)?|.+\.env|\.envrc|.+\.(?:pem|key|p12|pfx))$/u;

export function isPrivateFile(path: string): boolean {
	return (
		path.startsWith('/') ||
		path.split('/').includes('.secrets') ||
		PRIVATE_FILE_NAME.test(basename(path))
	);
}

function privacyVeil(path: string, reveal: () => void): HTMLElement {
	const veil = document.createElement('div');
	veil.className = 'repository-file-tab__veil';
	veil.hidden = true;
	const notice = document.createElement('p');
	notice.className = 'malini-panel-empty-heading';
	notice.textContent = 'Hidden while your screen is shared';
	const show = document.createElement('button');
	show.type = 'button';
	show.className = 'repository-file-tab__reveal';
	show.textContent = `Show ${basename(path)}`;
	show.addEventListener('click', reveal);
	veil.append(notice, show);
	return veil;
}

type BranchChanges = Readonly<{ diff: RepositoryDiff | null; language: string }>;

type BranchChangeMarks = Readonly<{
	lines: DecorationSet;
	gutter: RangeSet<GutterMarker>;
	removed: RangeSet<RemovedRow>;
}>;

type RemovedFileTabRow = Extract<RepositoryFileTabRow, { kind: 'removed' }>;

class RemovedRow extends RangeValue {
	override point = true;

	constructor(
		readonly row: RemovedFileTabRow,
		readonly last: boolean,
	) {
		super();
		this.startSide = last ? 1 : -1;
		this.endSide = this.startSide;
	}

	override eq(other: RangeValue): boolean {
		return other instanceof RemovedRow && other.row === this.row && other.last === this.last;
	}
}

const NO_BRANCH_CHANGES: BranchChangeMarks = {
	lines: Decoration.none,
	gutter: RangeSet.empty,
	removed: RangeSet.empty,
};

const showBranchChanges = StateEffect.define<BranchChanges>();

const branchChanges = StateField.define<BranchChangeMarks>({
	create: () => NO_BRANCH_CHANGES,
	update(marks, transaction) {
		for (const effect of transaction.effects) {
			if (effect.is(showBranchChanges))
				return branchChangeMarks(transaction.state.doc, effect.value);
		}
		if (!transaction.docChanged) return marks;
		return {
			lines: marks.lines.map(transaction.changes),
			gutter: marks.gutter.map(transaction.changes),
			removed: marks.removed.map(transaction.changes),
		};
	},
	provide: (field) => [
		EditorView.decorations.from(field, (marks) => marks.lines),
		gutterLineClass.from(field, (marks) => marks.gutter),
	],
});

function branchChangeMarks(doc: Text, { diff, language }: BranchChanges): BranchChangeMarks {
	if (diff === null || diff.lines.length === 0) return NO_BRANCH_CHANGES;
	const changed = changedLineTokens(diff, language, highlightCodeLines(doc.toString(), language));
	const lines: Range<Decoration>[] = [];
	const gutter: Range<GutterMarker>[] = [];
	const removed: Range<RemovedRow>[] = [];
	let removals: RemovedFileTabRow[] = [];
	const placeRemovals = (position: number, side: -1 | 1): void => {
		for (const row of removals) {
			const widget = new RemovedLine(
				row.line,
				changed.removed.get(row.line) ?? plainToken(row.text),
			);
			lines.push(Decoration.widget({ widget, block: true, side }).range(position));
			removed.push(new RemovedRow(row, side === 1).range(position));
		}
		removals = [];
	};
	for (const row of repositoryFileTabRows(doc.lines, diff)) {
		if (row.kind === 'removed') {
			removals.push(row);
			continue;
		}
		const line = doc.line(row.line);
		placeRemovals(line.from, -1);
		if (!row.added) continue;
		lines.push(ADDED_LINE.range(line.from), ADDED_LABEL.range(line.from));
		gutter.push(ADDED_GUTTER.range(line.from));
		let offset = line.from;
		let changedFrom: number | null = null;
		for (const token of changed.added.get(row.line) ?? []) {
			if (token.changed) changedFrom ??= offset;
			else if (changedFrom !== null) {
				lines.push(CHANGED_WORD.range(changedFrom, offset));
				changedFrom = null;
			}
			offset = Math.min(offset + token.text.length, line.to);
		}
		if (changedFrom !== null && offset > changedFrom) {
			lines.push(CHANGED_WORD.range(changedFrom, offset));
		}
	}
	placeRemovals(doc.length, 1);
	return {
		lines: Decoration.set(lines, true),
		gutter: RangeSet.of(gutter, true),
		removed: RangeSet.of(removed, true),
	};
}

function changeRows(state: EditorState): readonly RepositoryFileTabRow[] {
	const { doc } = state;
	const marks = state.field(branchChanges);
	const added = new Set<number>();
	for (const cursor = marks.gutter.iter(); cursor.value; cursor.next()) {
		added.add(doc.lineAt(cursor.from).number);
	}
	const removedBefore = new Map<number, RemovedFileTabRow[]>();
	for (const cursor = marks.removed.iter(); cursor.value; cursor.next()) {
		const before = cursor.value.last ? doc.lines + 1 : doc.lineAt(cursor.from).number;
		removedBefore.set(before, [...(removedBefore.get(before) ?? []), cursor.value.row]);
	}
	const rows: RepositoryFileTabRow[] = [];
	for (let line = 1; line <= doc.lines + 1; line += 1) {
		rows.push(...(removedBefore.get(line) ?? []));
		if (line <= doc.lines) rows.push({ kind: 'line', line, added: added.has(line) });
	}
	return rows;
}

function markdownChanges(doc: Text, rows: readonly RepositoryFileTabRow[]): MarkdownChanges | null {
	const before: string[] = [];
	const pairs: { before: number | null; after: number | null }[] = [];
	for (const row of rows) {
		if (row.kind === 'removed') {
			before.push(row.text);
			pairs.push({ before: before.length, after: null });
		} else if (row.added) pairs.push({ before: null, after: row.line });
		else {
			before.push(doc.line(row.line).text);
			pairs.push({ before: before.length, after: row.line });
		}
	}
	if (pairs.every((pair) => pair.before !== null && pair.after !== null)) return null;
	return { before: before.join('\n'), rows: pairs };
}

function rawMarks(editor: EditorView): ChangeMark[] {
	const { doc } = editor.state;
	const marks = editor.state.field(branchChanges);
	const offset =
		editor.documentTop - editor.scrollDOM.getBoundingClientRect().top + editor.scrollDOM.scrollTop;
	const found: ChangeMark[] = [];
	const add = (change: ChangeMark['change'], block: BlockInfo): void => {
		found.push({ change, top: offset + block.top, bottom: offset + block.bottom });
	};
	for (const cursor = marks.gutter.iter(); cursor.value; cursor.next()) {
		const line = blockParts(editor.lineBlockAt(doc.lineAt(cursor.from).from));
		const text = line.find((part) => part.type === BlockType.Text);
		if (text) add('addition', text);
	}
	const seen = new Set<number>();
	for (const cursor = marks.removed.iter(); cursor.value; cursor.next()) {
		if (seen.has(cursor.from)) continue;
		seen.add(cursor.from);
		for (const part of blockParts(editor.lineBlockAt(cursor.from))) {
			if (part.widget instanceof RemovedLine) add('deletion', part);
		}
	}
	return found;
}

function blockParts(block: BlockInfo): readonly BlockInfo[] {
	return Array.isArray(block.type) ? block.type : [block];
}

function richMarks(article: HTMLElement, prose: HTMLElement): ChangeMark[] {
	const offset = prose.scrollTop - prose.getBoundingClientRect().top;
	return [...article.querySelectorAll('[data-change]')].flatMap((element) => {
		const change = element.getAttribute('data-change');
		if (change !== 'addition' && change !== 'deletion') return [];
		const box = element.getBoundingClientRect();
		return [{ change, top: box.top + offset, bottom: box.bottom + offset }];
	});
}

function firstChangePosition(state: EditorState): number | null {
	const cursor = state.field(branchChanges).lines.iter();
	return cursor.value ? cursor.from : null;
}

class RemovedLine extends WidgetType {
	constructor(
		readonly line: number,
		readonly tokens: readonly CodeToken[],
	) {
		super();
	}

	override eq(other: RemovedLine): boolean {
		return (
			other.line === this.line &&
			other.tokens.length === this.tokens.length &&
			other.tokens.every(
				(token, index) =>
					token.text === this.tokens[index]?.text && token.changed === this.tokens[index]?.changed,
			)
		);
	}

	override toDOM(): HTMLElement {
		const row = document.createElement('div');
		row.className = 'repository-file-tab__removed';
		row.dataset.change = 'deletion';
		row.append(changeLabel('Removed'));
		const code = document.createElement('span');
		fillCode(code, this.tokens, 'del');
		row.append(code);
		return row;
	}
}

class LineNumber extends GutterMarker {
	override readonly elementClass = 'repository-file-tab__removed-number';

	constructor(readonly line: number) {
		super();
	}

	override eq(other: LineNumber): boolean {
		return other.line === this.line;
	}

	override toDOM(): Node {
		return document.createTextNode(String(this.line));
	}
}

class ChangeLabel extends WidgetType {
	override eq(): boolean {
		return true;
	}

	override toDOM(): HTMLElement {
		return changeLabel('Added');
	}
}

class AddedGutter extends GutterMarker {
	override readonly elementClass = 'repository-file-tab__added-number';
}

const ADDED_LINE = Decoration.line({ attributes: { 'data-change': 'addition' } });
const ADDED_LABEL = Decoration.widget({ widget: new ChangeLabel(), side: -1 });
const ADDED_GUTTER = new AddedGutter();
const CHANGED_WORD = Decoration.mark({ tagName: 'ins' });

function plainToken(text: string): readonly CodeToken[] {
	return [{ kind: 'plain', text }];
}

function codeTokens(language: string): Extension {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			lines: readonly (readonly CodeToken[])[];

			constructor(view: EditorView) {
				this.lines = highlightCodeLines(view.state.doc.toString(), language);
				this.decorations = tokenMarks(view, this.lines);
			}

			update(update: ViewUpdate): void {
				// ponytail: re-tokenizes the whole file per edit (~18 ms at 20k lines); tokenize from the edited line if huge files lag
				if (update.docChanged) {
					this.lines = highlightCodeLines(update.state.doc.toString(), language);
				}
				if (update.docChanged || update.viewportChanged) {
					this.decorations = tokenMarks(update.view, this.lines);
				}
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
}

const TOKEN_MARKS = new Map<string, Decoration>();

function tokenMark(kind: string): Decoration {
	let mark = TOKEN_MARKS.get(kind);
	if (!mark) {
		mark = Decoration.mark({ class: `tok-${kind}` });
		TOKEN_MARKS.set(kind, mark);
	}
	return mark;
}

function tokenMarks(view: EditorView, lines: readonly (readonly CodeToken[])[]): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const { doc } = view.state;
	let next = 1;
	for (const { from, to } of view.visibleRanges) {
		const last = doc.lineAt(to).number;
		for (let number = Math.max(next, doc.lineAt(from).number); number <= last; number += 1) {
			const line = doc.line(number);
			let offset = line.from;
			for (const token of lines[number - 1] ?? []) {
				const end = Math.min(offset + token.text.length, line.to);
				if (token.kind !== 'plain' && end > offset) builder.add(offset, end, tokenMark(token.kind));
				offset = end;
			}
		}
		next = last + 1;
	}
	return builder.finish();
}

export function repositoryFileTabRows(
	lineCount: number,
	diff: Pick<RepositoryDiff, 'lines'> | null,
): readonly RepositoryFileTabRow[] {
	const added = new Set<number>();
	const removedBefore = new Map<number, Extract<RepositoryFileTabRow, { kind: 'removed' }>[]>();
	let shift = 0;
	for (const line of diff?.lines ?? []) {
		if (line.kind === 'addition' && line.newLine !== null) {
			added.add(line.newLine);
			shift += 1;
		} else if (line.kind === 'deletion' && line.oldLine !== null) {
			const before = Math.min(line.oldLine + shift, lineCount + 1);
			const removed = { kind: 'removed', line: line.oldLine, text: line.text } as const;
			removedBefore.set(before, [...(removedBefore.get(before) ?? []), removed]);
			shift -= 1;
		}
	}
	const rows: RepositoryFileTabRow[] = [];
	for (let line = 1; line <= lineCount + 1; line += 1) {
		rows.push(...(removedBefore.get(line) ?? []));
		if (line <= lineCount) rows.push({ kind: 'line', line, added: added.has(line) });
	}
	return rows;
}

function isWorkstreamState(state: RepositoryViewState, workstreamId: string | null): boolean {
	return workstreamId === null || state.context?.workstreamId === workstreamId;
}

function branchDiff(
	state: RepositoryViewState,
	path: string,
	workstreamId: string | null,
): RepositoryDiff | null {
	if (!isWorkstreamState(state, workstreamId)) return null;
	return state.diffs.find((entry) => entry.path === path) ?? null;
}

function selectedContents(
	state: RepositoryViewState,
	path: string,
	workstreamId: string | null,
): string | null {
	if (!isWorkstreamState(state, workstreamId) || state.selectedPath !== path) return null;
	return state.selectedContents;
}

function treeDiffKey(
	state: RepositoryViewState,
	path: string,
	workstreamId: string | null,
): string | null {
	if (!isWorkstreamState(state, workstreamId)) return null;
	return JSON.stringify(branchDiff(state, path, workstreamId)?.lines ?? []);
}

function changedLineTokens(
	diff: Pick<RepositoryDiff, 'lines'>,
	language: string,
	source: readonly (readonly CodeToken[])[],
): Readonly<{
	added: ReadonlyMap<number, readonly CodeToken[]>;
	removed: ReadonlyMap<number, readonly CodeToken[]>;
}> {
	const lines = diff.lines;
	const diffTokens = diffLineTokens(lines, language);
	const tokens = markLineChanges(
		diffLineSides(lines),
		lines.map((line, index) => {
			const fileTokens = line.newLine === null ? undefined : source[line.newLine - 1];
			const current = fileTokens?.map((token) => token.text).join('') === line.text;
			return (line.kind === 'addition' && current ? fileTokens : diffTokens[index]) ?? [];
		}),
	);
	const added = new Map<number, readonly CodeToken[]>();
	const removed = new Map<number, readonly CodeToken[]>();
	for (const [index, line] of lines.entries()) {
		const lineTokens = tokens[index] ?? [];
		if (changeTag(line.kind) === 'ins' && line.newLine !== null)
			added.set(line.newLine, lineTokens);
		if (changeTag(line.kind) === 'del' && line.oldLine !== null)
			removed.set(line.oldLine, lineTokens);
	}
	return { added, removed };
}

function fillCode(code: HTMLElement, tokens: readonly CodeToken[], change: ChangeTag | null): void {
	if (tokens.length === 0) code.textContent = ' ';
	else code.append(...tokenSpans(tokens, change));
}

const added = (percent: number): string =>
	`color-mix(in srgb, var(--code-added) ${String(percent)}%, transparent)`;
const removed = (percent: number): string =>
	`color-mix(in srgb, var(--code-removed) ${String(percent)}%, transparent)`;

const FILE_TAB_THEME = EditorView.theme({
	'&': {
		minHeight: '0',
		flex: '1',
		color: 'var(--code-plain)',
		backgroundColor: 'var(--color-surface-50)',
		fontSize: 'var(--text-xs)',
	},
	'&.cm-focused': { outline: 'none' },
	'.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
	'.cm-content': { padding: '0.75rem 0', caretColor: 'var(--color-fg-default)' },
	'.cm-line': { padding: '0 1rem 0 0.25rem' },
	'.cm-cursor, .cm-dropCursor': {
		marginLeft: '-1px',
		borderLeft: '2px solid var(--color-fg-default)',
	},
	'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
		{ backgroundColor: 'color-mix(in srgb, var(--color-accent) 35%, transparent)' },
	'.cm-activeLine': { backgroundColor: 'transparent' },
	'&.cm-focused .cm-activeLine': {
		backgroundColor: 'color-mix(in srgb, var(--color-fg-default) 5%, transparent)',
	},
	'.cm-gutters': {
		border: 'none',
		backgroundColor: 'var(--color-surface-50)',
		color: 'var(--color-fg-tertiary)',
	},
	'.cm-lineNumbers .cm-gutterElement': {
		position: 'relative',
		padding: '0 0.75rem 0 0.5rem',
		fontVariantNumeric: 'tabular-nums',
	},
	'.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--color-fg-secondary)' },
	'.cm-placeholder': { color: 'var(--color-fg-tertiary)' },
	'.cm-line[data-change="addition"]': { backgroundColor: added(10) },
	'.cm-gutterElement.repository-file-tab__added-number': {
		backgroundColor: added(10),
		color: 'var(--color-success-content)',
	},
	'.cm-gutterElement.repository-file-tab__removed-number': {
		backgroundColor: removed(10),
		color: 'var(--color-error-content)',
	},
	'.cm-gutterElement.repository-file-tab__added-number::before, .cm-gutterElement.repository-file-tab__removed-number::before':
		{
			position: 'absolute',
			insetBlock: '0',
			left: '0',
			width: '0.25rem',
			content: '""',
		},
	'.cm-gutterElement.repository-file-tab__added-number::before': {
		background: 'var(--code-added)',
	},
	'.cm-gutterElement.repository-file-tab__removed-number::before': {
		background:
			'repeating-linear-gradient(to bottom, var(--code-removed) 0 1px, transparent 1px 2px)',
	},
	'.repository-file-tab__removed': {
		padding: '0 1rem 0 0.25rem',
		backgroundColor: removed(10),
		whiteSpace: 'pre',
		userSelect: 'none',
	},
	'ins, del': { textDecoration: 'none' },
	ins: { backgroundColor: 'color-mix(in srgb, var(--code-added) 28%, transparent)' },
	del: { backgroundColor: 'color-mix(in srgb, var(--code-removed) 28%, transparent)' },
	'.repository-file-tab__change-label': {
		position: 'absolute',
		width: '1px',
		height: '1px',
		overflow: 'hidden',
		clipPath: 'inset(50%)',
		whiteSpace: 'nowrap',
		userSelect: 'none',
	},
});

const REPOSITORY_FILE_TAB_STYLES = `
[data-malini-extension].repository-file-tab {
	position: relative;
	overflow: hidden;
	background: var(--color-surface-50);
}

[data-malini-extension] .repository-file-tab__body,
[data-malini-extension] .repository-file-tab__source {
	display: flex;
	min-height: 0;
	flex: 1;
	flex-direction: column;
}

[data-malini-extension][data-masked] .repository-file-tab__body {
	visibility: hidden;
}

[data-malini-extension] .repository-file-tab__body {
	position: relative;
}

[data-malini-extension] .repository-file-tab__map {
	position: absolute;
	inset-block: 0.25rem;
	right: 0;
	z-index: 2;
	width: 0.875rem;
	touch-action: none;
}

[data-malini-extension] .repository-file-tab__map[hidden] {
	display: none;
}

[data-malini-extension] .repository-file-tab__body:has(> .repository-file-tab__map:not([hidden])) :is(.cm-scroller, .repository-file-tab__prose) {
	scrollbar-width: none;
}

[data-malini-extension] .repository-file-tab__map-thumb {
	position: absolute;
	inset-inline: 0.1875rem;
	border-radius: 999px;
	background: color-mix(in srgb, var(--color-fg-default) 9%, transparent);
}

[data-malini-extension] .repository-file-tab__map:hover .repository-file-tab__map-thumb {
	background: color-mix(in srgb, var(--color-fg-default) 15%, transparent);
}

[data-malini-extension] .repository-file-tab__map[data-dragging] .repository-file-tab__map-thumb {
	background: color-mix(in srgb, var(--color-fg-default) 22%, transparent);
}

[data-malini-extension] .repository-file-tab__map-marks {
	position: absolute;
	inset: 0;
	pointer-events: none;
}

[data-malini-extension] .repository-file-tab__map-mark {
	position: absolute;
	inset-inline: 0.25rem;
	min-height: 3px;
	border-radius: 1px;
	background: var(--code-added);
}

[data-malini-extension] .repository-file-tab__map-mark[data-change='deletion'] {
	background: var(--code-removed);
}

[data-malini-extension] .repository-file-tab__source {
	isolation: isolate;
}

[data-malini-extension] .repository-file-tab__modes {
	position: absolute;
	top: 0.75rem;
	right: 1rem;
	z-index: 1;
	display: inline-flex;
	gap: 0.125rem;
	border: 0.5px solid var(--color-surface-50-border);
	border-radius: 9px;
	background: var(--color-surface-50);
	padding: 0.125rem;
}

[data-malini-extension] .repository-file-tab__mode {
	height: 1.5rem;
	border: 0;
	border-radius: 0.375rem;
	background: transparent;
	padding: 0 0.625rem;
	color: var(--color-fg-secondary);
	font-size: var(--text-2xs);
	font-weight: 500;
	white-space: nowrap;
	cursor: pointer;
	transition: color 150ms ease-in-out;
}

[data-malini-extension] .repository-file-tab__mode:hover,
[data-malini-extension] .repository-file-tab__mode[aria-pressed='true'] {
	background: var(--color-surface-150-hover);
	color: var(--color-fg-default);
}

[data-malini-extension] .repository-file-tab__prose {
	min-height: 0;
	flex: 1;
	overflow: auto;
	padding: 3rem 2rem 4.5rem;
	mask-image: linear-gradient(to bottom, transparent 1.5rem, black 3rem);
}

[data-malini-extension] .repository-file-tab__modes + .repository-file-tab__source .cm-scroller {
	mask-image: linear-gradient(to bottom, transparent 1.5rem, black 3rem);
	mask-position: 0 -3rem;
	mask-size: 100% calc(100% + 3rem);
	mask-repeat: no-repeat;
	animation: repository-file-tab-fade-in linear both;
	animation-timeline: scroll(self);
	animation-range: 0 3rem;
}

@keyframes repository-file-tab-fade-in {
	to {
		mask-position: 0 0;
	}
}

[data-malini-extension] .repository-file-tab__modes[hidden],
[data-malini-extension] .repository-file-tab__source[hidden],
[data-malini-extension] .repository-file-tab__prose[hidden] {
	display: none;
}

[data-malini-extension] .repository-file-tab__veil {
	position: absolute;
	inset: 0;
	display: grid;
	place-content: center;
	justify-items: center;
	gap: 0.75rem;
	padding: 1.5rem;
	text-align: center;
}

[data-malini-extension] .repository-file-tab__veil[hidden] {
	display: none;
}

[data-malini-extension] .repository-file-tab__reveal {
	border: 0.5px solid var(--color-border-subtle);
	border-radius: var(--radius-field, 0.5rem);
	background: var(--color-surface-elevated);
	padding: 0.25rem 0.75rem;
	color: var(--color-fg-default);
	font: inherit;
	font-size: var(--text-xs);
	cursor: pointer;
}

[data-malini-extension] .repository-file-tab__reveal:hover {
	background: var(--color-surface-100);
}

[data-malini-extension] .repository-file-tab__problem {
	flex: none;
	border-top: 1px solid var(--color-border-subtle);
	padding: 0.375rem 1rem;
	color: var(--color-error-content);
}

[data-malini-extension] .repository-file-tab__problem[hidden] {
	display: none;
}
`;
