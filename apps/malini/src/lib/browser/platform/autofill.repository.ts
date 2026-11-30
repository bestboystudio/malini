import type { MaliniDatabase } from '$main/db/driver';
import { column, get, nowIso8601, run, scalar } from '$main/db/rows';

export function sealedDetails(db: MaliniDatabase): Uint8Array | null {
	return get<{ sealed: Uint8Array }>(db, 'SELECT sealed FROM browser_autofill')?.sealed ?? null;
}

export function saveSealedDetails(db: MaliniDatabase, sealed: Uint8Array): void {
	run(
		db,
		`INSERT INTO browser_autofill (id, sealed, saved_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET sealed = excluded.sealed, saved_at = excluded.saved_at`,
		sealed,
		nowIso8601(),
	);
}

export function deleteDetails(db: MaliniDatabase): void {
	run(db, 'DELETE FROM browser_autofill');
}

export function neverSites(db: MaliniDatabase): string[] {
	return column(db, 'SELECT site FROM browser_autofill_never_sites ORDER BY site');
}

export function isNeverSite(db: MaliniDatabase, site: string): boolean {
	return scalar(db, 'SELECT COUNT(*) FROM browser_autofill_never_sites WHERE site = ?', site) > 0;
}

export function addNeverSite(db: MaliniDatabase, site: string): void {
	run(
		db,
		'INSERT OR IGNORE INTO browser_autofill_never_sites (site, declined_at) VALUES (?, ?)',
		site,
		nowIso8601(),
	);
}

export function removeNeverSite(db: MaliniDatabase, site: string): void {
	run(db, 'DELETE FROM browser_autofill_never_sites WHERE site = ?', site);
}
