import { ipcRenderer } from 'electron';
import {
	AUTOFILL_FIELD_LABELS,
	AUTOFILL_FILL_CHANNEL,
	AUTOFILL_MENU_CHANNEL,
	AUTOFILL_OFFER_CHANNEL,
	AUTOFILL_SUBMITTED_CHANNEL,
	AUTOFILL_VALUE_MAX_LENGTH,
	isAutofillField,
	type AutofillField,
	type AutofillPageOffer,
} from '../../contract/autofill';
import { fieldKind, isSensitiveField, type FieldTraits } from './autofill-fields';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

type Target = Readonly<{ control: Control; kind: AutofillField }>;

type Suggestion = Readonly<{
	host: HTMLDivElement;
	item: HTMLButtonElement;
	detail: HTMLSpanElement;
	glyph: SVGPathElement;
	sheet: CSSStyleSheet;
}>;

type Shown = Readonly<{ field: Control; targets: readonly Target[] }>;

const SVG = 'http://www.w3.org/2000/svg';
const GAP = 4;
const EDGE = 8;
const MIN_WIDTH = 240;
const MAX_WIDTH = 360;
const NAMED_FIELDS = 3;
const MIN_FIELD_SIZE = 4;
const VISIBLE_AFTER_MS = 100;

const HOST_STYLE: Readonly<Record<string, string>> = {
	all: 'initial',
	position: 'fixed',
	inset: 'auto',
	margin: '0',
	padding: '0',
	border: '0',
	background: 'transparent',
	overflow: 'visible',
	display: 'block',
	'box-sizing': 'border-box',
	height: 'auto',
	'min-width': '0',
	'min-height': '0',
	'max-width': 'none',
	'max-height': 'none',
	opacity: '1',
	transform: 'none',
	translate: 'none',
	rotate: 'none',
	scale: 'none',
	filter: 'none',
	'clip-path': 'none',
	mask: 'none',
	zoom: '1',
	visibility: 'visible',
	'pointer-events': 'auto',
	'z-index': '2147483647',
	'color-scheme': 'dark',
};

export function followAutofill(): void {
	const edited = new WeakSet<Control>();
	let suggestion: Suggestion | null = null;
	let shown: Shown | null = null;
	let selected = false;
	let seen = false;
	let asked = 0;

	const ui = (): Suggestion => {
		suggestion ??= built(
			() => void pick(),
			(visible) => (seen = visible),
		);
		return suggestion;
	};

	const hide = (): void => {
		asked += 1;
		if (!shown || !suggestion) return;
		shown = null;
		selected = false;
		seen = false;
		suggestion.item.removeAttribute('data-selected');
		if (suggestion.host.matches(':popover-open')) suggestion.host.hidePopover();
		suggestion.host.remove();
	};

	const place = (): void => {
		if (!shown || !suggestion) return;
		const { host } = suggestion;
		const rect = shown.field.getBoundingClientRect();
		const viewWidth = document.documentElement.clientWidth;
		if (rect.bottom < 0 || rect.top > innerHeight) return hide();
		const width = Math.min(Math.max(rect.width, MIN_WIDTH), MAX_WIDTH, viewWidth - EDGE * 2);
		const left = Math.max(EDGE, Math.min(rect.left, viewWidth - width - EDGE));
		host.style.setProperty('width', `${width}px`, 'important');
		host.style.setProperty('left', `${left}px`, 'important');
		const height = host.offsetHeight;
		const below = rect.bottom + GAP;
		const above = rect.top - GAP - height;
		const top = below + height > innerHeight - EDGE && above >= EDGE ? above : below;
		host.style.setProperty('top', `${top}px`, 'important');
	};

	const show = (field: Control, targets: readonly Target[], offer: AutofillPageOffer): void => {
		const { host, item, detail, glyph, sheet } = ui();
		sheet.replaceSync(offer.style);
		glyph.setAttribute('d', offer.glyph);
		detail.textContent = fieldNames(targets);
		shown = { field, targets };
		seen = false;
		item.setAttribute('aria-disabled', 'true');
		document.documentElement.append(host);
		host.showPopover();
		place();
	};

	const offer = async (field: Control, select: boolean): Promise<void> => {
		if (shown?.field === field || valueOf(field) !== '' || kindOf(field) === null) return;
		hide();
		const asking = asked;
		const answer = pageOffer(await ipcRenderer.invoke(AUTOFILL_OFFER_CHANNEL).catch(() => null));
		if (answer === null || asking !== asked || deepActiveElement() !== field) return;
		const targets = targetsFor(field).filter(({ kind }) => answer.fields.includes(kind));
		if (!targets.some(({ control }) => control === field)) return;
		show(field, targets, answer);
		if (select) choose(true);
	};

	const choose = (next: boolean): void => {
		selected = next;
		suggestion?.item.toggleAttribute('data-selected', next);
	};

	const pick = async (): Promise<void> => {
		if (!shown || !seen) return;
		const { targets } = shown;
		hide();
		await fill(targets);
	};

	addEventListener(
		'input',
		(event) => {
			const field = controlAt(event);
			if (!event.isTrusted || !field) return;
			edited.add(field);
			if (shown?.field === field) hide();
		},
		true,
	);
	addEventListener(
		'change',
		(event) => {
			const field = controlAt(event);
			if (event.isTrusted && field) edited.add(field);
		},
		true,
	);
	addEventListener(
		'click',
		(event) => {
			const field = controlAt(event);
			if (event.isTrusted && field) void offer(field, false);
		},
		true,
	);
	addEventListener(
		'keydown',
		(event) => {
			const field = controlAt(event);
			if (!event.isTrusted || !field) return;
			if (shown?.field !== field) {
				if (event.key === 'ArrowDown') void offer(field, true);
				return;
			}
			if (event.key === 'Tab') return hide();
			const handled =
				event.key === 'ArrowDown' ||
				event.key === 'ArrowUp' ||
				event.key === 'Escape' ||
				(event.key === 'Enter' && selected);
			if (!handled) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.key === 'Escape') hide();
			else if (event.key === 'Enter') void pick();
			else choose(event.key === 'ArrowDown');
		},
		true,
	);
	addEventListener(
		'focusout',
		(event) => {
			if (shown && controlAt(event) === shown.field) hide();
		},
		true,
	);
	addEventListener('scroll', place, { capture: true, passive: true });
	addEventListener('resize', place, { passive: true });
	addEventListener('pagehide', hide);
	addEventListener(
		'submit',
		(event) => {
			if (event.target instanceof HTMLFormElement) submitted(event.target, edited);
		},
		true,
	);
	ipcRenderer.on(AUTOFILL_MENU_CHANNEL, () => {
		const field = control(deepActiveElement());
		if (!field) return;
		hide();
		void fill(targetsFor(field));
	});
}

