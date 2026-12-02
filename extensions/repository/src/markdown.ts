import DOMPurify from 'dompurify';
import { Marked, Renderer, type Token, type Tokens } from 'marked';
import {
	changedSpans,
	highlightCode,
	highlightCodeLines,
	resolveLanguage,
} from '@malini/extension-api';
import { changeLabel, tokenSpans } from './code-tokens.js';

export type MarkdownLink = Readonly<
	{ kind: 'web'; url: string } | { kind: 'heading'; slug: string } | { kind: 'file'; path: string }
>;

export type MarkdownChangeRow = Readonly<{ before: number | null; after: number | null }>;

export type MarkdownChanges = Readonly<{ before: string; rows: readonly MarkdownChangeRow[] }>;

type MediaUrl = (path: string) => string | null;

type SourceBlock = Readonly<{ line: number; top: number; bottom: number }>;

type SourceLines = Readonly<{ from: number; to: number }>;

type Change = 'addition' | 'deletion';

const MARKDOWN_FILE = /\.(?:md|markdown)$/iu;
const FRONT_MATTER = /^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/u;
const SOURCE_LINE = 'data-source-line';
const SOURCE_END = 'data-source-end';
const CODE_LINE = 'data-code-line';
const LIST_TEXT = 'data-list-text';
const CHANGE = 'data-change';
const OPENING_TAG = /^<[a-z][a-z\d]*/iu;
const TABLE_ROW = /<tr>/gu;
const WEB_LINK = /^https?:/iu;
const NOT_A_FILE = /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu;
const INLINE_MEDIA = /^(?:data|blob):/iu;
const CODE_LANGUAGE = /(?:^|\s)language-(\S+)/u;
const CHANGE_LABELS: Readonly<Record<Change, string>> = { addition: 'Added', deletion: 'Removed' };

const placed = new WeakMap<Token, SourceLines>();

const lined = new Marked({
	renderer: {
		paragraph(token) {
			return sourced(Renderer.prototype.paragraph.call(this, token), token);
		},
		heading(token) {
			return sourced(Renderer.prototype.heading.call(this, token), token);
		},
		hr(token) {
			return sourced(Renderer.prototype.hr.call(this, token), token);
		},
		html(token) {
			return sourced(Renderer.prototype.html.call(this, token), token);
		},
		listitem(item) {
			return sourced(Renderer.prototype.listitem.call(this, item), item);
		},
		code(token) {
			const first = (placed.get(token)?.from ?? 0) + (token.codeBlockStyle === 'indented' ? 0 : 1);
			return sourced(
				Renderer.prototype.code.call(this, token),
				token,
				` ${CODE_LINE}="${String(first)}"`,
			);
		},
		table(token) {
			const lines = placed.get(token);
			const html = Renderer.prototype.table.call(this, token);
			if (!lines) return html;
			let row = 0;
			return html.replace(TABLE_ROW, () => {
				const from = row === 0 ? lines.from : lines.from + 1 + row;
				row += 1;
				return `<tr ${sourceAttributes({ from, to: row === 1 ? from + 2 : from + 1 })}>`;
			});
		},
	},
});

export function isMarkdownFile(path: string): boolean {
	return MARKDOWN_FILE.test(path);
}

export function renderMarkdown(
	source: string,
	documentPath: string,
	mediaUrl: MediaUrl,
): DocumentFragment {
	const template = document.createElement('template');
	template.innerHTML = DOMPurify(window).sanitize(linedHtml(source.replace(/\r\n?/gu, '\n')));
	for (const code of template.content.querySelectorAll('pre > code')) {
		const text = code.textContent ?? '';
		const language = resolveLanguage(CODE_LANGUAGE.exec(code.className)?.[1], text);
		const first = code.parentElement?.getAttribute(CODE_LINE);
		if (first) code.replaceChildren(...codeLines(text, language, Number(first)));
		else code.replaceChildren(...tokenSpans(highlightCode(text, language)));
	}
	for (const item of template.content.querySelectorAll(`li[${SOURCE_LINE}]`)) wrapListText(item);
	for (const image of template.content.querySelectorAll('img')) {
		const url = imageUrl(image.getAttribute('src') ?? '', documentPath, mediaUrl);
		if (url === null) {
			image.replaceWith(image.alt);
			continue;
		}
		image.src = url;
		image.loading = 'eager';
		image.decoding = 'async';
		image.addEventListener('error', () => image.replaceWith(image.alt), { once: true });
	}
	return template.content;
}

