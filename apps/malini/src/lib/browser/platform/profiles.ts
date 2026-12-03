import type { Cookie, CookiesSetDetails } from 'electron';
import { DEFAULT_BROWSER_PROFILE } from '$contract/browser';
import type { MaliniDatabase } from '$main/db/driver';
import { get, run } from '$main/db/rows';

export function browserProfileInheritance(
	db: MaliniDatabase,
	copyDefaultInto: (profile: string) => Promise<void>,
): (profile: string) => Promise<void> {
	const pending = new Map<string, Promise<void>>();
	async function inherit(profile: string): Promise<void> {
		try {
			await copyDefaultInto(profile);
			run(
				db,
				'INSERT INTO browser_profiles (name, created_at) VALUES (?, ?) ON CONFLICT(name) DO NOTHING',
				profile,
				new Date().toISOString(),
			);
		} finally {
			pending.delete(profile);
		}
	}
	return async (profile) => {
		if (profile === DEFAULT_BROWSER_PROFILE || known(db, profile)) return;
		const running = pending.get(profile) ?? inherit(profile);
		pending.set(profile, running);
		await running;
	};
}

export async function forgetBrowserProfile(
	db: MaliniDatabase,
	profile: string,
	clear: () => Promise<void>,
): Promise<void> {
	if (profile === DEFAULT_BROWSER_PROFILE) return;
	await clear();
	run(db, 'DELETE FROM browser_profiles WHERE name = ?', profile);
}

export function copiedCookie(cookie: Cookie): CookiesSetDetails {
	const host = (cookie.domain ?? '').replace(/^\./u, '');
	const path = cookie.path ?? '/';
	return {
		url: `${cookie.secure ? 'https' : 'http'}://${host}${path}`,
		name: cookie.name,
		value: cookie.value,
		path,
		secure: cookie.secure ?? false,
		httpOnly: cookie.httpOnly ?? false,
		...(cookie.hostOnly || cookie.domain === undefined ? {} : { domain: cookie.domain }),
		...(cookie.expirationDate === undefined ? {} : { expirationDate: cookie.expirationDate }),
		...(cookie.sameSite === undefined ? {} : { sameSite: cookie.sameSite }),
	};
}

function known(db: MaliniDatabase, profile: string): boolean {
	return get(db, 'SELECT 1 AS found FROM browser_profiles WHERE name = ?', profile) !== null;
}
