export type ScratchpadState =
	| Readonly<{ status: 'loading' }>
	| Readonly<{ status: 'ready'; content: string | null }>
	| Readonly<{ status: 'failed'; error: string }>;

export type ScratchpadStart = Readonly<{ prompt: string; onStarted: () => void }>;

export function scratchpadKey(repositoryFullName: string): string {
	return repositoryFullName.trim().toLowerCase();
}

export function isScratchpadContent(content: string): boolean {
	try {
		const value: unknown = JSON.parse(content);
		return (
			typeof value === 'object' &&
			value !== null &&
			!Array.isArray(value) &&
			Reflect.get(value, 'type') === 'doc'
		);
	} catch {
		return false;
	}
}

export const SCRATCHPAD_SPOTS_SETTING = 'scratchpad.spots';
const SCRATCHPAD_SPOTS_KEPT = 200;

export function readScratchpadSpots(setting: string | undefined): Map<string, number> {
	const spots = new Map<string, number>();
	let stored: unknown;
	try {
		stored = JSON.parse(setting ?? '[]');
	} catch {
		return spots;
	}
	if (!Array.isArray(stored)) return spots;
	for (const entry of stored) {
		if (!Array.isArray(entry)) continue;
		const [repository, pos]: unknown[] = entry;
		if (
			typeof repository === 'string' &&
			typeof pos === 'number' &&
			Number.isInteger(pos) &&
			pos >= 0
		) {
			spots.set(repository, pos);
		}
	}
	return spots;
}

export function withScratchpadSpot(
	spots: ReadonlyMap<string, number>,
	repository: string,
	pos: number,
): Map<string, number> {
	const next = new Map(spots);
	next.delete(repository);
	next.set(repository, pos);
	for (const [oldest] of next) {
		if (next.size <= SCRATCHPAD_SPOTS_KEPT) break;
		next.delete(oldest);
	}
	return next;
}