function built(picked: () => void, seen: (visible: boolean) => void): Suggestion {
	const host = document.createElement('div');
	host.popover = 'manual';
	for (const [property, value] of Object.entries(HOST_STYLE)) {
		host.style.setProperty(property, value, 'important');
	}
	const root = host.attachShadow({ mode: 'closed' });
	const sheet = new CSSStyleSheet();
	root.adoptedStyleSheets = [sheet];
	const menu = document.createElement('div');
	menu.className = 'menu';
	const item = document.createElement('button');
	item.type = 'button';
	item.className = 'item';
	item.tabIndex = -1;
	item.setAttribute('aria-label', 'Fill in my details');
	item.setAttribute('aria-describedby', 'detail');
	const icon = document.createElementNS(SVG, 'svg');
	icon.setAttribute('class', 'icon');
	icon.setAttribute('viewBox', '0 0 16 16');
	icon.setAttribute('aria-hidden', 'true');
	const glyph = document.createElementNS(SVG, 'path');
	icon.append(glyph);
	const text = document.createElement('span');
	text.className = 'text';
	const title = document.createElement('span');
	title.className = 'title';
	title.textContent = 'Fill in my details';
	const detail = document.createElement('span');
	detail.className = 'detail';
	detail.id = 'detail';
	text.append(title, detail);
	item.append(icon, text);
	menu.append(item);
	root.append(menu);
	for (const type of ['pointerdown', 'mousedown']) {
		root.addEventListener(type, (event) => event.preventDefault());
	}
	item.addEventListener('click', (event) => {
		if (event.isTrusted && item.getAttribute('aria-disabled') !== 'true') picked();
	});
	const visibility = { threshold: [0], trackVisibility: true, delay: VISIBLE_AFTER_MS };
	new IntersectionObserver((entries) => {
		const last = entries.at(-1);
		const visible =
			last !== undefined && last.isIntersecting && Reflect.get(last, 'isVisible') === true;
		item.setAttribute('aria-disabled', String(!visible));
		seen(visible);
	}, visibility).observe(item);
	return { host, item, detail, glyph, sheet };
}

function fieldNames(targets: readonly Target[]): string {
	const names = [...new Set(targets.map(({ kind }) => AUTOFILL_FIELD_LABELS[kind]))];
	const named = names.slice(0, NAMED_FIELDS).join(', ');
	const more = names.length - NAMED_FIELDS;
	return more > 0 ? `${named} and ${more} more` : named;
}

async function fill(targets: readonly Target[]): Promise<void> {
	const kinds = [...new Set(targets.map(({ kind }) => kind))];
	if (kinds.length === 0) return;
	const values = filled(await ipcRenderer.invoke(AUTOFILL_FILL_CHANNEL, kinds).catch(() => null));
	for (const { control, kind } of targets) {
		const value = values.get(kind);
		if (value !== undefined && control.isConnected && valueOf(control) === '') {
			setValue(control, value);
		}
	}
}

function setValue(control: Control, value: string): void {
	if (control instanceof HTMLSelectElement) {
		const wanted = value.toLowerCase();
		const option = [...control.options].find(
			(choice) =>
				choice.value.toLowerCase() === wanted || choice.text.trim().toLowerCase() === wanted,
		);
		if (!option) return;
		control.value = option.value;
	} else {
		control.value = control.maxLength > 0 ? value.slice(0, control.maxLength) : value;
	}
	control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
	control.dispatchEvent(new Event('change', { bubbles: true }));
}

