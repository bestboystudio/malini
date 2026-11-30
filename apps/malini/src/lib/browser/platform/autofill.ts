import { randomUUID } from 'node:crypto';
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';
import {
	AUTOFILL_ANSWERS,
	AUTOFILL_FIELDS,
	AUTOFILL_FILL_CHANNEL,
	AUTOFILL_OFFER_CHANNEL,
	AUTOFILL_SUBMITTED_CHANNEL,
	AUTOFILL_VALUE_MAX_LENGTH,
	isAutofillField,
	maskedDetail,
	type AutofillAnswer,
	type AutofillDetails,
	type AutofillEntry,
	type AutofillField,
	type AutofillOffer,
	type AutofillOffered,
	type AutofillPageOffer,
	type AutofillSettings,
} from '$contract/autofill';
import type { BrowserTabArgs } from '$contract/browser';
import type { MaliniDatabase } from '$main/db/driver';
import { isRecord } from '$main/db/rows';
import { BrowserError } from '../browser.platform';
import {
	addNeverSite,
	deleteDetails,
	isNeverSite,
	neverSites,
	removeNeverSite,
	saveSealedDetails,
	sealedDetails,
} from './autofill.repository';
import { GLYPHS, PAGE_PALETTE, SYSTEM_FONT } from './picker-page';
import { isPrivateSite } from './url';

const SUGGESTION_STYLE = `
.menu {
	box-sizing: border-box; width: 100%; padding: 6px;
	border: 0.5px solid ${PAGE_PALETTE.border}; border-radius: 12px; background: ${PAGE_PALETTE.surface};
	box-shadow: 0 16px 40px ${PAGE_PALETTE.shadow}, 0 2px 8px ${PAGE_PALETTE.shadowNear};
	font: 13px/20px ${SYSTEM_FONT}; color: ${PAGE_PALETTE.secondary};
	-webkit-font-smoothing: antialiased; letter-spacing: normal; text-align: left; text-transform: none;
	user-select: none; -webkit-user-select: none;
}
.item {
	box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px;
	margin: 0; padding: 6px 10px; border: 0; border-radius: 8px; background: transparent;
	font: inherit; color: inherit; text-align: inherit; cursor: default; outline: none;
}
.item:hover, .item[data-selected] { background: ${PAGE_PALETTE.raised}; color: ${PAGE_PALETTE.text}; }
.icon {
	flex: none; width: 16px; height: 16px;
	fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round;
}
.text { display: flex; flex-direction: column; min-width: 0; }
.title { color: ${PAGE_PALETTE.text}; }
.detail {
	overflow: hidden; color: ${PAGE_PALETTE.faint}; font-size: 12px; line-height: 16px;
	text-overflow: ellipsis; white-space: nowrap;
}
`;

export type AutofillSealer = Readonly<{
	isEncryptionAvailable(): boolean;
	encryptString(plainText: string): Buffer;
	decryptString(encrypted: Buffer): string;
}>;

export type AutofillPage = Readonly<{
	userTab(): BrowserTabArgs | null;
	agentActs(): boolean;
}>;

type Offer = Readonly<{ offerId: string; site: string; values: readonly AutofillEntry[] }>;

export class Autofill {
	readonly #db: MaliniDatabase;
	readonly #sealer: AutofillSealer;
	readonly #offered: (offer: AutofillOffered) => void;
	readonly #offers = new Map<object, Offer>();

	constructor(
		db: MaliniDatabase,
		sealer: AutofillSealer,
		offered: (offer: AutofillOffered) => void,
	) {
		this.#db = db;
		this.#sealer = sealer;
		this.#offered = offered;
	}

