import type { AutofillField } from '../../contract/autofill';

export type FieldTraits = Readonly<{
	tag: string;
	type: string;
	autocomplete: string;
	name: string;
	id: string;
	label: string;
	placeholder: string;
}>;

const TEXT_TYPES = new Set(['', 'text', 'email', 'tel', 'url']);

const AUTOCOMPLETE_FIELDS: Readonly<Record<string, AutofillField>> = {
	name: 'name',
	'given-name': 'givenName',
	'family-name': 'familyName',
	email: 'email',
	tel: 'phone',
	'tel-national': 'phone',
	organization: 'organization',
	'organization-title': 'jobTitle',
	'street-address': 'addressLine1',
	'address-line1': 'addressLine1',
	'address-line2': 'addressLine2',
	'address-level2': 'city',
	'address-level1': 'region',
	'postal-code': 'postalCode',
	country: 'country',
	'country-name': 'country',
	url: 'website',
};

const OPEN_AUTOCOMPLETE = new Set(['', 'on', 'off']);

const SENSITIVE_AUTOCOMPLETE = /^(?:cc-|one-time-code$|current-password$|new-password$)/u;

const SENSITIVE_WORDS =
	/\b(?:pass(?:word|code|phrase)?|pwd|pin|otp|one time|verification code|2fa|mfa|totp|card|cc|credit|debit|cvv|cvc|csc|expir\w*|iban|routing|security code|ssn|social security|passport|tax id|national id)\b/u;

const NOT_YOURS =
	/\b(?:search|coupon|promo|captcha|user ?name|login|refer\w*|reference|emergency|manager|supervisor|recruiter|spouse|parent|guardian|kin|previous|former|past|desired|applying|salary|school|university|college|degree|institution|birth|dob|gender|pronouns?|nationality|citizenship|extension|ext|country code|dial code|company (?:web ?site|url)|(?:middle|nick|display|screen|maiden|file|account|team|project|product|brand|domain|event) name)\b/u;

const PROFILES: readonly (readonly [RegExp, AutofillField])[] = [
	[/\blinked ?in\b/u, 'linkedin'],
	[/\bgit ?hub\b/u, 'github'],
];

const HEURISTICS: readonly (readonly [RegExp, AutofillField])[] = [
	...PROFILES,
	[
		/\b(?:web ?site|web address|portfolio|home ?page|blog|personal (?:site|url|page)|url)\b/u,
		'website',
	],
	[/\be ?mail\b/u, 'email'],
	[/\b(?:phone|telephone|tel|mobile|cell|cellphone|contact number)\b/u, 'phone'],
	[/\b(?:company|organi[sz]ation|employer|business name|org)\b/u, 'organization'],
	[/\b(?:(?:first|given|fore) ?name|fname)\b/u, 'givenName'],
	[/\b(?:(?:last|family) ?name|surname|lname)\b/u, 'familyName'],
	[/\b(?:(?:job|current|your|professional|work) title|designation|occupation)\b/u, 'jobTitle'],
	[/\b(?:address ?(?:line)? ?2|apt|apartment|suite|unit|flat)\b/u, 'addressLine2'],
	[/\b(?:address ?(?:line)? ?1|street|address)\b/u, 'addressLine1'],
	[/\b(?:city|town|locality|suburb)\b/u, 'city'],
	[/\b(?:state|province|region|county|prefecture)\b/u, 'region'],
	[/\b(?:zip|zip ?code|postal|postal code|post ?code)\b/u, 'postalCode'],
	[/\bcountry\b/u, 'country'],
	[/\b(?:full name|your name|name)\b/u, 'name'],
];

const TYPE_FIELDS: Readonly<Record<string, AutofillField>> = {
	email: 'email',
	tel: 'phone',
	url: 'website',
};

export function fieldKind(traits: FieldTraits): AutofillField | null {
	if (!fillable(traits) || isSensitiveField(traits)) return null;
	const token = autocompleteToken(traits.autocomplete);
	const words = described(traits);
	if (!OPEN_AUTOCOMPLETE.has(token)) {
		const field = AUTOCOMPLETE_FIELDS[token] ?? null;
		return field === 'website' ? (profileSite(words) ?? field) : field;
	}
	if (traits.tag !== 'input' && traits.tag !== 'select') return null;
	if (NOT_YOURS.test(words)) return null;
	return (
		HEURISTICS.find(([pattern]) => pattern.test(words))?.[1] ?? TYPE_FIELDS[traits.type] ?? null
	);
}

export function isSensitiveField(traits: FieldTraits): boolean {
	return (
		traits.type === 'password' ||
		SENSITIVE_AUTOCOMPLETE.test(autocompleteToken(traits.autocomplete)) ||
		SENSITIVE_WORDS.test(described(traits))
	);
}

function fillable({ tag, type }: FieldTraits): boolean {
	return tag === 'select' || tag === 'textarea' || (tag === 'input' && TEXT_TYPES.has(type));
}

function autocompleteToken(autocomplete: string): string {
	const tokens = autocomplete.toLowerCase().trim().split(/\s+/u);
	return tokens.filter((token) => token !== 'webauthn').at(-1) ?? '';
}

function profileSite(words: string): AutofillField | null {
	return PROFILES.find(([pattern]) => pattern.test(words))?.[1] ?? null;
}

function described({ name, id, label, placeholder }: FieldTraits): string {
	return [name, id, label, placeholder]
		.join(' ')
		.replace(/([a-z])([A-Z])/gu, '$1 $2')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}
