import { describe, expect, it } from 'vitest';
import { editDistance, normalizeSettingText, searchSettings } from './settings-search';

const ids = (query: string): readonly string[] => searchSettings(query).map(({ id }) => id);

describe('the settings search', () => {
	it('forgives typos, swapped letters and missing letters', () => {
		expect(ids('varaints')[0]).toBe('variant-count');
		expect(ids('vrnts')[0]).toBe('variant-count');
		expect(ids('telemtry')[0]).toBe('usage-data');
		expect(ids('drak mode')[0]).toBe('theme');
		expect(ids('kompakt output')[0]).toBe('compact-output');
		expect(editDistance('varaint', 'variant')).toBe(1);
		expect(editDistance('kitten', 'sitting')).toBe(3);
	});

	it('finds a setting by what it does, not only by its name', () => {
		expect(ids('darkmode')[0]).toBe('theme');
		expect(ids('sleep')[0]).toBe('lid-hold');
		expect(ids('quiet')[0]).toBe('sounds');
		expect(ids('shorter replies')[0]).toBe('ste-replies');
		expect(ids('api key')).toContain('secrets');
		expect(ids('yolo')[0]).toBe('default-access');
	});

	it('reads a question the way a person asks it', () => {
		expect(ids('how do i stop the mac sleeping')[0]).toBe('lid-hold');
		expect(ids('stop asking me about the browser')[0]).toBe('browser-autopilot');
		expect(ids('how many variants do i get')[0]).toBe('variant-count');
		expect(ids('where is the checkouts folder')[0]).toBe('checkouts-folder');
		expect(ids('turn off')).toEqual([]);
		expect(ids('')).toEqual([]);
	});

	it('ranks the whole match first, then the most words matched, and stops at the limit', () => {
		expect(ids('variants')[0]).toBe('variant-count');
		expect(ids('mac')).toHaveLength(4);
		expect(searchSettings('model', 2)).toHaveLength(2);
		expect(ids('find')).toEqual([]);
		expect(normalizeSettingText('Look & sound: Thème!')).toBe('look sound theme');
	});
});