export function renderMarkdownChanges(
	source: string,
	changes: MarkdownChanges | null,
	documentPath: string,
	mediaUrl: MediaUrl,
): DocumentFragment {
	const after = renderMarkdown(source, documentPath, mediaUrl);
	if (!changes) return after;
	const at = new Map<number, number>();
	const was = new Map<number, number>();
	const kept = new Map<number, number>();
	const added = new Set<number>();
	const removed = new Set<number>();
	for (const [index, row] of changes.rows.entries()) {
		if (row.after !== null) at.set(row.after, index);
		if (row.before !== null) was.set(row.before, index);
		if (row.after !== null && row.before !== null) kept.set(row.before, row.after);
		else if (row.after !== null) added.add(row.after);
		else if (row.before !== null) removed.add(row.before);
	}
	const cut =
		removed.size === 0
			? []
			: sourceLeaves(renderMarkdown(changes.before, documentPath, mediaUrl)).filter((leaf) =>
					touches(leaf, removed),
				);
	const reworded = new Set(
		cut.flatMap((leaf) => linesOf(leaf).flatMap((line) => kept.get(line) ?? [])),
	);
	const shown = sourceLeaves(after);
	for (const leaf of shown) {
		if (touches(leaf, added) || touches(leaf, reworded)) leaf.setAttribute(CHANGE, 'addition');
	}
	placeCuts(after, shown, cut, at, was);
	markChangedWords(sourceLeaves(after));
	for (const leaf of after.querySelectorAll(`[${CHANGE}]`)) labelChange(leaf);
	return after;
}

export function markdownLineAt(article: ParentNode, y: number): number {
	const blocks = sourceBlocks(article);
	const below = blocks.findIndex((block) => block.bottom > y);
	const index = below === -1 ? blocks.length - 1 : below;
	const block = blocks[index];
	if (!block) return 1;
	const next = blocks[index + 1]?.line ?? block.line + 1;
	const progress = Math.min(1, Math.max(0, (y - block.top) / (block.bottom - block.top)));
	return block.line + Math.floor(progress * (next - block.line));
}

export function markdownLineTop(article: ParentNode, line: number): number | null {
	const blocks = sourceBlocks(article);
	let index = -1;
	for (const [candidate, block] of blocks.entries()) {
		if (block.line <= line) index = candidate;
	}
	const block = blocks[index];
	if (!block) return null;
	const next = blocks[index + 1]?.line ?? block.line + 1;
	const progress = Math.min(1, (line - block.line) / Math.max(1, next - block.line));
	return block.top + progress * (block.bottom - block.top);
}

export function markdownLink(href: string, documentPath: string): MarkdownLink | null {
	if (href.startsWith('#')) return { kind: 'heading', slug: decoded(href.slice(1)) };
	if (WEB_LINK.test(href)) return { kind: 'web', url: href };
	const path = linkedPath(href, documentPath);
	return path === null ? null : { kind: 'file', path };
}

export function markdownHeading(root: ParentNode, slug: string): Element | null {
	const seen = new Map<string, number>();
	for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
		if (heading.closest(`[${CHANGE}='deletion']`)) continue;
		const base = headingSlug(heading.textContent ?? '');
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		if ((count === 0 ? base : `${base}-${String(count)}`) === slug) return heading;
	}
	return null;
}

function linedHtml(text: string): string {
	const content = text.replace(FRONT_MATTER, '');
	const tokens = lined.lexer(content);
	placeTokens(tokens, content, 1 + newlines(text, 0, text.length - content.length));
	return lined.parser(tokens);
}

function placeTokens(tokens: readonly Token[], text: string, first: number): void {
	let line = first;
	let counted = 0;
	let cursor = 0;
	for (const token of tokens) {
		const at = text.indexOf(token.raw, cursor);
		const start = at === -1 ? cursor : at;
		line += newlines(text, counted, start);
		counted = start;
		if (at !== -1) cursor = at + token.raw.length;
		const raw = token.raw.trimEnd();
		placed.set(token, { from: line, to: line + 1 + newlines(raw, 0, raw.length) });
		if (isList(token)) placeTokens(token.items, token.raw, line);
		if (holdsBlocks(token)) placeTokens(token.tokens, token.text, line);
	}
}

