export const VIDEO_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

const SLOW_SPEEDS: readonly VideoSpeed[] = [1, 0.5, 0.25];

export type VideoSpeed = (typeof VIDEO_SPEEDS)[number];

export type VideoPreferences = Readonly<{
	muted: boolean;
	volume: number;
	speed: VideoSpeed;
	remaining: boolean;
}>;

export const DEFAULT_VIDEO_PREFERENCES: VideoPreferences = {
	muted: true,
	volume: 1,
	speed: 1,
	remaining: false,
};

export function parseVideoPreferences(raw: string | null): VideoPreferences {
	let saved: unknown;
	try {
		saved = JSON.parse(raw ?? 'null');
	} catch {
		return DEFAULT_VIDEO_PREFERENCES;
	}
	if (typeof saved !== 'object' || saved === null) return DEFAULT_VIDEO_PREFERENCES;
	const muted: unknown = Reflect.get(saved, 'muted');
	const volume: unknown = Reflect.get(saved, 'volume');
	const speed: unknown = Reflect.get(saved, 'speed');
	const remaining: unknown = Reflect.get(saved, 'remaining');
	return {
		muted: typeof muted === 'boolean' ? muted : DEFAULT_VIDEO_PREFERENCES.muted,
		volume:
			typeof volume === 'number' && volume >= 0 && volume <= 1
				? volume
				: DEFAULT_VIDEO_PREFERENCES.volume,
		speed: VIDEO_SPEEDS.find((each) => each === speed) ?? DEFAULT_VIDEO_PREFERENCES.speed,
		remaining: typeof remaining === 'boolean' ? remaining : DEFAULT_VIDEO_PREFERENCES.remaining,
	};
}

export function nextVideoSpeed(speed: VideoSpeed): VideoSpeed {
	const at = SLOW_SPEEDS.indexOf(speed);
	return at === -1 ? 1 : (SLOW_SPEEDS[(at + 1) % SLOW_SPEEDS.length] ?? 1);
}

export function stepVideoSpeed(speed: VideoSpeed, by: number): VideoSpeed {
	const at = Math.min(VIDEO_SPEEDS.length - 1, Math.max(0, VIDEO_SPEEDS.indexOf(speed) + by));
	return VIDEO_SPEEDS[at] ?? speed;
}
