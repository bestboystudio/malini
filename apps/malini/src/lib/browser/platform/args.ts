import {
	browserProfileName,
	pageSite,
	type BrowserBounds,
	type BrowserPageColors,
	type BrowserPickArgs,
	type BrowserTabArgs,
} from '$contract/browser';
import {
	isValidAgentModel,
	isValidAgentRunProfile,
	isValidProviderId,
} from '$shared/providers/providers.platform';
import { BrowserError } from '../browser.platform';

const MAX_PICK_MODELS = 512;
const MAX_MODEL_LABEL_CHARS = 80;

export function readWorkstreamId(args: unknown): string {
	const value = field(args, 'workstreamId');
	if (typeof value !== 'string' || value.trim().length === 0) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `workstreamId` must be a non-empty string',
		);
	}
	return value;
}

export function readTab(args: unknown): BrowserTabArgs {
	const tabId = field(args, 'tabId');
	if (typeof tabId !== 'string' || tabId.trim().length === 0) {
		throw new BrowserError('invalid-argument', 'invalid args: `tabId` must be a non-empty string');
	}
	return { workstreamId: readWorkstreamId(args), tabId };
}

export function readBounds(args: unknown): BrowserBounds {
	const bounds = field(args, 'bounds');
	const x = field(bounds, 'x');
	const y = field(bounds, 'y');
	const width = field(bounds, 'width');
	const height = field(bounds, 'height');
	if (
		!isFiniteNumber(x) ||
		!isFiniteNumber(y) ||
		!isFiniteNumber(width) ||
		!isFiniteNumber(height) ||
		width < 0 ||
		height < 0
	) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `bounds` needs finite `x`, `y`, `width` and `height`, no size below zero',
		);
	}
	return { x, y, width, height };
}

export function readRequestId(args: unknown): string {
	const value = field(args, 'requestId');
	if (typeof value !== 'string' || value.length === 0) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `requestId` must be a non-empty string',
		);
	}
	return value;
}

export function readPick(args: unknown): BrowserPickArgs {
	const provider = field(args, 'provider');
	const model = field(args, 'model');
	const models = field(args, 'models');
	const profile = field(args, 'profile');
	if (!isValidProviderId(provider)) {
		throw new BrowserError('invalid-argument', 'invalid args: `provider` must be a provider id');
	}
	if (!isValidAgentModel(model))
		throw new BrowserError('invalid-argument', 'invalid args: `model` must be a model id');
	if (
		!Array.isArray(models) ||
		models.length > MAX_PICK_MODELS ||
		!models.every(
			(choice) =>
				isValidAgentModel(field(choice, 'id')) &&
				typeof field(choice, 'label') === 'string' &&
				String(field(choice, 'label')).length <= MAX_MODEL_LABEL_CHARS &&
				isValidProviderId(field(choice, 'provider')) &&
				typeof field(choice, 'providerName') === 'string' &&
				String(field(choice, 'providerName')).length <= MAX_MODEL_LABEL_CHARS,
		)
	) {
		throw new BrowserError(
			'invalid-argument',
			`invalid args: \`models\` must list up to ${MAX_PICK_MODELS} models, each an \`id\`, a \`label\`, a \`provider\` and a \`providerName\``,
		);
	}
	if (!isValidAgentRunProfile(profile))
		throw new BrowserError('invalid-argument', 'invalid args: `profile` must be a run profile');
	return {
		...readTab(args),
		provider,
		model,
		models: models.map((choice) => ({
			id: String(field(choice, 'id')),
			label: String(field(choice, 'label')),
			provider: String(field(choice, 'provider')),
			providerName: String(field(choice, 'providerName')),
		})),
		profile,
	};
}

export function readBrowserProfile(args: unknown): string {
	const value = field(args, 'profile');
	const name = typeof value === 'string' ? browserProfileName(value) : null;
	if (name === null) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `profile` must name a browser profile in letters, digits and dashes',
		);
	}
	return name;
}

export function readUrl(args: unknown): string {
	const value = field(args, 'url');
	if (typeof value !== 'string')
		throw new BrowserError('invalid-argument', 'invalid args: `url` must be a string');
	return value;
}

export function readPageColors(args: unknown): BrowserPageColors | null {
	const colors = field(args, 'colors');
	if (colors === null) return null;
	const background = field(colors, 'background');
	const text = field(colors, 'text');
	if (!isHexColor(background) || !isHexColor(text)) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `colors` must be null or hold `background` and `text` as #rrggbb',
		);
	}
	return { background, text };
}

export function readDarkPageSite(args: unknown): string {
	const site = field(args, 'site');
	if (typeof site !== 'string' || pageSite(site) !== site) {
		throw new BrowserError(
			'invalid-argument',
			'invalid args: `site` must be an http or https origin',
		);
	}
	return site;
}

export function readDark(args: unknown): boolean {
	const dark = field(args, 'dark');
	if (typeof dark !== 'boolean')
		throw new BrowserError('invalid-argument', 'invalid args: `dark` must be a boolean');
	return dark;
}

export function readHides(args: unknown): boolean {
	const hides = field(args, 'hides');
	if (typeof hides !== 'boolean')
		throw new BrowserError('invalid-argument', 'invalid args: `hides` must be a boolean');
	return hides;
}

function isHexColor(value: unknown): value is string {
	return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

function field(args: unknown, key: string): unknown {
	return typeof args === 'object' && args !== null ? Reflect.get(args, key) : undefined;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}
