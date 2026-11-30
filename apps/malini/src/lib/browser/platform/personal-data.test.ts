import { describe, expect, it } from 'vitest';
import {
	hidePersonalData,
	hidesByDefault,
	savedValues,
	type Hiding,
	type PersonalValue,
} from './personal-data';

const WEB: Hiding = { patterns: true, values: [] };

function hide(text: string, values: readonly PersonalValue[] = []): string {
	return hidePersonalData({ patterns: true, values })(text);
}

describe('hidePersonalData', () => {
	it.each([
		['Write to jane.doe+news@example.com today', 'Write to [email hidden] today'],
		['mailto:ops@mail.example.org', 'mailto:[email hidden]'],
		['?to=jane%40example.com&x=1', '?to=[email hidden]&x=1'],
		['Zoë: zoë@exämple.de.', 'Zoë: [email hidden].'],
	])('hides the email in %s', (text, hidden) => {
		expect(hide(text)).toBe(hidden);
	});

	it.each([
		['Call +1 415 555 0132 now', 'Call [phone hidden] now'],
		['Call (415) 555-0132.', 'Call [phone hidden].'],
		['Tel: 415.555.0132', 'Tel: [phone hidden]'],
		['+44 20 7946 0958', '[phone hidden]'],
		['+48 601 234 567', '[phone hidden]'],
		['tel:+14155550132', 'tel:[phone hidden]'],
		['06 12 34 56 78', '[phone hidden]'],
		['?phone=%2B14155550132', '?phone=[phone hidden]'],
	])('hides the phone in %s', (text, hidden) => {
		expect(hide(text)).toBe(hidden);
	});

	it.each([
		['Card 4242 4242 4242 4242 on file', 'Card [card hidden] on file'],
		['5555-5555-5555-4444', '[card hidden]'],
		['378282246310005', '[card hidden]'],
	])('hides the Luhn-valid card in %s', (text, hidden) => {
		expect(hide(text)).toBe(hidden);
	});

	it('keeps a card-length number that fails Luhn', () => {
		expect(hide('Order 4242 4242 4242 4241')).toBe('Order 4242 4242 4242 4241');
	});

	it.each([
		['IBAN GB82 WEST 1234 5698 7654 32 paid', 'IBAN [IBAN hidden] paid'],
		['DE89370400440532013000', '[IBAN hidden]'],
		['PL61 1090 1014 0000 0712 1981 2874', '[IBAN hidden]'],
	])('hides the IBAN in %s', (text, hidden) => {
		expect(hide(text)).toBe(hidden);
	});

	it.each([
		'Released 2026-11-30 at 14:05.',
		'Due 30.11.2026, or 11/30/2026.',
		'Version 1.24.3 and v20.11.1 ship.',
		'Price $1,299.99 or €1 299,00.',
		'Server 192.168.10.254 answered.',
		'We had 12 345 visitors in 2025.',
		'Room 101, floor 3, 9 to 5.',
		'logo@2x.png and icon@3x.webp',
		'The order 2026 1130 ships soon.',
		'Item SKU 12345678 in stock.',
		'Read chapter 3 of 12. The report counts 1 000 000 rows.',
		'@user mentioned you in #general.',
	])('keeps prose without personal data: %s', (text) => {
		expect(hide(text)).toBe(text);
	});

	it('hides a saved value case-insensitively with any spacing', () => {
		const values = savedValues(['221B Baker Street', 'Sherlock Holmes']);
		expect(hide('Ship to SHERLOCK  HOLMES, 221b baker street', values)).toBe(
			'Ship to [your details hidden], [your details hidden]',
		);
	});

	it('splits a multi-line saved address into its lines', () => {
		const values = savedValues(['221B Baker Street\nLondon NW1 6XE']);
		expect(hide('Baker: 221B Baker Street. City: London NW1 6XE', values)).toBe(
			'Baker: [your details hidden]. City: [your details hidden]',
		);
	});

	it('keeps saved values shorter than four characters and partial words', () => {
		const values = savedValues(['Al', 'Anna']);
		expect(hide('Al met Annabel and Anna.', values)).toBe(
			'Al met Annabel and [your details hidden].',
		);
	});

	it('hides saved values when patterns are off', () => {
		expect(
			hidePersonalData({ patterns: false, values: savedValues(['Elm Road']) })(
				'jane@example.com lives on Elm Road',
			),
		).toBe('jane@example.com lives on [your details hidden]');
	});

	it('hides a field value with its kind', () => {
		expect(hide('value "Jane Doe"', [{ value: 'Jane Doe', kind: 'name' }])).toBe(
			'value "[name hidden]"',
		);
	});

	it('escapes regex syntax in saved values', () => {
		expect(hide('a (b+c) d', savedValues(['(b+c)']))).toBe('a [your details hidden] d');
		expect(hide('x aXbbbc y', savedValues(['a.b*c']))).toBe('x aXbbbc y');
	});

	it('hides saved values inside JSON escapes and form-encoded URLs', () => {
		const values = savedValues(['221B Baker Street\nLondon NW1 6XE']);
		expect(hide(JSON.stringify('221B Baker Street\nLondon NW1 6XE'), values)).toBe(
			'"[your details hidden]\\n[your details hidden]"',
		);
		expect(hide('/ship?street=221B+Baker+Street&city=London%20NW1%206XE', values)).toBe(
			'/ship?street=[your details hidden]&city=[your details hidden]',
		);
	});

	it('hides inside URLs and JSON', () => {
		const text = JSON.stringify({
			url: 'https://shop.example/thanks?email=jane%40example.com&tel=%2B14155550132',
		});
		expect(hidePersonalData(WEB)(text)).toBe(
			'{"url":"https://shop.example/thanks?email=[email hidden]&tel=[phone hidden]"}',
		);
	});

	it('is idempotent', () => {
		const once = hide('jane@example.com, +1 415 555 0132, 4242 4242 4242 4242');
		expect(hide(once)).toBe(once);
	});
});

describe('hidesByDefault', () => {
	it.each([
		'https://bank.example.com/login',
		'http://shop.example:4173/',
		'https://8.8.8.8/',
		'not a url',
	])('hides on %s', (url) => {
		expect(hidesByDefault(url)).toBe(true);
	});

	it.each([
		'http://localhost:5173/',
		'http://app.localhost/',
		'http://127.0.0.1:8080/',
		'http://[::1]:3000/',
		'http://192.168.1.20/',
		'http://10.0.0.5/',
		'http://172.20.1.1/',
		'http://router.local/',
		'http://nas/',
		'malini-worktree://01j6a554bd859824e84b798f2a/index.html',
	])('shows on the local address %s', (url) => {
		expect(hidesByDefault(url)).toBe(false);
	});
});
