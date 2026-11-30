import { describe, expect, it } from 'vitest';
import { fieldKind, isSensitiveField, type FieldTraits } from './autofill-fields';

function field(overrides: Partial<FieldTraits>): FieldTraits {
	return {
		tag: 'input',
		type: 'text',
		autocomplete: '',
		name: '',
		id: '',
		label: '',
		placeholder: '',
		...overrides,
	};
}

describe('fieldKind', () => {
	it('reads the autocomplete token first, its section and kind words skipped', () => {
		expect(fieldKind(field({ autocomplete: 'given-name', name: 'q' }))).toBe('givenName');
		expect(fieldKind(field({ autocomplete: 'section-a shipping postal-code' }))).toBe('postalCode');
		expect(fieldKind(field({ autocomplete: 'work email webauthn' }))).toBe('email');
		expect(fieldKind(field({ autocomplete: 'organization-title' }))).toBe('jobTitle');
		expect(fieldKind(field({ tag: 'select', autocomplete: 'country' }))).toBe('country');
		expect(fieldKind(field({ tag: 'textarea', autocomplete: 'street-address' }))).toBe(
			'addressLine1',
		);
	});

	it('sends a url token to LinkedIn or GitHub when the field names them', () => {
		expect(fieldKind(field({ type: 'url', autocomplete: 'url', label: 'LinkedIn profile' }))).toBe(
			'linkedin',
		);
		expect(fieldKind(field({ autocomplete: 'url', name: 'githubUrl' }))).toBe('github');
		expect(fieldKind(field({ autocomplete: 'url', name: 'portfolio' }))).toBe('website');
	});

	it('keeps a token it does not fill out of the heuristics', () => {
		expect(fieldKind(field({ autocomplete: 'username', name: 'email' }))).toBeNull();
		expect(fieldKind(field({ autocomplete: 'bday', label: 'Name' }))).toBeNull();
	});

	it('reads the name, id, label and placeholder when the token says nothing', () => {
		const cases: readonly (readonly [Partial<FieldTraits>, string])[] = [
			[{ label: 'First name' }, 'givenName'],
			[{ name: 'lastName' }, 'familyName'],
			[{ id: 'applicant_email', autocomplete: 'off' }, 'email'],
			[{ label: 'E-mail address' }, 'email'],
			[{ placeholder: 'Mobile number' }, 'phone'],
			[{ label: 'Current company' }, 'organization'],
			[{ label: 'Current title' }, 'jobTitle'],
			[{ name: 'address2' }, 'addressLine2'],
			[{ label: 'Street address' }, 'addressLine1'],
			[{ label: 'City' }, 'city'],
			[{ label: 'State / Province' }, 'region'],
			[{ name: 'zipCode', type: 'tel' }, 'postalCode'],
			[{ tag: 'select', label: 'Country' }, 'country'],
			[{ label: 'LinkedIn URL' }, 'linkedin'],
			[{ label: 'GitHub' }, 'github'],
			[{ label: 'Portfolio or website' }, 'website'],
			[{ label: 'Full name' }, 'name'],
			[{ type: 'email', name: 'field_17' }, 'email'],
			[{ type: 'tel', name: 'field_18' }, 'phone'],
		];
		for (const [traits, kind] of cases) expect(fieldKind(field(traits))).toBe(kind);
	});

	it('leaves fields about someone or something else alone', () => {
		for (const label of [
			'Referrer name',
			'Emergency contact phone',
			'Company website',
			'Previous employer',
			'Desired salary',
			'Search',
			'Username',
			'Middle name',
			'School name',
			'Date of birth',
			'Phone extension',
			'Why do you want to work here?',
		]) {
			expect(fieldKind(field({ label })), label).toBeNull();
		}
	});

	it('never fills a password, card, code or non-text control', () => {
		for (const traits of [
			field({ type: 'password', name: 'email' }),
			field({ autocomplete: 'cc-name', label: 'Name' }),
			field({ autocomplete: 'one-time-code' }),
			field({ autocomplete: 'new-password', name: 'name' }),
			field({ label: 'Name on card' }),
			field({ label: 'Verification code' }),
			field({ type: 'hidden', name: 'email' }),
			field({ type: 'checkbox', name: 'email' }),
			field({ type: 'search', name: 'name' }),
			field({ tag: 'textarea', label: 'Address' }),
		]) {
			expect(fieldKind(traits)).toBeNull();
		}
	});
});

describe('isSensitiveField', () => {
	it('marks the fields that keep a form out of the save offer', () => {
		expect(isSensitiveField(field({ type: 'password' }))).toBe(true);
		expect(isSensitiveField(field({ autocomplete: 'cc-number' }))).toBe(true);
		expect(isSensitiveField(field({ autocomplete: 'one-time-code' }))).toBe(true);
		expect(isSensitiveField(field({ label: 'Card number' }))).toBe(true);
		expect(isSensitiveField(field({ label: 'CVC' }))).toBe(true);
		expect(isSensitiveField(field({ label: 'Email' }))).toBe(false);
	});
});
