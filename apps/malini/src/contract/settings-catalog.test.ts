import { describe, expect, it } from 'vitest';
import {
	SETTING_PLACES,
	SETTINGS_CATALOG,
	settingById,
	settingLink,
	settingPath,
} from './settings-catalog';

describe('the settings catalog', () => {
	it('names every setting once, in a place it knows', () => {
		const ids = SETTINGS_CATALOG.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const entry of SETTINGS_CATALOG) {
			expect(entry.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
			expect(SETTING_PLACES[entry.place]).toBeDefined();
			expect(entry.terms.length).toBeGreaterThan(0);
			expect(entry.default === undefined).toBe(entry.key === undefined);
		}
	});

	it('spells out where a setting sits and the link that opens it', () => {
		const variants = settingById('variant-count');
		if (!variants) throw new Error('no variants entry');
		expect(settingPath(variants)).toBe('Settings → Agents → Variants');
		expect(settingLink(variants)).toBe('#/settings?setting=variant-count');
		const secrets = settingById('secrets');
		if (!secrets) throw new Error('no secrets entry');
		expect(settingPath(secrets)).toBe('Tools → Secrets');
		expect(settingById('nope')).toBeUndefined();
	});
});
