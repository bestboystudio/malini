import { changelogDays } from '$lib/changelog';
import { GITHUB_URL } from '$lib/urls';
import type { PageServerLoad } from './$types';

const PER_PAGE = 100;
const RELEASES = `${GITHUB_URL.replace('https://github.com/', 'https://api.github.com/repos/')}/releases?per_page=${PER_PAGE}`;

export const load: PageServerLoad = async ({ fetch }) => {
	const token = process.env.GITHUB_TOKEN;
	const headers = {
		Accept: 'application/vnd.github+json',
		...(token ? { Authorization: `Bearer ${token}` } : {}),
	};
	const releases: unknown[] = [];
	for (let page = 1; ; page += 1) {
		const response = await fetch(`${RELEASES}&page=${page}`, { headers });
		if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${response.url}`);
		const batch: unknown = await response.json();
		if (!Array.isArray(batch)) throw new Error(`GitHub sent no release list from ${response.url}`);
		releases.push(...batch);
		if (batch.length < PER_PAGE) return { days: changelogDays(releases) };
	}
};
