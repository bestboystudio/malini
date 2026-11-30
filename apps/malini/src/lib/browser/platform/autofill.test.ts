import { beforeEach, describe, expect, it } from 'vitest';
import type { AutofillOffered } from '$contract/autofill';
import type { MaliniDatabase } from '$main/db/driver';
import { openMigratedDatabase } from '$main/db/open';
import { get } from '$main/db/rows';
import { Autofill, type AutofillSealer } from './autofill';

const TAB = { workstreamId: '01JWS', tabId: 'tab-1' };
const PAGE = {};
const JOBS = 'https://jobs.example.com/apply';
const DETAILS = { name: 'Ada Example', email: 'ada@example.com', city: 'Springfield' };

let unlocked: boolean;
const SEALER: AutofillSealer = {
	isEncryptionAvailable: () => unlocked,
	encryptString: (plainText) => Buffer.from([...plainText].reverse().join(''), 'utf8'),
	decryptString: (encrypted) => [...encrypted.toString('utf8')].reverse().join(''),
};

let db: MaliniDatabase;
let offers: AutofillOffered[];
let autofill: Autofill;

beforeEach(() => {
	unlocked = true;
	db = openMigratedDatabase(':memory:');
	offers = [];
	autofill = new Autofill(db, SEALER, (offer) => offers.push(offer));
});

function sealedRow(): string {
	const row = get<{ sealed: Uint8Array }>(db, 'SELECT sealed FROM browser_autofill');
	return row ? Buffer.from(row.sealed).toString('utf8') : '';
}

describe('Autofill details', () => {
	it('keeps the details sealed at rest and gives them back across a restart', () => {
		autofill.save({ ...DETAILS, phone: '  ', github: 'https://github.com/ada' });

		expect(sealedRow()).not.toContain('ada@example.com');
		const restarted = new Autofill(db, SEALER, () => undefined);
		expect(restarted.settings()).toEqual({
			details: { ...DETAILS, github: 'https://github.com/ada' },
			neverSites: [],
		});
		expect(restarted.hasDetails()).toBe(true);
	});

	it('deletes the row when every detail is empty', () => {
		autofill.save(DETAILS);
		autofill.save({ name: '', email: ' ' });

		expect(sealedRow()).toBe('');
		expect(autofill.hasDetails()).toBe(false);
		expect(autofill.pageOffer()).toBeNull();
	});

	it('stores nothing when the keychain is locked', () => {
		unlocked = false;

		expect(() => autofill.save(DETAILS)).toThrow(
			expect.objectContaining({ kind: 'keychain-locked' }),
		);
		expect(autofill.hasDetails()).toBe(false);
	});

	it('refuses a detail longer than a field holds', () => {
		expect(() => autofill.save({ name: 'a'.repeat(201) })).toThrow(
			expect.objectContaining({ kind: 'invalid-argument' }),
		);
	});

	it('tells the page which fields it can fill and hands over only the ones it asks for', () => {
		autofill.save(DETAILS);

		expect(autofill.pageOffer()?.fields).toEqual(['name', 'email', 'city']);
		expect(autofill.fill(['email', 'phone', 'password'])).toEqual({ email: 'ada@example.com' });
		expect(autofill.fill('email')).toEqual({});
		expect(autofill.savedDetailValues()).toEqual(['Ada Example', 'ada@example.com', 'Springfield']);
	});
});

describe('Autofill offers', () => {
	it('offers to save what the user typed that differs, masked, and saves it on Save', () => {
		autofill.save(DETAILS);
		autofill.submitted(PAGE, TAB, JOBS, [
			{ field: 'name', value: 'Ada Example' },
			{ field: 'email', value: 'ada@work.example' },
			{ field: 'jobTitle', value: 'Engineer' },
			{ field: 'cardNumber', value: '4111111111111111' },
		]);

		expect(offers).toEqual([{ ...TAB, offerId: expect.any(String) }]);
		const offerId = offers[0]?.offerId ?? '';
		expect(autofill.offer(offerId)).toEqual({
			offerId,
			site: 'https://jobs.example.com',
			fields: [
				{ field: 'email', masked: 'a••@w•••.e••••••' },
				{ field: 'jobTitle', masked: 'E•••••••' },
			],
		});
		autofill.answer(offerId, 'save');

		expect(autofill.settings().details).toEqual({
			...DETAILS,
			email: 'ada@work.example',
			jobTitle: 'Engineer',
		});
	});

	it('stores nothing on Not now and forgets the offer once answered', () => {
		autofill.submitted(PAGE, TAB, JOBS, [{ field: 'email', value: 'ada@example.com' }]);
		const offerId = offers[0]?.offerId ?? '';

		autofill.answer(offerId, 'not-now');
		autofill.answer(offerId, 'save');

		expect(autofill.offer(offerId)).toBeNull();
		expect(autofill.hasDetails()).toBe(false);
		expect(autofill.settings().neverSites).toEqual([]);
	});

	it('stops asking on a site after Never, until the user allows it again', () => {
		autofill.submitted(PAGE, TAB, JOBS, [{ field: 'email', value: 'ada@example.com' }]);
		autofill.answer(offers[0]?.offerId ?? '', 'never');
		autofill.submitted(PAGE, TAB, `${JOBS}/2`, [{ field: 'email', value: 'ada@example.com' }]);

		expect(offers).toHaveLength(1);
		expect(autofill.hasDetails()).toBe(false);
		expect(autofill.settings().neverSites).toEqual(['https://jobs.example.com']);

		autofill.allowOffers('https://jobs.example.com');
		autofill.submitted(PAGE, TAB, JOBS, [{ field: 'email', value: 'ada@example.com' }]);
		expect(offers).toHaveLength(2);
	});

	it('never offers for an agent tab, plain http, a local address or nothing new', () => {
		autofill.save(DETAILS);
		const typed = [{ field: 'email', value: 'ada@other.example' }];

		autofill.submitted(PAGE, null, JOBS, typed);
		autofill.submitted(PAGE, TAB, 'http://jobs.example.com/apply', typed);
		autofill.submitted(PAGE, TAB, 'https://localhost:5173/apply', typed);
		autofill.submitted(PAGE, TAB, 'https://10.0.0.2/apply', typed);
		autofill.submitted(PAGE, TAB, 'https://intranet/apply', typed);
		autofill.submitted(PAGE, TAB, 'https://hr.internal/apply', typed);
		autofill.submitted(PAGE, TAB, JOBS, [{ field: 'email', value: 'ada@example.com' }]);
		autofill.submitted(PAGE, TAB, JOBS, 'ada@other.example');

		expect(offers).toEqual([]);
	});

	it('drops the captured values when the page goes away', () => {
		autofill.submitted(PAGE, TAB, JOBS, [{ field: 'email', value: 'ada@example.com' }]);
		autofill.forget(PAGE);
		autofill.answer(offers[0]?.offerId ?? '', 'save');

		expect(autofill.hasDetails()).toBe(false);
	});
});
