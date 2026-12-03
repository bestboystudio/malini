import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { dirname, join } from 'node:path';
import { promises as originalFs } from 'original-fs';
import { isErrnoException } from '$main/errors';
import {
	AGENT_ATTACHMENTS_PATH,
	AGENT_CONTEXT_PATH,
	KEPT_WORKSTREAMS_DIR_NAME,
	validateWorkstreamId,
	workstreamsRoot,
} from '$main/git/paths';

const { copyFile, lstat, mkdir, open, readdir, rename, rm, rmdir, writeFile } = originalFs;

// ponytail: an archived workstream keeps its attachments, the text notes in its context folder and every file its chats showed until it is deleted; age them out if they pile up
const KEPT_FOLDERS = [AGENT_CONTEXT_PATH, AGENT_ATTACHMENTS_PATH] as const;
const SHOWN_DIR_NAME = 'shown';
const PRUNED_MARK = '.pruned';
const KEPT_TEXT_LIMIT_BYTES = 10 * 1024 * 1024;
const TEXT_SNIFF_BYTES = 8192;
const REBUILT_DIRECTORIES = new Set([
	'.build',
	'.cache',
	'.git',
	'.gradle',
	'.next',
	'.nuxt',
	'.parcel-cache',
	'.svelte-kit',
	'.turbo',
	'.venv',
	'.vite',
	'DerivedData',
	'Pods',
	'__pycache__',
	'node_modules',
	'venv',
]);
const BUNDLE_DIRECTORY = /\.(?:app|bundle|dSYM|framework|xcarchive)$/u;

function keptFoldersRoot(checkoutsRoot: string): string {
	return join(workstreamsRoot(checkoutsRoot), KEPT_WORKSTREAMS_DIR_NAME);
}

function keptFoldersOf(checkoutsRoot: string, workstreamId: string): string {
	validateWorkstreamId(workstreamId);
	return join(keptFoldersRoot(checkoutsRoot), workstreamId);
}

export async function keepFolders(
	checkoutsRoot: string,
	workstreamId: string,
	checkout: string,
): Promise<void> {
	const kept = keptFoldersOf(checkoutsRoot, workstreamId);
	for (const folder of KEPT_FOLDERS) await moveMerging(join(checkout, folder), join(kept, folder));
}

export async function restoreKeptFolders(
	checkoutsRoot: string,
	workstreamId: string,
	checkout: string,
): Promise<void> {
	const kept = keptFoldersOf(checkoutsRoot, workstreamId);
	for (const folder of KEPT_FOLDERS) await moveMerging(join(kept, folder), join(checkout, folder));
	for (const entry of await readdir(kept).catch(() => [])) {
		if (entry !== SHOWN_DIR_NAME) await rm(join(kept, entry), { recursive: true, force: true });
	}
	await rmdir(kept).catch(() => undefined);
}

export async function keepShownFile(
	checkoutsRoot: string,
	workstreamId: string,
	key: string,
	file: string,
): Promise<void> {
	if (!(await entryAt(file))?.isFile()) return;
	const kept = shownFileOf(checkoutsRoot, workstreamId, key);
	const partial = `${kept}.${randomUUID()}.partial`;
	await mkdir(dirname(kept), { recursive: true });
	try {
		await copyFile(file, partial);
		await rename(partial, kept);
	} catch (error) {
		await rm(partial, { force: true });
		throw error;
	}
}

export async function shownFile(
	checkoutsRoot: string,
	workstreamId: string,
	key: string,
): Promise<string | null> {
	const kept = shownFileOf(checkoutsRoot, workstreamId, key);
	return (await entryAt(kept)) === null ? null : kept;
}

function shownFileOf(checkoutsRoot: string, workstreamId: string, key: string): string {
	const name = createHash('sha256').update(key).digest('hex');
	return join(keptFoldersOf(checkoutsRoot, workstreamId), SHOWN_DIR_NAME, name);
}

export function dropKeptFolders(checkoutsRoot: string, workstreamId: string): Promise<void> {
	return rm(keptFoldersOf(checkoutsRoot, workstreamId), { recursive: true, force: true });
}

export async function pruneKeptContext(checkoutsRoot: string, workstreamId: string): Promise<void> {
	const kept = keptFoldersOf(checkoutsRoot, workstreamId);
	if ((await entryAt(kept)) === null) return;
	await pruneToSmallText(join(kept, AGENT_CONTEXT_PATH));
	await writeFile(join(kept, PRUNED_MARK), '');
}

export async function keptContextPruned(
	checkoutsRoot: string,
	workstreamId: string,
): Promise<boolean> {
	return (await entryAt(join(keptFoldersOf(checkoutsRoot, workstreamId), PRUNED_MARK))) !== null;
}

