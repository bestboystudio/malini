export type AgentElementRect = Readonly<{
	top: number;
	left: number;
	width: number;
	height: number;
}>;

export type AgentElementReference = Readonly<{
	url: string;
	rect: AgentElementRect;
	domPath?: string;
	html?: string;
	text?: string;
	source?: string;
	comment?: string;
	screenshot?: string;
}>;

export const MAX_ELEMENT_REFERENCES = 5;

const LINE_BREAK = /[\n\r\0]/u;

export function elementReferenceChipLines(reference: AgentElementReference): readonly string[] {
	const { top, left, width, height } = reference.rect;
	const place = reference.source ? `Source: ${reference.source}` : reference.domPath;
	return [
		...(place ? [place] : []),
		`Box: top=${cssPixels(top)}, left=${cssPixels(left)}, width=${cssPixels(width)}, height=${cssPixels(height)}`,
		...(reference.comment ? [`Comment: ${reference.comment}`] : []),
	];
}

export function elementReferenceName(reference: AgentElementReference): string {
	if (reference.domPath === undefined) {
		return `Area ${Math.round(reference.rect.width)} × ${Math.round(reference.rect.height)}`;
	}
	const leaf = reference.domPath.split('>').at(-1)?.trim();
	return leaf || reference.url;
}

export function elementReferenceLabel(reference: AgentElementReference): string {
	const name = elementReferenceName(reference);
	return reference.comment ? `${name} · ${reference.comment}` : name;
}

export function elementReferenceLocator(reference: AgentElementReference): string {
	if (reference.domPath !== undefined) return reference.domPath;
	const { top, left, width, height } = reference.rect;
	return `area ${[left, top, width, height].map(Math.round).join(',')}`;
}

export function elementReferenceKey(reference: AgentElementReference): string {
	return `${reference.url}\n${elementReferenceLocator(reference)}`;
}

export function sanitizeAgentElementReferences(value: unknown): AgentElementReference[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const references: AgentElementReference[] = [];
	for (const candidate of value) {
		const reference = readElementReference(candidate);
		if (!reference) continue;
		const key = elementReferenceKey(reference);
		if (seen.has(key)) continue;
		seen.add(key);
		references.push(reference);
		if (references.length >= MAX_ELEMENT_REFERENCES) break;
	}
	return references;
}

function readElementReference(candidate: unknown): AgentElementReference | null {
	if (!isRecord(candidate)) return null;
	const { url, domPath, html, rect } = candidate;
	if (typeof url !== 'string') return null;
	const normalizedUrl = url.trim();
	const normalizedRect = readElementRect(rect);
	if (!normalizedUrl || LINE_BREAK.test(normalizedUrl) || !normalizedRect) return null;
	const element = readElement(domPath, html);
	if (element === null) return null;
	return {
		url: normalizedUrl,
		rect: normalizedRect,
		...element,
		...optionalLine(candidate, 'text'),
		...optionalLine(candidate, 'source'),
		...optionalLine(candidate, 'screenshot'),
		...(typeof candidate.comment === 'string' && candidate.comment.trim()
			? { comment: candidate.comment.trim() }
			: {}),
	};
}

function readElement(domPath: unknown, html: unknown): { domPath?: string; html?: string } | null {
	if (domPath === undefined && html === undefined) return {};
	if (typeof domPath !== 'string' || typeof html !== 'string') return null;
	const normalizedDomPath = domPath.trim();
	if (!normalizedDomPath || !html.trim() || LINE_BREAK.test(normalizedDomPath)) return null;
	return { domPath: normalizedDomPath, html };
}

function optionalLine(
	candidate: Record<string, unknown>,
	key: 'text' | 'source' | 'screenshot',
): Partial<Record<typeof key, string>> {
	const value = candidate[key];
	const normalized = typeof value === 'string' ? value.trim() : '';
	return normalized && !LINE_BREAK.test(normalized) ? { [key]: normalized } : {};
}

function readElementRect(value: unknown): AgentElementRect | null {
	if (!isRecord(value)) return null;
	const { top, left, width, height } = value;
	if (
		!isFiniteNumber(top) ||
		!isFiniteNumber(left) ||
		!isFiniteNumber(width) ||
		!isFiniteNumber(height)
	) {
		return null;
	}
	return { top, left, width, height };
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cssPixels(value: number): string {
	return `${Math.round(value)}px`;
}
