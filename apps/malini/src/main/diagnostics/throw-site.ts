import { readFileSync } from 'node:fs';
import { SourceMap, type SourceMapPayload } from 'node:module';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRAME_LOCATION =
	/^\s*at .*?\(?((?:file:\/\/|https?:\/\/[^/\s()]+)?(?:\/|[A-Za-z]:\\)[^\s()?]+)(?:\?[^\s()]*)?:(\d+):(\d+)\)?$/u;
const SERVED = /^https?:/u;
const APP_SOURCE = /\/(?:src\/((?:lib|main|contract)\/.+)|(packages\/(?!.*\/node_modules\/).+))$/u;
const ERROR_FACTORIES = new Set(['main/errors.ts']);

type Origin = Readonly<{ file: string; line: number | null }>;

const sourceMaps = new Map<string, SourceMap | null>();

export function throwSite(error: unknown): string | null {
	return throwSites(error, 1)[0] ?? null;
}

export function throwSites(error: unknown, limit: number): string[] {
	if (!(error instanceof Error) || typeof error.stack !== 'string') return [];
	return stackSites(error.stack, limit);
}

export function stackSites(stack: string, limit: number): string[] {
	const sites: string[] = [];
	for (const frame of stack.split('\n')) {
		if (sites.length === limit) break;
		const origin = frameOrigin(frame);
		const source = origin && appSource(origin.file);
		if (!source || ERROR_FACTORIES.has(source)) continue;
		const site = origin.line === null ? source : `${source}:${origin.line}`;
		if (sites.at(-1) !== site) sites.push(site);
	}
	return sites;
}

function frameOrigin(frame: string): Origin | null {
	const match = FRAME_LOCATION.exec(frame);
	if (!match?.[1]) return null;
	if (SERVED.test(match[1])) return { file: new URL(match[1]).pathname, line: null };
	const file = localPath(match[1]);
	if (file === null || file.includes('/node_modules/')) return null;
	const line = Number(match[2]);
	const map = sourceMapOf(file);
	if (map === null) return { file, line };
	const origin = map.findOrigin(line, Number(match[3]));
	return 'fileName' in origin
		? { file: forwardSlashes(resolve(dirname(file), origin.fileName)), line: origin.lineNumber }
		: null;
}

function localPath(location: string): string | null {
	if (!location.startsWith('file://')) return forwardSlashes(location);
	try {
		return forwardSlashes(fileURLToPath(location));
	} catch {
		return null;
	}
}

function forwardSlashes(path: string): string {
	return path.replaceAll(sep, '/');
}

function appSource(file: string): string | null {
	if (file.includes('/node_modules/')) return null;
	const match = APP_SOURCE.exec(file);
	return match?.[1] ?? match?.[2] ?? null;
}

function sourceMapOf(file: string): SourceMap | null {
	if (!file.endsWith('.js')) return null;
	const known = sourceMaps.get(file);
	if (known !== undefined) return known;
	const map = readSourceMap(`${file}.map`);
	sourceMaps.set(file, map);
	return map;
}

function readSourceMap(path: string): SourceMap | null {
	try {
		const payload: unknown = JSON.parse(readFileSync(path, 'utf8'));
		return isSourceMapPayload(payload) ? new SourceMap(payload) : null;
	} catch {
		return null;
	}
}

function isSourceMapPayload(value: unknown): value is SourceMapPayload {
	return (
		typeof value === 'object' &&
		value !== null &&
		'mappings' in value &&
		typeof value.mappings === 'string' &&
		'sources' in value &&
		Array.isArray(value.sources)
	);
}
