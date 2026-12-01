export const SEGMENT_GAP_PX = 3;

export type TimelineSegment = Readonly<{ start: number; end: number; index: number }>;

export function timelineSegments(starts: readonly number[], max: number): TimelineSegment[] {
	const cuts = [...new Set(starts)]
		.filter((start) => start > 0 && start < max)
		.sort((a, b) => a - b);
	const edges = [0, ...cuts, Math.max(0, max)];
	return edges.slice(1).map((end, index) => ({ start: edges[index] ?? 0, end, index }));
}

export function segmentAt(segments: readonly TimelineSegment[], seconds: number): number {
	const index = segments.findIndex((segment) => seconds < segment.end);
	return index === -1 ? segments.length - 1 : index;
}

export function timelineOffset(
	segments: readonly TimelineSegment[],
	seconds: number,
	max: number,
): string {
	const share = max > 0 ? Math.min(1, Math.max(0, seconds / max)) : 0;
	const index = segmentAt(segments, seconds);
	return `calc((100% - ${gapsOf(segments)}px) * ${share} + ${index * SEGMENT_GAP_PX}px)`;
}

export function segmentWidth(
	segments: readonly TimelineSegment[],
	segment: TimelineSegment,
	max: number,
): string {
	const share = max > 0 ? (segment.end - segment.start) / max : 1 / segments.length;
	return `calc((100% - ${gapsOf(segments)}px) * ${share})`;
}

export function segmentFill(segment: TimelineSegment, seconds: number): number {
	const length = segment.end - segment.start;
	return length > 0 ? Math.min(1, Math.max(0, (seconds - segment.start) / length)) : 0;
}

export function timeAt(
	segments: readonly TimelineSegment[],
	x: number,
	width: number,
	max: number,
): number {
	const usable = width - gapsOf(segments);
	if (max <= 0 || usable <= 0) return 0;
	const segment =
		segments.find(
			(each) => x <= (each.end / max) * usable + each.index * SEGMENT_GAP_PX + SEGMENT_GAP_PX / 2,
		) ?? segments.at(-1);
	if (!segment) return 0;
	const seconds = ((x - segment.index * SEGMENT_GAP_PX) / usable) * max;
	return Math.min(segment.end, Math.max(segment.start, seconds));
}

function gapsOf(segments: readonly TimelineSegment[]): number {
	return Math.max(0, segments.length - 1) * SEGMENT_GAP_PX;
}
