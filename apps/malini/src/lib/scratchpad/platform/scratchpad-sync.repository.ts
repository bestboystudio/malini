import type { ScratchpadShareRequest, ScratchpadSync } from '$contract/scratchpad';
import type { MaliniDatabase } from '$main/db/driver';
import { all, column, get, intToBool, nowIso8601, parseJsonColumn, run } from '$main/db/rows';

type SyncRow = {
	enabled: number;
	home: string | null;
	synced_at: string | null;
	synced_commit: string | null;
	error: string | null;
	people: string;
	waiting_for: string | null;
};

export function scratchpadSync(db: MaliniDatabase, repositoryFullName: string): ScratchpadSync {
	const row = syncRow(db, repositoryFullName);
	const people = parseJsonColumn(row?.people ?? null);
	return {
		repositoryFullName,
		enabled: intToBool(row?.enabled ?? 0),
		home: row?.home ?? null,
		syncedAt: row?.synced_at ?? null,
		error: row?.error ?? null,
		people: Array.isArray(people)
			? people.filter((login): login is string => typeof login === 'string')
			: [],
		waitingFor: row?.waiting_for ?? null,
		requestedBy: requesters(db, repositoryFullName, false),
	};
}

export function isSyncEnabled(db: MaliniDatabase, repositoryFullName: string): boolean {
	return scratchpadSync(db, repositoryFullName).enabled;
}

export function syncedCommit(db: MaliniDatabase, repositoryFullName: string): string | null {
	return syncRow(db, repositoryFullName)?.synced_commit ?? null;
}

export function setSyncEnabled(
	db: MaliniDatabase,
	repositoryFullName: string,
	enabled: boolean,
	home?: string,
): void {
	db.transaction(() => {
		const previous = scratchpadSync(db, repositoryFullName).home;
		run(
			db,
			`INSERT INTO scratchpad_syncs (repository_full_name, enabled, home) VALUES (?, ?, ?)
			 ON CONFLICT (repository_full_name) DO UPDATE SET enabled = excluded.enabled, error = NULL,
			 home = COALESCE(excluded.home, home), waiting_for = NULL`,
			repositoryFullName,
			enabled,
			home ?? null,
		);
		if (home !== undefined && previous !== null && previous.toLowerCase() !== home.toLowerCase()) {
			run(
				db,
				`UPDATE scratchpad_syncs SET synced_at = NULL, synced_commit = NULL, people = '[]'
				 WHERE repository_full_name = ?`,
				repositoryFullName,
			);
		}
	});
}

export function setSyncWaiting(
	db: MaliniDatabase,
	repositoryFullName: string,
	home: string,
	owner: string,
): void {
	run(
		db,
		`INSERT INTO scratchpad_syncs (repository_full_name, enabled, home, waiting_for) VALUES (?, 1, ?, ?)
		 ON CONFLICT (repository_full_name) DO UPDATE SET enabled = 1, error = NULL, home = excluded.home,
		 waiting_for = excluded.waiting_for`,
		repositoryFullName,
		home,
		owner,
	);
}

export function waitingRepositories(db: MaliniDatabase): string[] {
	return column(
		db,
		`SELECT repository_full_name FROM scratchpad_syncs
		 WHERE enabled = 1 AND waiting_for IS NOT NULL ORDER BY repository_full_name`,
	);
}

export function recordShareRequests(
	db: MaliniDatabase,
	repositoryFullName: string,
	logins: readonly string[],
): string[] {
	return db.transaction(() => {
		const known = new Set(
			requesters(db, repositoryFullName, false).map((login) => login.toLowerCase()),
		);
		const wanted = new Set(logins.map((login) => login.toLowerCase()));
		for (const login of known) {
			if (!wanted.has(login)) {
				run(
					db,
					'DELETE FROM scratchpad_share_requests WHERE repository_full_name = ? AND login = ?',
					repositoryFullName,
					login,
				);
			}
		}
		const added = logins.filter((login) => !known.has(login.toLowerCase()));
		for (const login of added) {
			run(
				db,
				`INSERT OR IGNORE INTO scratchpad_share_requests (repository_full_name, login, found_at)
				 VALUES (?, ?, ?)`,
				repositoryFullName,
				login,
				nowIso8601(),
			);
		}
		return added;
	});
}

export function pendingShareRequests(db: MaliniDatabase): ScratchpadShareRequest[] {
	const requests = new Map<string, string[]>();
	for (const row of all<{ repository_full_name: string; login: string }>(
		db,
		`SELECT repository_full_name, login FROM scratchpad_share_requests
		 WHERE dismissed_at IS NULL ORDER BY repository_full_name, found_at, login`,
	)) {
		requests.set(row.repository_full_name, [
			...(requests.get(row.repository_full_name) ?? []),
			row.login,
		]);
	}
	return [...requests].map(([repositoryFullName, people]) => ({ repositoryFullName, people }));
}

export function pendingShareRequest(
	db: MaliniDatabase,
	repositoryFullName: string,
): ScratchpadShareRequest | null {
	const people = requesters(db, repositoryFullName, true);
	return people.length === 0 ? null : { repositoryFullName, people };
}

export function dismissShareRequests(db: MaliniDatabase, repositoryFullName: string): void {
	run(
		db,
		`UPDATE scratchpad_share_requests SET dismissed_at = ?
		 WHERE repository_full_name = ? AND dismissed_at IS NULL`,
		nowIso8601(),
		repositoryFullName,
	);
}

export function forgetShareRequests(db: MaliniDatabase, repositoryFullName: string): void {
	run(
		db,
		'DELETE FROM scratchpad_share_requests WHERE repository_full_name = ?',
		repositoryFullName,
	);
}

export function recordSyncedCommit(
	db: MaliniDatabase,
	repositoryFullName: string,
	commit: string | null,
): void {
	run(
		db,
		'UPDATE scratchpad_syncs SET synced_commit = ? WHERE repository_full_name = ?',
		commit,
		repositoryFullName,
	);
}

export function recordSynced(
	db: MaliniDatabase,
	repositoryFullName: string,
	people: readonly string[],
): void {
	run(
		db,
		`UPDATE scratchpad_syncs SET synced_at = ?, error = NULL, people = ?
		 WHERE repository_full_name = ?`,
		nowIso8601(),
		JSON.stringify(people),
		repositoryFullName,
	);
}

export function recordSyncError(
	db: MaliniDatabase,
	repositoryFullName: string,
	error: string,
): void {
	run(
		db,
		'UPDATE scratchpad_syncs SET error = ? WHERE repository_full_name = ?',
		error,
		repositoryFullName,
	);
}

function requesters(db: MaliniDatabase, repositoryFullName: string, pending: boolean): string[] {
	return column(
		db,
		`SELECT login FROM scratchpad_share_requests WHERE repository_full_name = ?
		 ${pending ? 'AND dismissed_at IS NULL' : ''} ORDER BY found_at, login`,
		repositoryFullName,
	);
}

function syncRow(db: MaliniDatabase, repositoryFullName: string): SyncRow | null {
	return get<SyncRow>(
		db,
		`SELECT enabled, home, synced_at, synced_commit, error, people, waiting_for
		 FROM scratchpad_syncs WHERE repository_full_name = ?`,
		repositoryFullName,
	);
}