async function pruneToSmallText(directory: string): Promise<void> {
	const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		const path = join(directory, entry.name);
		if (
			entry.isDirectory() &&
			!REBUILT_DIRECTORIES.has(entry.name) &&
			!BUNDLE_DIRECTORY.test(entry.name)
		) {
			await pruneToSmallText(path);
			await rmdir(path).catch(() => undefined);
			continue;
		}
		if (entry.isFile() && (await isSmallText(path).catch(() => false))) continue;
		await rm(path, { recursive: true, force: true });
	}
}

async function isSmallText(path: string): Promise<boolean> {
	const handle = await open(path, 'r');
	try {
		if ((await handle.stat()).size > KEPT_TEXT_LIMIT_BYTES) return false;
		const { buffer, bytesRead } = await handle.read(
			Buffer.alloc(TEXT_SNIFF_BYTES),
			0,
			TEXT_SNIFF_BYTES,
			0,
		);
		return !buffer.subarray(0, bytesRead).includes(0);
	} finally {
		await handle.close();
	}
}

interface LeftoverFile {
	readonly path: string;
	readonly regular: boolean;
}

interface CheckoutLeftovers {
	readonly rebuilt: string[];
	readonly files: LeftoverFile[];
	readonly nested: string[];
}

export async function clearLeftoverCheckout(
	checkoutsRoot: string,
	workstreamId: string,
	checkout: string,
	removable: (files: readonly LeftoverFile[]) => Promise<ReadonlySet<string>>,
): Promise<readonly string[]> {
	if (!(await entryAt(checkout))?.isDirectory()) return [];
	if ((await entryAt(join(checkout, '.git'))) !== null) return ['.git'];
	await keepFolders(checkoutsRoot, workstreamId, checkout);
	const leftovers: CheckoutLeftovers = { rebuilt: [], files: [], nested: [] };
	await collectLeftovers(checkout, '', leftovers);
	for (const path of leftovers.rebuilt) {
		await rm(join(checkout, path), { recursive: true, force: true });
	}
	const removed = await removable(leftovers.files);
	for (const { path } of leftovers.files) {
		if (removed.has(path)) await rm(join(checkout, path), { force: true });
	}
	await removeEmptyFolders(checkout);
	return [
		...leftovers.nested,
		...leftovers.files.flatMap(({ path }) => (removed.has(path) ? [] : [path])),
	];
}

async function collectLeftovers(
	checkout: string,
	folder: string,
	leftovers: CheckoutLeftovers,
): Promise<void> {
	const entries = await readdir(join(checkout, folder), { withFileTypes: true });
	if (folder !== '' && entries.some(({ name }) => name === '.git')) {
		leftovers.nested.push(folder);
		return;
	}
	for (const entry of entries) {
		const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
		if (KEPT_FOLDERS.some((kept) => kept === path)) continue;
		if (!entry.isDirectory()) leftovers.files.push({ path, regular: entry.isFile() });
		else if (REBUILT_DIRECTORIES.has(entry.name) || BUNDLE_DIRECTORY.test(entry.name)) {
			leftovers.rebuilt.push(path);
		} else await collectLeftovers(checkout, path, leftovers);
	}
}

async function removeEmptyFolders(directory: string): Promise<void> {
	const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
	if (entries.some(({ name }) => name === '.git')) return;
	for (const entry of entries) {
		if (entry.isDirectory()) await removeEmptyFolders(join(directory, entry.name));
	}
	await rmdir(directory).catch(() => undefined);
}

export async function sweepKeptFolders(
	checkoutsRoot: string,
	isWorkstream: (workstreamId: string) => boolean,
): Promise<void> {
	const root = keptFoldersRoot(checkoutsRoot);
	const entries = await readdir(root).catch(() => []);
	for (const entry of entries) {
		if (!isWorkstream(entry)) await rm(join(root, entry), { recursive: true, force: true });
	}
}

async function moveMerging(from: string, to: string): Promise<void> {
	const source = await entryAt(from);
	if (source === null) return;
	const target = await entryAt(to);
	if (target === null) {
		await mkdir(dirname(to), { recursive: true });
		await rename(from, to);
		return;
	}
	if (!source.isDirectory() || !target.isDirectory()) return;
	for (const entry of await readdir(from)) await moveMerging(join(from, entry), join(to, entry));
}

async function entryAt(path: string): Promise<Stats | null> {
	try {
		return await lstat(path);
	} catch (error) {
		if (isErrnoException(error) && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
			return null;
		}
		throw error;
	}
}
