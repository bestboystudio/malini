import type { MaliniDatabase } from '$main/db/driver';
import { all, run } from '$main/db/rows';

export interface SiteChoice {
	get(site: string): boolean | undefined;
	set(site: string, value: boolean): void;
}

export function siteChoice(db: MaliniDatabase, choice: string): SiteChoice {
	const chosen = new Map(
		all<{ site: string; value: number }>(
			db,
			'SELECT site, value FROM browser_site_choices WHERE choice = ?',
			choice,
		).map(({ site, value }) => [site, value === 1]),
	);
	return {
		get: (site) => chosen.get(site),
		set: (site, value) => {
			run(
				db,
				'INSERT INTO browser_site_choices (site, choice, value) VALUES (?, ?, ?) ON CONFLICT(site, choice) DO UPDATE SET value = excluded.value',
				site,
				choice,
				value ? 1 : 0,
			);
			chosen.set(site, value);
		},
	};
}
