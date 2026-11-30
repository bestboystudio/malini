import { describe, expect, it } from 'vitest';
import { pageMenu, type PageHistory, type PageMenu, type PageMenuParams } from './page-menu';

const PAGE = 'https://example.com/docs';
const NO_EDITS = { canCut: false, canCopy: false, canPaste: false, canSelectAll: false };

function params(overrides: Partial<PageMenuParams> = {}): PageMenuParams {
	return {
		pageURL: PAGE,
		linkURL: '',
		srcURL: '',
		mediaType: 'none',
		selectionText: '',
		isEditable: false,
		misspelledWord: '',
		dictionarySuggestions: [],
		editFlags: NO_EDITS,
		...overrides,
	};
}

const HISTORY: PageHistory = { canGoBack: true, canGoForward: false };

function labels(menu: PageMenu): string[][] {
	return menu.map((group) => group.map(({ label, enabled }) => (enabled ? label : `(${label})`)));
}

describe('pageMenu', () => {
	it('offers navigation and Inspect Element on the page itself', () => {
		expect(labels(pageMenu(params(), HISTORY))).toEqual([
			['Back', '(Forward)', 'Reload'],
			['Inspect Element'],
		]);
	});

	it('opens a link in a background tab, the default browser, or copies it', () => {
		const menu = pageMenu(params({ linkURL: 'https://example.com/next' }), HISTORY);
		expect(labels(menu)).toEqual([
			['Open Link in New Tab', 'Open Link in Default Browser', 'Copy Link Address'],
			['Inspect Element'],
		]);
		expect(menu[0]?.map(({ action }) => action)).toEqual([
			{ kind: 'open-tab', url: 'https://example.com/next', background: true },
			{ kind: 'open-externally', url: 'https://example.com/next' },
			{ kind: 'copy-text', text: 'https://example.com/next' },
		]);
	});

	it('keeps a worktree link out of the default browser and other worktrees out of tabs', () => {
		const page = 'malini-worktree://a/index.html';
		expect(
			labels(
				pageMenu(params({ pageURL: page, linkURL: 'malini-worktree://a/b.html' }), HISTORY),
			)[0],
		).toEqual(['Open Link in New Tab', 'Copy Link Address']);
		expect(
			labels(pageMenu(params({ pageURL: page, linkURL: 'malini-worktree://b/' }), HISTORY))[0],
		).toEqual(['Copy Link Address']);
		expect(labels(pageMenu(params({ linkURL: 'mailto:a@example.com' }), HISTORY))[0]).toEqual([
			'Copy Link Address',
		]);
	});

	it('offers the image items for an image', () => {
		const menu = pageMenu(
			params({ mediaType: 'image', srcURL: 'https://example.com/a.png' }),
			HISTORY,
		);
		expect(labels(menu)).toEqual([
			['Open Image in New Tab', 'Copy Image', 'Copy Image Address'],
			['Inspect Element'],
		]);
		expect(menu[0]?.[2]?.action).toEqual({ kind: 'copy-text', text: 'https://example.com/a.png' });
	});

	it('copies a selection and searches Google for it in a foreground tab', () => {
		const selection = `  ${'word '.repeat(12)}\n end  `;
		const menu = pageMenu(params({ selectionText: selection }), HISTORY);
		const collapsed = `${'word '.repeat(12)}end`;
		expect(labels(menu)).toEqual([
			['Copy'],
			[`Search Google for “${collapsed.slice(0, 50)}…”`],
			['Inspect Element'],
		]);
		expect(menu[1]?.[0]?.action).toEqual({
			kind: 'open-tab',
			url: `https://www.google.com/search?q=${collapsed.replaceAll(' ', '+')}`,
			background: false,
		});
	});

	it('follows the edit flags in a field', () => {
		const menu = pageMenu(
			params({
				isEditable: true,
				editFlags: { canCut: false, canCopy: false, canPaste: true, canSelectAll: true },
			}),
			HISTORY,
		);
		expect(labels(menu)).toEqual([
			['(Cut)', '(Copy)', 'Paste', 'Paste and Match Style', 'Select All'],
			['Inspect Element'],
		]);
	});

	it('puts spelling suggestions first for a misspelled word', () => {
		const menu = pageMenu(
			params({
				isEditable: true,
				misspelledWord: 'teh',
				dictionarySuggestions: ['the', 'ten'],
				editFlags: { ...NO_EDITS, canSelectAll: true },
			}),
			HISTORY,
		);
		expect(labels(menu)[0]).toEqual(['the', 'ten', 'Add to Dictionary']);
		expect(menu[0]?.map(({ action }) => action)).toEqual([
			{ kind: 'replace-misspelling', word: 'the' },
			{ kind: 'replace-misspelling', word: 'ten' },
			{ kind: 'learn-spelling', word: 'teh' },
		]);
	});

	it('offers your saved details in a contact field, never in a password field', () => {
		const field = (formControlType: string): PageMenuParams =>
			params({ isEditable: true, formControlType });
		const fill = ['Fill In My Details'];

		expect(labels(pageMenu(field('input-email'), HISTORY, true))).toContainEqual(fill);
		expect(labels(pageMenu(field('select-one'), HISTORY, true))).toContainEqual(fill);
		expect(labels(pageMenu(field('input-password'), HISTORY, true))).not.toContainEqual(fill);
		expect(labels(pageMenu(field('text-area'), HISTORY, true))).not.toContainEqual(fill);
		expect(labels(pageMenu(field('input-email'), HISTORY, false))).not.toContainEqual(fill);
	});
});
