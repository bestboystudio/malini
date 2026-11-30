import type { BrowserTabArgs } from './browser';

export const AUTOFILL_FIELDS = [
	'name',
	'givenName',
	'familyName',
	'email',
	'phone',
	'organization',
	'jobTitle',
	'addressLine1',
	'addressLine2',
	'city',
	'region',
	'postalCode',
	'country',
	'website',
	'linkedin',
	'github',
] as const;

export type AutofillField = (typeof AUTOFILL_FIELDS)[number];

export const AUTOFILL_FIELD_LABELS: Readonly<Record<AutofillField, string>> = {
	name: 'Full name',
	givenName: 'First name',
	familyName: 'Last name',
	email: 'Email',
	phone: 'Phone',
	organization: 'Company',
	jobTitle: 'Job title',
	addressLine1: 'Address',
	addressLine2: 'Address line 2',
	city: 'City',
	region: 'State or region',
	postalCode: 'Postal code',
	country: 'Country',
	website: 'Website',
	linkedin: 'LinkedIn',
	github: 'GitHub',
};

export type AutofillDetails = Readonly<Partial<Record<AutofillField, string>>>;

export const AUTOFILL_VALUE_MAX_LENGTH = 200;

export const AUTOFILL_ANSWERS = ['save', 'not-now', 'never'] as const;

export type AutofillAnswer = (typeof AUTOFILL_ANSWERS)[number];

export type AutofillSettings = Readonly<{
	details: AutofillDetails;
	neverSites: readonly string[];
}>;

export type AutofillDetailsArgs = Readonly<{ details: AutofillDetails }>;

export type AutofillSiteArgs = Readonly<{ site: string }>;

export type AutofillOfferedField = Readonly<{ field: AutofillField; masked: string }>;

export type AutofillOffer = Readonly<{
	offerId: string;
	site: string;
	fields: readonly AutofillOfferedField[];
}>;

export type AutofillOffered = BrowserTabArgs & Readonly<{ offerId: string }>;

export type AutofillOfferArgs = Readonly<{ offerId: string }>;

export type AutofillAnswerArgs = Readonly<{ offerId: string; answer: AutofillAnswer }>;

export const AUTOFILL_OFFER_CHANNEL = 'malini:autofill-offer';

export const AUTOFILL_FILL_CHANNEL = 'malini:autofill-fill';

export const AUTOFILL_SUBMITTED_CHANNEL = 'malini:autofill-submitted';

export const AUTOFILL_MENU_CHANNEL = 'malini:autofill-menu';

export type AutofillPageOffer = Readonly<{
	fields: readonly AutofillField[];
	style: string;
	glyph: string;
}>;

export type AutofillEntry = Readonly<{ field: AutofillField; value: string }>;

export function isAutofillField(value: unknown): value is AutofillField {
	return AUTOFILL_FIELDS.some((field) => field === value);
}

export function maskedDetail(value: string): string {
	return value.replace(/[\p{L}\p{N}]+/gu, (run) => {
		const [first = '', ...rest] = [...run];
		return first + '•'.repeat(rest.length);
	});
}
