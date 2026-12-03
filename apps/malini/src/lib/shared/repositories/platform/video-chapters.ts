import type { VideoChapter } from '$contract/workstream-images';
import { fileSize, openNoFollow } from './images';

const MAX_CHAPTERS_BYTES = 256 * 1024;
const STAMP = String.raw`(?:\d+:)?\d{1,2}:\d{2}[.,]\d{3}`;
const TIMING = new RegExp(String.raw`^(${STAMP})\s+-->\s+${STAMP}`, 'u');
const ENTITIES: Readonly<Record<string, string>> = {
	amp: '&',
	lt: '<',
	gt: '>',
	nbsp: ' ',
	lrm: '',
	rlm: '',
};

export function parseVideoChapters(vtt: string): VideoChapter[] {
	const text = vtt.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
	if (!/^WEBVTT(?:[ \t]|$)/u.test(text.split('\n', 1)[0] ?? '')) return [];
	const chapters = new Map<number, string>();
	for (const block of text.split(/\n{2,}/u)) {
		const lines = block.split('\n');
		const timing = lines.findIndex((line) => TIMING.test(line));
		const stamp = TIMING.exec(lines[timing] ?? '')?.[1];
		const title = cueText(lines.slice(timing + 1).join(' '));
		const start = stamp === undefined ? null : seconds(stamp);
		if (start !== null && title.length > 0 && !chapters.has(start)) chapters.set(start, title);
	}
	return [...chapters]
		.map(([start, title]) => ({ start, title }))
		.sort((first, second) => first.start - second.start);
}

export async function readVideoChapters(path: string | null): Promise<VideoChapter[]> {
	const file = path === null ? null : await openNoFollow(path);
	if (file === null) return [];
	try {
		if ((await fileSize(file)) > MAX_CHAPTERS_BYTES) return [];
		return parseVideoChapters(await file.readFile('utf8'));
	} finally {
		await file.close();
	}
}

function seconds(stamp: string): number {
	return stamp
		.replace(',', '.')
		.split(':')
		.reduce((total, part) => total * 60 + Number(part), 0);
}

function cueText(raw: string): string {
	return raw
		.replace(/<[^>]*>/gu, '')
		.replace(/&(\w+);/gu, (entity, name: string) => ENTITIES[name] ?? entity)
		.replace(/\s+/gu, ' ')
		.trim();
}
