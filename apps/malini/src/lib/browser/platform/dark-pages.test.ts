import { describe, expect, it } from 'vitest';
import { openMigratedDatabase } from '$main/db/open';
import { darkPages } from './dark-pages';

describe('dark pages', () => {
	it('darkens web sites and leaves local addresses alone until the user says otherwise', () => {
		const pages = darkPages(openMigratedDatabase(':memory:'));

		expect(pages.dark('https://example.com')).toBe(true);
		expect(pages.dark('http://localhost:5173')).toBe(false);
		expect(pages.dark('http://app.localhost')).toBe(false);
		expect(pages.dark('http://127.0.0.1:8080')).toBe(false);
		expect(pages.dark('http://[::1]:3000')).toBe(false);
		expect(pages.dark('http://192.168.1.20')).toBe(false);
		expect(pages.dark('http://devbox:8080')).toBe(false);
		expect(pages.dark('https://printer.local')).toBe(false);
		expect(pages.dark('https://shop.test')).toBe(false);
	});

	it('keeps each choice per site across a restart', () => {
		const db = openMigratedDatabase(':memory:');
		const pages = darkPages(db);

		pages.setDark('https://example.com', false);
		pages.setDark('http://localhost:5173', true);

		const restarted = darkPages(db);
		expect(restarted.dark('https://example.com')).toBe(false);
		expect(restarted.dark('http://localhost:5173')).toBe(true);
		expect(restarted.dark('https://example.org')).toBe(true);
	});
});