function isList(token: Token): token is Tokens.List {
	return token.type === 'list';
}

function holdsBlocks(token: Token): token is Tokens.ListItem | Tokens.Blockquote {
	return token.type === 'list_item' || token.type === 'blockquote';
}

function sourced(html: string, token: Token, extra = ''): string {
	const lines = placed.get(token);
	if (!lines) return html;
	return html.replace(OPENING_TAG, `$& ${sourceAttributes(lines)}${extra}`);
}

function sourceAttributes({ from, to }: SourceLines): string {
	return `${SOURCE_LINE}="${String(from)}" ${SOURCE_END}="${String(to)}"`;
}

function codeLines(text: string, language: string, first: number): HTMLElement[] {
	return highlightCodeLines(text.replace(/\n$/u, ''), language).map((tokens, index) => {
		const line = document.createElement('span');
		line.setAttribute(SOURCE_LINE, String(first + index));
		line.setAttribute(SOURCE_END, String(first + index + 1));
		line.append(...tokenSpans(tokens), '\n');
		return line;
	});
}

function wrapListText(item: Element): void {
	const nested = [...item.children].find((child) => child.querySelector(`[${SOURCE_LINE}]`));
	if (!nested) return;
	const lead: ChildNode[] = [];
	for (const node of item.childNodes) {
		if (node === nested || (node instanceof Element && node.hasAttribute(SOURCE_LINE))) break;
		lead.push(node);
	}
	if (lead.every((node) => node.textContent?.trim() === '' && !(node instanceof Element))) return;
	const text = document.createElement('div');
	text.setAttribute(LIST_TEXT, '');
	text.setAttribute(SOURCE_LINE, item.getAttribute(SOURCE_LINE) ?? '');
	const below = nested.hasAttribute(SOURCE_LINE)
		? nested
		: nested.querySelector(`[${SOURCE_LINE}]`);
	text.setAttribute(SOURCE_END, below?.getAttribute(SOURCE_LINE) ?? '');
	lead[0]?.before(text);
	text.append(...lead);
}

function sourceLeaves(root: ParentNode): Element[] {
	return [...root.querySelectorAll(`[${SOURCE_LINE}]`)].filter(
		(element) => !element.querySelector(`[${SOURCE_LINE}]`),
	);
}

function linesOf(leaf: Element): number[] {
	const from = Number(leaf.getAttribute(SOURCE_LINE));
	const to = Number(leaf.getAttribute(SOURCE_END));
	return Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
}

function touches(leaf: Element, lines: ReadonlySet<number>): boolean {
	return linesOf(leaf).some((line) => lines.has(line));
}

function placeCuts(
	root: DocumentFragment,
	shown: readonly Element[],
	cut: readonly Element[],
	at: ReadonlyMap<number, number>,
	was: ReadonlyMap<number, number>,
): void {
	const order = (leaf: Element, lines: ReadonlyMap<number, number>): number =>
		lines.get(Number(leaf.getAttribute(SOURCE_LINE))) ?? Number.POSITIVE_INFINITY;
	const shells = new Map<Element, Element>();
	const lastAfter = new Map<Node, ChildNode>();
	const insertAfter = (anchor: ChildNode, node: ChildNode): void => {
		(lastAfter.get(anchor) ?? anchor).after(node);
		lastAfter.set(anchor, node);
	};
	for (const leaf of cut) {
		const copy = leaf.cloneNode(true);
		if (!(copy instanceof Element)) continue;
		copy.setAttribute(CHANGE, 'deletion');
		const position = order(leaf, was);
		const nextIndex = shown.findIndex((candidate) => order(candidate, at) >= position);
		const next = nextIndex === -1 ? null : (shown[nextIndex] ?? null);
		const previous = shown[(nextIndex === -1 ? shown.length : nextIndex) - 1] ?? null;
		const context = ancestry(leaf);
		if (next && sameAncestry(ancestry(next), context)) next.before(copy);
		else if (previous && sameAncestry(ancestry(previous), context)) insertAfter(previous, copy);
		else {
			const top = shelled(leaf, copy, shells);
			if (!top) continue;
			if (next) topLevel(next, root).before(top);
			else if (previous) insertAfter(topLevel(previous, root), top);
			else root.append(top);
		}
	}
}

