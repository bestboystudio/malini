import { describe, expect, it } from 'vitest';
import { googleSignInUserAgent, siteUserAgent } from './user-agent';

const SITE =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Electron/44.11.3 Safari/537.36';

describe('siteUserAgent', () => {
	it.each([
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Malini/0.1.0 Chrome/152.0.7977.169 Electron/44.11.3 Safari/537.36',
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.7977.169 Electron/44.11.3 Safari/537.36',
		SITE,
	])('names Electron and not Malini from %s', (electronUserAgent) => {
		expect(siteUserAgent(electronUserAgent)).toBe(SITE);
	});
});

describe('googleSignInUserAgent', () => {
	it('names Chrome without a version and without Electron', () => {
		expect(googleSignInUserAgent(SITE)).toBe(
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome Safari/537.36',
		);
	});
});