	settings(): AutofillSettings {
		return { details: this.#details(), neverSites: neverSites(this.#db) };
	}

	hasDetails(): boolean {
		return sealedDetails(this.#db) !== null;
	}

	savedDetailValues(): readonly string[] {
		return Object.values(this.#details());
	}

	save(details: unknown): void {
		const saved = cleanDetails(details);
		if (!isRecord(details) || Object.values(details).some(tooLong)) {
			throw new BrowserError(
				'invalid-argument',
				`Each detail holds up to ${AUTOFILL_VALUE_MAX_LENGTH} characters.`,
			);
		}
		if (Object.keys(saved).length === 0) return deleteDetails(this.#db);
		if (!this.#sealer.isEncryptionAvailable()) {
			throw new BrowserError(
				'keychain-locked',
				'Malini cannot reach the macOS keychain to seal your details. Unlock it, then save again.',
			);
		}
		saveSealedDetails(this.#db, this.#sealer.encryptString(JSON.stringify(saved)));
	}

	allowOffers(site: string): void {
		removeNeverSite(this.#db, site);
	}

	pageOffer(): AutofillPageOffer | null {
		const details = this.#details();
		const fields = AUTOFILL_FIELDS.filter((field) => field in details);
		return fields.length === 0 ? null : { fields, style: SUGGESTION_STYLE, glyph: GLYPHS.user };
	}

	fill(fields: unknown): AutofillDetails {
		const details = this.#details();
		const wanted = Array.isArray(fields) ? fields.filter(isAutofillField) : [];
		return Object.fromEntries(
			wanted.flatMap((field) => {
				const value = details[field];
				return value === undefined ? [] : [[field, value]];
			}),
		);
	}

	submitted(page: object, tab: BrowserTabArgs | null, url: string, entries: unknown): void {
		const site = offerSite(url);
		if (tab === null || site === null || isNeverSite(this.#db, site)) return;
		const saved = this.#details();
		const values = submittedEntries(entries).filter(({ field, value }) => saved[field] !== value);
		if (values.length === 0) return;
		const offerId = randomUUID();
		this.#offers.set(page, { offerId, site, values });
		this.#offered({ ...tab, offerId });
	}

	offer(offerId: string): AutofillOffer | null {
		const offer = this.#found(offerId)?.[1];
		if (!offer) return null;
		const fields = offer.values.map(({ field, value }) => ({ field, masked: maskedDetail(value) }));
		return { offerId, site: offer.site, fields };
	}

	answer(offerId: string, answer: AutofillAnswer): void {
		const found = this.#found(offerId);
		if (!found) return;
		const [page, offer] = found;
		this.#offers.delete(page);
		if (answer === 'never') addNeverSite(this.#db, offer.site);
		if (answer !== 'save') return;
		const captured = Object.fromEntries(offer.values.map(({ field, value }) => [field, value]));
		this.save({ ...this.#details(), ...captured });
	}

	forget(page: object): void {
		this.#offers.delete(page);
	}

	follow(contents: WebContents, page: AutofillPage): void {
		const trusted = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
			event.senderFrame?.parent === null && !page.agentActs();
		contents.ipc.handle(AUTOFILL_OFFER_CHANNEL, (event) =>
			trusted(event) ? this.pageOffer() : null,
		);
		contents.ipc.handle(AUTOFILL_FILL_CHANNEL, (event, fields: unknown) =>
			trusted(event) ? this.fill(fields) : {},
		);
		contents.ipc.on(AUTOFILL_SUBMITTED_CHANNEL, (event, entries: unknown) => {
			if (!trusted(event)) return;
			this.submitted(contents, page.userTab(), event.senderFrame?.url ?? '', entries);
		});
		contents.once('destroyed', () => this.forget(contents));
	}

	#found(offerId: string): readonly [object, Offer] | undefined {
		return [...this.#offers].find(([, offer]) => offer.offerId === offerId);
	}

	#details(): AutofillDetails {
		const sealed = sealedDetails(this.#db);
		if (sealed === null || !this.#sealer.isEncryptionAvailable()) return {};
		try {
			return cleanDetails(JSON.parse(this.#sealer.decryptString(Buffer.from(sealed))));
		} catch {
			return {};
		}
	}
}

function cleanDetails(value: unknown): AutofillDetails {
	if (!isRecord(value)) return {};
	const details: Partial<Record<AutofillField, string>> = {};
	for (const field of AUTOFILL_FIELDS) {
		const text = cleanValue(value[field]);
		if (text !== null) details[field] = text;
	}
	return details;
}

function submittedEntries(value: unknown): AutofillEntry[] {
	const entries = new Map<AutofillField, string>();
	for (const entry of Array.isArray(value) ? value.slice(0, AUTOFILL_FIELDS.length) : []) {
		if (!isRecord(entry) || !isAutofillField(entry.field) || entries.has(entry.field)) continue;
		const text = cleanValue(entry.value);
		if (text !== null) entries.set(entry.field, text);
	}
	return [...entries].map(([field, value]) => ({ field, value }));
}

function cleanValue(value: unknown): string | null {
	if (typeof value !== 'string' || tooLong(value)) return null;
	const text = value.replace(/\s+/gu, ' ').trim();
	return text === '' ? null : text;
}

function tooLong(value: unknown): boolean {
	return typeof value === 'string' && value.length > AUTOFILL_VALUE_MAX_LENGTH;
}

function offerSite(url: string): string | null {
	try {
		const { protocol, origin } = new URL(url);
		return protocol === 'https:' && !isPrivateSite(url) ? origin : null;
	} catch {
		return null;
	}
}

export function readOfferId(args: unknown): string {
	const offerId: unknown = isRecord(args) ? args['offerId'] : undefined;
	if (typeof offerId !== 'string' || offerId === '') {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `offerId` must be a non-empty string',
		);
	}
	return offerId;
}

export function readAutofillAnswer(args: unknown): AutofillAnswer {
	const answer: unknown = isRecord(args) ? args['answer'] : undefined;
	const known = AUTOFILL_ANSWERS.find((each) => each === answer);
	if (known === undefined) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `answer` must be save, not-now or never',
		);
	}
	return known;
}

export function readAutofillDetails(args: unknown): unknown {
	return isRecord(args) ? args['details'] : undefined;
}
