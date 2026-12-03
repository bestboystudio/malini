import { describe, expect, it } from 'vitest';
import { browserProfileName } from '$contract/browser';
import { openMigratedDatabase } from '$main/db/open';
import { browserProfileInheritance, copiedCookie, forgetBrowserProfile } from './profiles';

describe('browser profiles', () => {
	it('copies the default sign-ins into a new profile once, even when asked twice at once or after a restart', async () => {
		const db = openMigratedDatabase(':memory:');
		const copied: string[] = [];
		const copy = async (profile: string): Promise<void> => {
			copied.push(profile);
		};
		const inherit = browserProfileInheritance(db, copy);

		await Promise.all([inherit('column-1'), inherit('column-1'), inherit('default')]);
		await inherit('column-1');
		await browserProfileInheritance(db, copy)('column-1');
		await inherit('column-2');

		expect(copied).toEqual(['column-1', 'column-2']);
	});

	it('forgets a profile so the next split with its name copies again, and never clears the default', async () => {
		const db = openMigratedDatabase(':memory:');
		const copied: string[] = [];
		const cleared: string[] = [];
		const inherit = browserProfileInheritance(db, async (profile) => {
			copied.push(profile);
		});
		const forget = (profile: string) =>
			forgetBrowserProfile(db, profile, async () => {
				cleared.push(profile);
			});

		await inherit('column-1');
		await forget('column-1');
		await forget('default');
		await inherit('column-1');

		expect(cleared).toEqual(['column-1']);
		expect(copied).toEqual(['column-1', 'column-1']);
	});

	it('tries the copy again after it fails', async () => {
		const db = openMigratedDatabase(':memory:');
		let attempts = 0;
		const inherit = browserProfileInheritance(db, async () => {
			attempts += 1;
			if (attempts === 1) throw new Error('cookie store locked');
		});

		await expect(inherit('column-1')).rejects.toThrow('cookie store locked');
		await inherit('column-1');
		await inherit('column-1');

		expect(attempts).toBe(2);
	});

	it('sets a copied cookie on the address it came from, host-only cookies without a domain', () => {
		expect(
			copiedCookie({
				name: 'token_v2',
				value: 'abc',
				domain: 'www.reddit.com',
				hostOnly: true,
				path: '/r',
				secure: true,
				httpOnly: true,
				session: true,
				sameSite: 'lax',
			}),
		).toEqual({
			url: 'https://www.reddit.com/r',
			name: 'token_v2',
			value: 'abc',
			path: '/r',
			secure: true,
			httpOnly: true,
			sameSite: 'lax',
		});
		expect(
			copiedCookie({
				name: 'loid',
				value: 'x',
				domain: '.reddit.com',
				hostOnly: false,
				secure: false,
				expirationDate: 1_900_000_000,
				sameSite: 'no_restriction',
			}),
		).toEqual({
			url: 'http://reddit.com/',
			name: 'loid',
			value: 'x',
			path: '/',
			secure: false,
			httpOnly: false,
			domain: '.reddit.com',
			expirationDate: 1_900_000_000,
			sameSite: 'no_restriction',
		});
	});

	it('turns a stored profile name into a partition name, or refuses it', () => {
		expect(browserProfileName('  Reddit Cats ')).toBe('reddit-cats');
		expect(browserProfileName('column-2')).toBe('column-2');
		for (const refused of ['', '   ', '!!!', '-', 'a'.repeat(33)]) {
			expect(browserProfileName(refused)).toBeNull();
		}
	});
});
