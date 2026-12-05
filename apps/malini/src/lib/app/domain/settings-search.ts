import { SETTING_PLACES, SETTINGS_CATALOG, type SettingEntry } from '$contract/settings-catalog';

type Token = Readonly<{ text: string; weight: number }>;

const TITLE_WEIGHT = 3;
const TERM_WEIGHT = 2;
const LINE_WEIGHT = 1;

const FILLER = new Set([
	'a',
	'an',
	'the',
	'i',
	'me',
	'my',
	'it',
	'is',
	'to',
	'of',
	'for',
	'in',
	'on',
	'off',
	'with',
	'and',
	'or',
	'how',
	'do',
	'does',
	'can',
	'where',
	'what',
	'which',
	'want',
	'need',
	'make',
	'set',
	'change',
	'turn',
	'stop',
	'start',
	'enable',
	'disable',
	'setting',
	'settings',
	'please',
	'malini',
]);

export function normalizeSettingText(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/gu, ' ')
		.trim();
}

function wordsOf(text: string): readonly string[] {
	return normalizeSettingText(text).split(' ').filter(Boolean);
}

function tokensOf(entry: SettingEntry): readonly Token[] {
	const tokens = (texts: readonly string[], weight: number, joined: boolean): Token[] =>
		texts.flatMap((text) => {
			const words = wordsOf(text);
			const forms = joined && words.length > 1 ? [...words, words.join('')] : words;
			return forms.map((word) => ({ text: word, weight }));
		});
	return [
		...tokens([entry.title], TITLE_WEIGHT, true),
		...tokens(entry.terms, TERM_WEIGHT, true),
		...tokens([entry.line, SETTING_PLACES[entry.place].label], LINE_WEIGHT, false),
	];
}

const INDEX: ReadonlyMap<string, readonly Token[]> = new Map(
	SETTINGS_CATALOG.map((entry) => [entry.id, tokensOf(entry)]),
);

export function editDistance(a: string, b: string): number {
	const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
	for (let j = 1; j <= b.length; j += 1) rows[0]?.push(j);
	for (let i = 1; i <= a.length; i += 1) {
		for (let j = 1; j <= b.length; j += 1) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let best = Math.min(
				(rows[i - 1]?.[j] ?? 0) + 1,
				(rows[i]?.[j - 1] ?? 0) + 1,
				(rows[i - 1]?.[j - 1] ?? 0) + cost,
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				best = Math.min(best, (rows[i - 2]?.[j - 2] ?? 0) + 1);
			}
			rows[i]?.push(best);
		}
	}
	return rows[a.length]?.[b.length] ?? Math.max(a.length, b.length);
}

function isSubsequence(term: string, token: string): boolean {
	let at = 0;
	for (const char of token) if (char === term[at]) at += 1;
	return at === term.length;
}

function closeness(term: string, token: string): number {
	if (token === term) return 1;
	if (token.startsWith(term)) return 0.9;
	if (term.length >= 3 && token.includes(term)) return 0.7;
	if (token.length >= 3 && term.length - token.length <= 3 && term.startsWith(token)) return 0.6;
	const typos = term.length >= 6 ? 2 : term.length >= 4 ? 1 : 0;
	if (typos > 0 && editDistance(term, token) <= typos) return 0.6;
	if (term.length >= 5 && token.length > term.length) {
		if (editDistance(term, token.slice(0, term.length)) <= typos) return 0.5;
	}
	if (term.length >= 4 && isSubsequence(term, token)) return 0.3;
	return 0;
}

export function searchSettings(query: string, limit = 6): readonly SettingEntry[] {
	const terms = wordsOf(query).filter((word) => !FILLER.has(word));
	if (terms.length === 0) return [];
	const scored = SETTINGS_CATALOG.flatMap((entry) => {
		const tokens = INDEX.get(entry.id) ?? [];
		const scores = terms.map((term) =>
			Math.max(0, ...tokens.map((token) => closeness(term, token.text) * token.weight)),
		);
		const matched = scores.filter((score) => score > 0).length;
		const score = scores.reduce((sum, each) => sum + each, 0);
		return matched === 0 ? [] : [{ entry, matched, score }];
	});
	const whole = scored.filter((match) => match.matched === terms.length);
	return (whole.length > 0 ? whole : scored)
		.sort((a, b) => b.matched - a.matched || b.score - a.score)
		.slice(0, limit)
		.map(({ entry }) => entry);
}
