import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGit } from '$main/git/run';

export const NOTES_FILE = 'README.md';

export async function mergeNotes(base: string, ours: string, theirs: string): Promise<string> {
	if (ours === theirs || base === theirs) return ours;
	if (base === ours) return theirs;
	const folder = await mkdtemp(join(tmpdir(), 'malini-notes-'));
	try {
		const files = ['ours', 'base', 'theirs'].map((name) => join(folder, name));
		await Promise.all(
			[ours, base, theirs].map((text, index) => writeFile(files[index] ?? '', text)),
		);
		return await runGit(['merge-file', '-p', '--union', ...files]);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}
