import { BROWSER_WORKTREE_SCHEME } from '$contract/browser';
import { isPrivateSite } from './url';

export type PersonalKind =
	| 'email'
	| 'phone'
	| 'card'
	| 'iban'
	| 'name'
	| 'address'
	| 'birthday'
	| 'id'
	| 'password'
	| 'username'
	| 'saved';

export interface PersonalValue {
	readonly value: string;
	readonly kind: PersonalKind;
}

export interface PersonalSpan {
	readonly start: number;
	readonly end: number;
	readonly kind: PersonalKind;
}

export interface Hiding {
	readonly patterns: boolean;
	readonly values: readonly PersonalValue[];
}

export const MIN_HIDDEN_LENGTH = 4;

const LABELS: Readonly<Record<PersonalKind, string>> = {
	email: 'email',
	phone: 'phone',
	card: 'card',
	iban: 'IBAN',
	name: 'name',
	address: 'address',
	birthday: 'birthday',
	id: 'ID',
	password: 'password',
	username: 'username',
	saved: 'your details',
};

const EMAIL = /[\p{L}\p{N}._%+-]+(?:@|%40)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(\p{L}{2,})/gu;
const FILE_SUFFIX = /^(?:png|jpe?g|gif|webp|svg|avif|ico|css|js|mjs|cjs|ts|json|map|woff2?)$/iu;
const IBAN = /(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}(?![\p{L}\p{N}])/gu;
const CARD = /(?<![\p{L}\p{N}+])[2-6]\d{3}(?:[ -]?\d){9,15}(?![\p{L}\p{N}])/gu;
const PHONE =
	/(?<![\p{L}\p{N}+%]|\d[ .\-/])(?:(?:\+|%2B)\d{7,15}|(?:(?:\+|%2B)\d{1,3}(?:[ .-]|%20)?)?(?:\(\d{1,4}\)(?:[ .-]|%20)?)?\d{2,4}(?:(?:[ .-]|%20)\d{2,4}){1,5})(?![\p{L}\p{N}]|[.\-/]\d)/gu;
const DATE_FIRST =
	/^(?:(?:19|20)\d{2}[ .-]\d{1,2}[ .-]\d{1,2}|\d{1,2}[ .-]\d{1,2}[ .-](?:19|20)\d{2})(?!\d)/u;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/u;
const PLUS = /^(?:\+|%2B)/iu;
const VALUE_BREAK = /[\r\n,;]+/u;
const SYNTAX = /[.*+?^${}()|[\]\\]/gu;
const VALUE_START = String.raw`(?<=^|[^\p{L}\p{N}]|\\[nrt]|%0[ad])`;
const VALUE_SPACE = String.raw`(?:\s|\+|%20)+`;

export function findPersonalData(hiding: Hiding): (text: string) => PersonalSpan[] {
	const exact = exactPatterns(hiding.values);
	return (text) => {
		const kept: PersonalSpan[] = [];
		const keep = (start: number, end: number, kind: PersonalKind): void => {
			if (kept.some((span) => start < span.end && span.start < end)) return;
			kept.push({ start, end, kind });
		};
		for (const [pattern, kind] of exact) {
			for (const { index, 0: found } of text.matchAll(pattern))
				keep(index, index + found.length, kind);
		}
		if (hiding.patterns) {
			for (const { index, 0: found, 1: suffix } of text.matchAll(EMAIL)) {
				if (!FILE_SUFFIX.test(suffix ?? '')) keep(index, index + found.length, 'email');
			}
			for (const { index, 0: found } of text.matchAll(IBAN)) {
				const iban = validIban(found);
				if (iban) keep(index, index + iban.length, 'iban');
			}
			for (const { index, 0: found } of text.matchAll(CARD)) {
				if (luhn(found)) keep(index, index + found.length, 'card');
			}
			for (const { index, 0: found } of text.matchAll(PHONE)) {
				if (isPhone(found)) keep(index, index + found.length, 'phone');
			}
		}
		return kept.sort((a, b) => a.start - b.start);
	};
}

export function hidePersonalData(hiding: Hiding): (text: string) => string {
	const find = findPersonalData(hiding);
	return (text) => {
		let hidden = '';
		let at = 0;
		for (const { start, end, kind } of find(text)) {
			hidden += `${text.slice(at, start)}[${LABELS[kind]} hidden]`;
			at = end;
		}
		return hidden + text.slice(at);
	};
}

export function savedValues(values: readonly string[]): PersonalValue[] {
	return values.map((value) => ({ value, kind: 'saved' }));
}

export function hidesByDefault(url: string): boolean {
	let protocol: string;
	try {
		protocol = new URL(url).protocol;
	} catch {
		return true;
	}
	if (protocol === `${BROWSER_WORKTREE_SCHEME}:`) return false;
	return (protocol !== 'http:' && protocol !== 'https:') || !isPrivateSite(url);
}

function exactPatterns(values: readonly PersonalValue[]): Array<readonly [RegExp, PersonalKind]> {
	const pieces = new Map<string, PersonalKind>();
	for (const { value, kind } of values) {
		for (const piece of value.split(VALUE_BREAK)) {
			const trimmed = piece.trim();
			const known = pieces.get(trimmed.toLowerCase());
			if (trimmed.length < MIN_HIDDEN_LENGTH || (known && known !== 'saved')) continue;
			pieces.set(trimmed.toLowerCase(), kind);
		}
	}
	const longestFirst = [...pieces].sort(([a], [b]) => b.length - a.length);
	return longestFirst.map(([piece, kind]) => [
		new RegExp(
			`${VALUE_START}${piece.replace(SYNTAX, '\\$&').replace(/\s+/gu, VALUE_SPACE)}(?![\\p{L}\\p{N}])`,
			'giu',
		),
		kind,
	]);
}

function isPhone(match: string): boolean {
	if (DATE_FIRST.test(match) || IPV4.test(match)) return false;
	const digits = match.replace(/%(?:2B|20)/giu, ' ').replace(/\D/gu, '').length;
	return PLUS.test(match) ? digits >= 8 && digits <= 15 : digits >= 9 && digits <= 15;
}

function luhn(match: string): boolean {
	const digits = match.replace(/\D/gu, '');
	let sum = 0;
	for (let index = 0; index < digits.length; index += 1) {
		let digit = Number(digits[digits.length - 1 - index]);
		if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
		sum += digit;
	}
	return sum % 10 === 0;
}

function validIban(match: string): string | null {
	for (let candidate = match; candidate.replace(/ /gu, '').length >= 15;) {
		if (ibanChecks(candidate.replace(/ /gu, ''))) return candidate;
		const cut = candidate.lastIndexOf(' ');
		if (cut < 0) return null;
		candidate = candidate.slice(0, cut);
	}
	return null;
}

function ibanChecks(iban: string): boolean {
	let remainder = 0;
	for (const char of iban.slice(4) + iban.slice(0, 4)) {
		const value = Number.parseInt(char, 36);
		remainder = (value > 9 ? remainder * 100 + value : remainder * 10 + value) % 97;
	}
	return remainder === 1;
}
