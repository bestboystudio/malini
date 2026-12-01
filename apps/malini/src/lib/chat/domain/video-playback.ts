import type { VideoChapter } from '$contract/workstream-images';

const RESUME_FROM_SECONDS = 30;
const RESUME_END_MARGIN_SECONDS = 5;
const REMEMBERED_POSITIONS = 200;

export type VideoPositions = Readonly<Record<string, number>>;

export function videoChaptersKey(workstreamId: string, path: string): string {
	return `${workstreamId}\u0000${path}`;
}

export function chapterAt(chapters: readonly VideoChapter[], seconds: number): VideoChapter | null {
	return chapters.filter((chapter) => chapter.start <= seconds).at(-1) ?? null;
}

export function resumePoint(saved: number | undefined, duration: number): number | null {
	if (saved === undefined || !(duration >= RESUME_FROM_SECONDS)) return null;
	return saved >= 1 && saved < duration - RESUME_END_MARGIN_SECONDS ? saved : null;
}

export function rememberPosition(
	positions: VideoPositions,
	key: string,
	seconds: number,
	duration: number,
): VideoPositions {
	const { [key]: _left, ...rest } = positions;
	if (resumePoint(seconds, duration) === null) return rest;
	const kept = Object.entries(rest).slice(1 - REMEMBERED_POSITIONS);
	return Object.fromEntries([...kept, [key, Math.round(seconds * 10) / 10]]);
}

export function parseVideoPositions(raw: string | null): VideoPositions {
	let saved: unknown;
	try {
		saved = JSON.parse(raw ?? 'null');
	} catch {
		return {};
	}
	if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
	return Object.fromEntries(
		Object.entries(saved).filter(
			(entry): entry is [string, number] =>
				typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0,
		),
	);
}

export function clock(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(whole / 60);
	const rest = String(whole % 60).padStart(2, '0');
	if (minutes < 60) return `${minutes}:${rest}`;
	return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`;
}