function ancestry(element: Element): string[] {
	const names: string[] = [];
	for (let parent = element.parentElement; parent; parent = parent.parentElement) {
		names.push(parent.tagName);
	}
	return names;
}

function sameAncestry(left: readonly string[], right: readonly string[]): boolean {
	return left.length === right.length && left.every((name, index) => name === right[index]);
}

function topLevel(element: Element, root: ParentNode): ChildNode {
	let top: Element = element;
	while (top.parentElement && top.parentNode !== root) top = top.parentElement;
	return top;
}

function shelled(leaf: Element, copy: Element, shells: Map<Element, Element>): Element | null {
	let inner = copy;
	for (let parent = leaf.parentElement; parent; parent = parent.parentElement) {
		const shell = shells.get(parent);
		if (shell) {
			shell.append(inner);
			return null;
		}
		const fresh = parent.cloneNode(false);
		if (!(fresh instanceof Element)) return null;
		shells.set(parent, fresh);
		fresh.append(inner);
		inner = fresh;
	}
	return inner;
}

function markChangedWords(leaves: readonly Element[]): void {
	let removed: Element[] = [];
	let added: Element[] = [];
	const pairRun = (): void => {
		for (const [index, before] of removed.entries()) {
			const after = added[index];
			if (!after || after.tagName !== before.tagName) continue;
			const spans = changedSpans(before.textContent ?? '', after.textContent ?? '');
			if (!spans) continue;
			markText(before, spans.before, 'del');
			markText(after, spans.after, 'ins');
		}
		removed = [];
		added = [];
	};
	for (const leaf of leaves) {
		const change = leaf.getAttribute(CHANGE);
		if (change === null || (change === 'deletion' && added.length > 0)) pairRun();
		if (change === 'deletion') removed.push(leaf);
		if (change === 'addition') added.push(leaf);
	}
	pairRun();
}

function markText(
	element: Element,
	spans: readonly (readonly [number, number])[],
	tag: 'ins' | 'del',
): void {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	const texts: Text[] = [];
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node instanceof Text) texts.push(node);
	}
	let offset = 0;
	for (const text of texts) {
		const start = offset;
		offset += text.data.length;
		const cuts = spans
			.filter(([from, to]) => to > start && from < offset)
			.map(([from, to]) => [Math.max(from, start) - start, Math.min(to, offset) - start] as const)
			.reverse();
		for (const [from, to] of cuts) {
			const middle = text.splitText(from);
			middle.splitText(to - from);
			const mark = document.createElement(tag);
			middle.replaceWith(mark);
			mark.append(middle);
		}
	}
}

function labelChange(leaf: Element): void {
	const change = leaf.getAttribute(CHANGE);
	if (change !== 'addition' && change !== 'deletion') return;
	const host = leaf.tagName === 'TR' ? (leaf.firstElementChild ?? leaf) : leaf;
	host.prepend(changeLabel(CHANGE_LABELS[change]));
}

function newlines(text: string, from: number, to: number): number {
	let count = 0;
	for (let at = text.indexOf('\n', from); at !== -1 && at < to; at = text.indexOf('\n', at + 1)) {
		count += 1;
	}
	return count;
}

function sourceBlocks(article: ParentNode): SourceBlock[] {
	const blocks: SourceBlock[] = [];
	for (const element of sourceLeaves(article)) {
		if (element.closest(`[${CHANGE}='deletion']`)) continue;
		const box = element.getBoundingClientRect();
		if (box.height === 0) continue;
		blocks.push({
			line: Number(element.getAttribute(SOURCE_LINE)),
			top: box.top,
			bottom: box.bottom,
		});
	}
	return blocks;
}

function headingSlug(text: string): string {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
		.replace(/ /gu, '-');
}

function imageUrl(src: string, documentPath: string, mediaUrl: MediaUrl): string | null {
	if (INLINE_MEDIA.test(src)) return src;
	const path = linkedPath(src, documentPath);
	return path === null ? null : mediaUrl(path);
}

