import { BRIDGE_AGENT_CONTEXT_PATH } from '$contract/protocol-contract.generated';
import {
	CONTEXT_MEDIA_CATEGORIES,
	type ContextMedia,
	type ContextMediaCategory,
} from '$contract/workstream-images';
import { agoLabel } from '$lib/brain/domain/brain';

export type ContextMediaListing =
	| Readonly<{ workstreamId: string; status: 'loading' }>
	| Readonly<{ workstreamId: string; status: 'ready'; media: readonly ContextMedia[] }>
	| Readonly<{ workstreamId: string; status: 'failed'; error: string }>;

export type ContextMediaTab = Readonly<{ category: ContextMediaCategory | 'all'; count: number }>;
export type MediaPanelPlace = Readonly<{
	category: ContextMediaTab['category'];
	scrollTop: number;
}>;

export const MEDIA_PANEL_PLACES_SETTING = 'chat.media-panel-places';
const MEDIA_PANEL_PLACES_KEPT = 200;
const PLACE_CATEGORIES: ReadonlySet<unknown> = new Set(['all', ...CONTEXT_MEDIA_CATEGORIES]);

export function touchesContextMedia(changedPaths: readonly string[] | null): boolean {
	return (
		changedPaths === null ||
		changedPaths.some(
			(path) =>
				path === BRIDGE_AGENT_CONTEXT_PATH || path.startsWith(`${BRIDGE_AGENT_CONTEXT_PATH}/`),
		)
	);
}

export function contextMediaTabs(media: readonly ContextMedia[]): ContextMediaTab[] {
	const tabs = CONTEXT_MEDIA_CATEGORIES.map((category) => ({
		category,
		count: media.filter((item) => item.category === category).length,
	})).filter(({ count }) => count > 0);
	return [{ category: 'all', count: media.length }, ...tabs];
}

export function contextMediaAge(modifiedAt: string, now: number): string {
	return agoLabel(modifiedAt, now);
}

export function readMediaPanelPlaces(setting: string | undefined): Map<string, MediaPanelPlace> {
	const places = new Map<string, MediaPanelPlace>();
	let stored: unknown;
	try {
		stored = JSON.parse(setting ?? '[]');
	} catch {
		return places;
	}
	if (!Array.isArray(stored)) return places;
	for (const entry of stored) {
		if (!Array.isArray(entry)) continue;
		const [workstreamId, place]: unknown[] = entry;
		const kept = readMediaPanelPlace(place);
		if (typeof workstreamId === 'string' && kept) places.set(workstreamId, kept);
	}
	return places;
}

export function withMediaPanelPlace(
	places: ReadonlyMap<string, MediaPanelPlace>,
	workstreamId: string,
	place: MediaPanelPlace,
): Map<string, MediaPanelPlace> {
	const next = new Map(places);
	next.delete(workstreamId);
	next.set(workstreamId, place);
	for (const oldest of next.keys()) {
		if (next.size <= MEDIA_PANEL_PLACES_KEPT) break;
		next.delete(oldest);
	}
	return next;
}

export function sameMediaPanelPlace(
	left: MediaPanelPlace | undefined,
	right: MediaPanelPlace,
): boolean {
	return left?.category === right.category && left.scrollTop === right.scrollTop;
}

function readMediaPanelPlace(raw: unknown): MediaPanelPlace | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const category: unknown = Reflect.get(raw, 'category');
	const scrollTop: unknown = Reflect.get(raw, 'scrollTop');
	if (!isPlaceCategory(category)) return null;
	if (typeof scrollTop !== 'number' || !Number.isFinite(scrollTop) || scrollTop < 0) return null;
	return { category, scrollTop };
}

function isPlaceCategory(value: unknown): value is MediaPanelPlace['category'] {
	return PLACE_CATEGORIES.has(value);
}