function submitted(form: HTMLFormElement, edited: WeakSet<Control>): void {
	if (location.protocol !== 'https:') return;
	const controls = formControls(form);
	const sensitive = controls.some(
		(control) =>
			(control instanceof HTMLInputElement && control.type === 'password') ||
			(visible(control) && isSensitiveField(traits(control))),
	);
	if (sensitive) return;
	const entries = new Map<AutofillField, string>();
	for (const control of controls) {
		if (!edited.has(control) || !visible(control)) continue;
		const kind = kindOf(control);
		const value = valueOf(control).trim();
		if (kind === null || value === '' || value.length > AUTOFILL_VALUE_MAX_LENGTH) continue;
		if (!entries.has(kind)) entries.set(kind, value);
	}
	if (entries.size === 0) return;
	ipcRenderer.send(
		AUTOFILL_SUBMITTED_CHANNEL,
		[...entries].map(([field, value]) => ({ field, value })),
	);
}

function targetsFor(field: Control): Target[] {
	const controls = field.form
		? formControls(field.form)
		: [...document.querySelectorAll('input, select, textarea')]
				.map(control)
				.filter((candidate): candidate is Control => candidate !== null && candidate.form === null);
	return controls.flatMap((candidate) => {
		const kind = kindOf(candidate);
		return kind !== null && fillable(candidate) ? [{ control: candidate, kind }] : [];
	});
}

function formControls(form: HTMLFormElement): Control[] {
	return [...form.elements]
		.map(control)
		.filter((candidate): candidate is Control => candidate !== null);
}

function fillable(candidate: Control): boolean {
	const readOnly = !(candidate instanceof HTMLSelectElement) && candidate.readOnly;
	return !candidate.disabled && !readOnly && valueOf(candidate) === '' && visible(candidate);
}

function visible(element: Element): boolean {
	if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
	if (element.closest('[inert], [aria-hidden="true"]')) return false;
	const rect = element.getBoundingClientRect();
	return (
		rect.width >= MIN_FIELD_SIZE &&
		rect.height >= MIN_FIELD_SIZE &&
		rect.right + scrollX > 0 &&
		rect.bottom + scrollY > 0
	);
}

function kindOf(candidate: Control): AutofillField | null {
	return fieldKind(traits(candidate));
}

function traits(candidate: Control): FieldTraits {
	return {
		tag: candidate.localName,
		type: candidate instanceof HTMLInputElement ? candidate.type : '',
		autocomplete: candidate.getAttribute('autocomplete') ?? '',
		name: candidate.name,
		id: candidate.id,
		label: labelOf(candidate),
		placeholder: candidate instanceof HTMLSelectElement ? '' : candidate.placeholder,
	};
}

function labelOf(candidate: Control): string {
	const labelledBy = (candidate.getAttribute('aria-labelledby') ?? '')
		.split(/\s+/u)
		.flatMap((id) => {
			const label = id === '' ? null : document.getElementById(id);
			return label ? [ownText(label)] : [];
		});
	return [
		...[...(candidate.labels ?? [])].map(ownText),
		candidate.getAttribute('aria-label') ?? '',
		...labelledBy,
	].join(' ');
}

function ownText(element: Element): string {
	const copy = element.cloneNode(true);
	if (!(copy instanceof Element)) return '';
	for (const inner of copy.querySelectorAll('input, select, textarea, button, script, style')) {
		inner.remove();
	}
	return copy.textContent ?? '';
}

function valueOf(candidate: Control): string {
	if (!(candidate instanceof HTMLSelectElement)) return candidate.value;
	return candidate.value === '' ? '' : (candidate.selectedOptions[0]?.text ?? '');
}

function controlAt(event: Event): Control | null {
	return control(event.composedPath()[0] ?? null);
}

function control(target: unknown): Control | null {
	return target instanceof HTMLInputElement ||
		target instanceof HTMLSelectElement ||
		target instanceof HTMLTextAreaElement
		? target
		: null;
}

function deepActiveElement(): Element | null {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
	return active;
}

function pageOffer(value: unknown): AutofillPageOffer | null {
	if (typeof value !== 'object' || value === null) return null;
	const fields: unknown = Reflect.get(value, 'fields');
	const style: unknown = Reflect.get(value, 'style');
	const glyph: unknown = Reflect.get(value, 'glyph');
	if (!Array.isArray(fields) || typeof style !== 'string' || typeof glyph !== 'string') return null;
	return { fields: fields.filter(isAutofillField), style, glyph };
}

function filled(value: unknown): ReadonlyMap<AutofillField, string> {
	if (typeof value !== 'object' || value === null) return new Map();
	return new Map(
		Object.entries(value).flatMap(([field, text]: [string, unknown]) =>
			isAutofillField(field) && typeof text === 'string' ? [[field, text] as const] : [],
		),
	);
}
