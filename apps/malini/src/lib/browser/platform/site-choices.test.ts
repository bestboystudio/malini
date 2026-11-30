import { describe, expect, it } from 'vitest';
import { openMigratedDatabase } from '$main/db/open';
import { siteChoice } from './site-choices';

describe('site choices', () => {
	it('keeps each choice per site and per kind across a restart', () => {
		const db = openMigratedDatabase(':memory:');
		siteChoice(db, 'hides-personal-data').set('https://example.com', false);
		siteChoice(db, 'other').set('https://example.com', true);
		siteChoice(db, 'hides-personal-data').set('https://example.com', true);
		siteChoice(db, 'hides-personal-data').set('https://example.com', false);

		const restarted = siteChoice(db, 'hides-personal-data');
		expect(restarted.get('https://example.com')).toBe(false);
		expect(restarted.get('https://example.org')).toBeUndefined();
		expect(siteChoice(db, 'other').get('https://example.com')).toBe(true);
	});
});