function linkedPath(href: string, documentPath: string): string | null {
	const target = href.replace(/[?#].*$/su, '');
	if (target === '' || NOT_A_FILE.test(target)) return null;
	try {
		const base = new URL(documentPath.split('/').map(encodeURIComponent).join('/'), 'file:///');
		const path = decodeURIComponent(new URL(target, base).pathname);
		const linked = documentPath.startsWith('/') ? path : path.replace(/^\/+/u, '');
		return linked === '' || linked.endsWith('/') ? null : linked;
	} catch {
		return null;
	}
}

function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

const ARTICLE = '[data-malini-extension] .repository-file-tab__article';

export const MARKDOWN_ARTICLE_STYLES = `
${ARTICLE} {
	--markdown-well: color-mix(in srgb, var(--color-surface-100) 50%, var(--color-surface-50));
	max-width: 42.5rem;
	margin: 0 auto;
	color: var(--color-fg-default);
	font-family: 'Inter Variable', var(--font-sans);
	font-size: 1rem;
	font-optical-sizing: auto;
	line-height: 1.65;
	overflow-wrap: break-word;
	-webkit-font-smoothing: antialiased;
	text-rendering: optimizeLegibility;
}

${ARTICLE} > :first-child {
	margin-top: 0;
}

${ARTICLE} p {
	margin: 0 0 1.625rem;
	line-height: 1.75rem;
}

${ARTICLE} :is(h1, h2, h3, h4, h5, h6) {
	color: var(--color-fg-agent-message-strong);
	font-family: inherit;
	font-weight: 550;
	line-height: 1.75rem;
	scroll-margin-top: 3rem;
}

${ARTICLE} h1 {
	margin: 3.5rem 0 1.25rem;
	font-size: 1.25rem;
	font-weight: 600;
	letter-spacing: -0.011em;
}

${ARTICLE} h2 {
	margin: 3.5rem 0 1.25rem;
	font-size: 1.0625rem;
	letter-spacing: -0.006em;
}

${ARTICLE} h3 {
	margin: 2.25rem 0 0.75rem;
	font-size: 1rem;
}

${ARTICLE} :is(h4, h5, h6) {
	margin: 1.75rem 0 0.5rem;
	font-size: 1rem;
}

${ARTICLE} a {
	color: var(--color-fg-agent-message-strong);
	text-decoration: underline;
	text-decoration-color: color-mix(in srgb, currentColor 24%, transparent);
	text-decoration-thickness: 1.5px;
	text-underline-offset: 3px;
	transition: text-decoration-color 140ms ease;
}

${ARTICLE} a:hover,
${ARTICLE} a:focus-visible {
	text-decoration-color: currentColor;
}

${ARTICLE} a:focus-visible {
	border-radius: 2px;
	outline: 2px solid var(--color-brand);
	outline-offset: 2px;
}

${ARTICLE} strong {
	font-weight: 600;
}

${ARTICLE} em {
	font-family: Georgia, 'Times New Roman', serif;
	font-size: 0.98em;
	font-style: italic;
}

${ARTICLE} :not(pre) > code {
	border: 1px solid var(--color-border-default);
	border-radius: 3px;
	background: var(--markdown-well);
	padding: 1px 6px;
	font-family: var(--font-mono);
	font-size: 0.86em;
	line-height: 1;
}

${ARTICLE} :is(ul, ol) {
	margin: 0 0 1.625rem;
	padding-left: 2.25rem;
}

${ARTICLE} ul {
	list-style: disc;
	padding-left: 1.5rem;
}

${ARTICLE} ol {
	list-style: decimal;
}

${ARTICLE} li {
	margin-bottom: 0.5rem;
	padding-left: 2px;
	line-height: 1.75rem;
}

${ARTICLE} li::marker {
	color: var(--color-fg-agent-message-strong);
	font-weight: 600;
}

${ARTICLE} ol > li::marker {
	font-size: 0.82em;
}

${ARTICLE} ul > li::marker {
	color: var(--color-fg-tertiary);
}

${ARTICLE} li > :is(ul, ol) {
	margin-top: 0.5rem;
}

${ARTICLE} li > :is(p, ul, ol, pre, blockquote):last-child {
	margin-bottom: 0;
}

${ARTICLE} li:has(> input[type='checkbox']),
${ARTICLE} li:has(> :is(p, [data-list-text]) > input[type='checkbox']) {
	list-style: none;
}

${ARTICLE} li input[type='checkbox'] {
	margin: 0 0.5rem 0 -1.375rem;
	opacity: 1;
	vertical-align: -0.0625rem;
}

${ARTICLE} blockquote {
	position: relative;
	margin: 0 0 1.875rem;
	padding: 0.625rem 0 0.625rem 1.25rem;
	color: var(--color-fg-secondary);
	font-family: 'STIX Two Text Variable', ui-serif, Georgia, serif;
	font-size: 1.24em;
	font-style: italic;
	line-height: 2.125rem;
}

${ARTICLE} blockquote::before {
	position: absolute;
	top: 0.375rem;
	bottom: 0.375rem;
	left: 0;
	width: 3px;
	border-radius: 999px;
	background: var(--color-surface-invert);
	content: '';
}

${ARTICLE} blockquote p {
	margin: 0;
	color: inherit;
}

${ARTICLE} blockquote p + p {
	margin-top: 0.75rem;
}

${ARTICLE} blockquote em {
	font-family: inherit;
	font-size: inherit;
}

${ARTICLE} hr {
	height: 1px;
	margin: 2.5rem 0;
	border: 0;
	background: var(--color-border-default);
}

${ARTICLE} pre {
	margin: 0 0 1.625rem;
	overflow-x: auto;
	border-radius: 0.5rem;
	background: var(--markdown-well);
	box-shadow: inset 0 0 0 0.5px var(--color-border-default);
	padding: 1rem 1.125rem;
	color: var(--code-plain);
	font-family: var(--font-mono);
	font-size: 0.84375rem;
	font-variant-ligatures: none;
	line-height: 1.375rem;
}

${ARTICLE} pre code {
	font: inherit;
}

${ARTICLE} :is(img, video) {
	max-width: 100%;
	height: auto;
	margin: 0.5rem 0 1.625rem;
	border-radius: 1rem;
}

${ARTICLE} table {
	width: 100%;
	margin: 0 0 1.625rem;
	border-collapse: collapse;
	font-size: 0.9375rem;
}

${ARTICLE} :is(th, td) {
	border: 1px solid var(--color-border-subtle);
	padding: 0.5rem 0.625rem;
	line-height: 1.5rem;
	text-align: left;
}

${ARTICLE} th {
	background: var(--markdown-well);
	font-size: 0.8125rem;
	font-weight: 550;
}

${ARTICLE} [data-change]:not(tr) {
	--markdown-change: color-mix(in srgb, var(--code-added) 10%, transparent);
	border-radius: 0.25rem;
	background: var(--markdown-change);
	box-shadow: 0 0 0 0.375rem var(--markdown-change);
}

${ARTICLE} [data-change='deletion']:not(tr) {
	--markdown-change: color-mix(in srgb, var(--code-removed) 10%, transparent);
}

${ARTICLE} tr[data-change] > :is(td, th) {
	background: color-mix(in srgb, var(--code-added) 10%, transparent);
}

${ARTICLE} tr[data-change='deletion'] > :is(td, th) {
	background: color-mix(in srgb, var(--code-removed) 10%, transparent);
}

${ARTICLE} pre [${SOURCE_LINE}] {
	display: block;
	margin-inline: -1.125rem;
	padding-inline: 1.125rem;
}

${ARTICLE} pre [data-change] {
	border-radius: 0;
	box-shadow: none;
}

${ARTICLE} :is(ins, del) {
	border-radius: 0.1875rem;
	color: inherit;
	text-decoration: none;
}

${ARTICLE} ins {
	background: color-mix(in srgb, var(--code-added) 28%, transparent);
}

${ARTICLE} del {
	background: color-mix(in srgb, var(--code-removed) 28%, transparent);
}

${ARTICLE} .repository-file-tab__change-label {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
	user-select: none;
}

@media (prefers-reduced-motion: reduce) {
	${ARTICLE} a {
		transition: none;
	}
}
`;
