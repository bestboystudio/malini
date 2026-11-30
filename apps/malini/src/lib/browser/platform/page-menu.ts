import { isAllowedNavigation } from './url';

export type PageMenuParams = Readonly<{
	pageURL: string;
	linkURL: string;
	srcURL: string;
	mediaType: string;
	selectionText: string;
	isEditable: boolean;
	formControlType?: string;
	misspelledWord: string;
	dictionarySuggestions: readonly string[];
	editFlags: Readonly<{
		canCut: boolean;
		canCopy: boolean;
		canPaste: boolean;
		canSelectAll: boolean;
	}>;
}>;

export type PageHistory = Readonly<{ canGoBack: boolean; canGoForward: boolean }>;

export type PageMenuAction =
	| Readonly<{
			kind:
				| 'back'
				| 'forward'
				| 'reload'
				| 'cut'
				| 'copy'
				| 'paste'
				| 'paste-and-match-style'
				| 'select-all'
				| 'copy-image'
				| 'fill-details'
				| 'inspect';
	  }>
	| Readonly<{ kind: 'open-tab'; url: string; background: boolean }>
	| Readonly<{ kind: 'open-externally'; url: string }>
	| Readonly<{ kind: 'copy-text'; text: string }>
	| Readonly<{ kind: 'replace-misspelling'; word: string }>
	| Readonly<{ kind: 'learn-spelling'; word: string }>;

export type PageMenuItem = Readonly<{ label: string; enabled: boolean; action: PageMenuAction }>;

export type PageMenu = readonly (readonly PageMenuItem[])[];

const DETAIL_CONTROLS: ReadonlySet<string> = new Set([
	'input-text',
	'input-email',
	'input-telephone',
	'input-url',
	'select-one',
]);
const SEARCH_URL = 'https://www.google.com/search';
const MAX_SEARCH_LABEL = 50;

export function pageMenu(
	params: PageMenuParams,
	history: PageHistory,
	detailsSaved = false,
): PageMenu {
	const selection = params.selectionText.replace(/\s+/gu, ' ').trim();
	const image = params.mediaType === 'image' && params.srcURL !== '';
	const plain = params.linkURL === '' && !image && !params.isEditable && selection === '';
	const groups: PageMenu = [
		spellingItems(params),
		params.linkURL === '' ? [] : linkItems(params.pageURL, params.linkURL),
		image ? imageItems(params.pageURL, params.srcURL) : [],
		editingItems(params, selection),
		detailsSaved && DETAIL_CONTROLS.has(params.formControlType ?? '')
			? [item('Fill In My Details', { kind: 'fill-details' })]
			: [],
		selection === '' ? [] : [searchItem(selection)],
		plain ? navigationItems(history) : [],
		[item('Inspect Element', { kind: 'inspect' })],
	];
	return groups.filter((group) => group.length > 0);
}

function spellingItems({
	isEditable,
	misspelledWord,
	dictionarySuggestions,
}: PageMenuParams): readonly PageMenuItem[] {
	if (!isEditable || misspelledWord === '') return [];
	return [
		...dictionarySuggestions.map((word) => item(word, { kind: 'replace-misspelling', word })),
		item('Add to Dictionary', { kind: 'learn-spelling', word: misspelledWord }),
	];
}

function linkItems(pageURL: string, url: string): readonly PageMenuItem[] {
	return [
		...(isAllowedNavigation(pageURL, url)
			? [item('Open Link in New Tab', { kind: 'open-tab', url, background: true })]
			: []),
		...(isWebUrl(url)
			? [item('Open Link in Default Browser', { kind: 'open-externally', url })]
			: []),
		item('Copy Link Address', { kind: 'copy-text', text: url }),
	];
}

function imageItems(pageURL: string, url: string): readonly PageMenuItem[] {
	return [
		...(isAllowedNavigation(pageURL, url)
			? [item('Open Image in New Tab', { kind: 'open-tab', url, background: true })]
			: []),
		item('Copy Image', { kind: 'copy-image' }),
		item('Copy Image Address', { kind: 'copy-text', text: url }),
	];
}

function editingItems(
	{ isEditable, editFlags }: PageMenuParams,
	selection: string,
): readonly PageMenuItem[] {
	if (!isEditable) return selection === '' ? [] : [item('Copy', { kind: 'copy' })];
	return [
		item('Cut', { kind: 'cut' }, editFlags.canCut),
		item('Copy', { kind: 'copy' }, editFlags.canCopy),
		item('Paste', { kind: 'paste' }, editFlags.canPaste),
		item('Paste and Match Style', { kind: 'paste-and-match-style' }, editFlags.canPaste),
		item('Select All', { kind: 'select-all' }, editFlags.canSelectAll),
	];
}

function searchItem(selection: string): PageMenuItem {
	const url = new URL(SEARCH_URL);
	url.searchParams.set('q', selection);
	const characters = [...selection];
	const shown =
		characters.length > MAX_SEARCH_LABEL
			? `${characters.slice(0, MAX_SEARCH_LABEL).join('')}…`
			: selection;
	return item(`Search Google for “${shown}”`, {
		kind: 'open-tab',
		url: url.href,
		background: false,
	});
}

function navigationItems({ canGoBack, canGoForward }: PageHistory): readonly PageMenuItem[] {
	return [
		item('Back', { kind: 'back' }, canGoBack),
		item('Forward', { kind: 'forward' }, canGoForward),
		item('Reload', { kind: 'reload' }),
	];
}

function isWebUrl(url: string): boolean {
	return /^https?:/iu.test(url);
}

function item(label: string, action: PageMenuAction, enabled = true): PageMenuItem {
	return { label, enabled, action };
}
