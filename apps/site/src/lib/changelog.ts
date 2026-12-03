export type Kind = 'New' | 'Fix' | 'Faster';
export type Change = Readonly<{ kind?: Kind; summary: string }>;
export type Release = Readonly<{ version: string; changes: readonly Change[] }>;
export type Day = Readonly<{ date: string; releases: readonly Release[] }>;

type Published = Readonly<{ tag_name: string; published_at: string; body: string }>;

const ITEM = /^\* (feat|fix|perf)(?:\([^)]*\))?!?: (.+?)(?: by @\S+ in \S+)?$/u;
const KINDS: Readonly<Partial<Record<string, Kind>>> = { feat: 'New', fix: 'Fix', perf: 'Faster' };

export function changelogDays(releases: readonly unknown[]): Day[] {
	const days = new Map<string, Release[]>();
	for (const release of releases
		.filter(isPublished)
		.toSorted((a, b) => b.published_at.localeCompare(a.published_at))) {
		const date = release.published_at.slice(0, 10);
		const version = release.tag_name.replace(/^v/u, '');
		days.set(date, [...(days.get(date) ?? []), { version, changes: changes(release.body) }]);
	}
	return [...days].map(([date, releases]) => ({ date, releases }));
}

function isPublished(release: unknown): release is Published {
	return (
		typeof release === 'object' &&
		release !== null &&
		'draft' in release &&
		release.draft === false &&
		'prerelease' in release &&
		release.prerelease === false &&
		'tag_name' in release &&
		typeof release.tag_name === 'string' &&
		'published_at' in release &&
		typeof release.published_at === 'string' &&
		'body' in release &&
		typeof release.body === 'string'
	);
}

function changes(body: string): Change[] {
	const lines = body.split(/\r?\n/u).map((line) => line.trim());
	if (!lines.some((line) => line.startsWith('* '))) {
		const [note = ''] = lines.filter(Boolean);
		return note ? [{ summary: sentence(note.replace(/\.$/u, '')) }] : [];
	}
	return lines.flatMap((line) => {
		const [, type = '', title = ''] = ITEM.exec(line) ?? [];
		const kind = KINDS[type];
		return kind ? [{ kind, summary: sentence(title) }] : [];
	});
}

function sentence(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
