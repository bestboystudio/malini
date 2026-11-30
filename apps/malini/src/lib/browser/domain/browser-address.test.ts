import { describe, expect, it } from 'vitest';
import { browserAddressLabel, fullBrowserAddress } from './browser-address';

describe('browser address label', () => {
	it('drops the scheme and a bare trailing slash so a narrow field shows the host first', () => {
		expect(browserAddressLabel('http://localhost:5201/')).toBe('localhost:5201');
		expect(browserAddressLabel('https://example.com/admin/media?tab=2#top')).toBe(
			'example.com/admin/media?tab=2#top',
		);
	});

	it('shows a worktree file as the path that opens it again', () => {
		expect(browserAddressLabel('malini-worktree://ws-1/docs/a%20b.html#top')).toBe(
			'./docs/a b.html#top',
		);
	});

	it('leaves anything that is not a web address as typed', () => {
		expect(browserAddressLabel('about:blank')).toBe('about:blank');
		expect(browserAddressLabel('')).toBe('');
	});
});

describe('full browser address', () => {
	it("gives the page's own scheme back to an address on the same host", () => {
		expect(fullBrowserAddress('localhost:5201/docs', 'http://localhost:5201/')).toBe(
			'http://localhost:5201/docs',
		);
		expect(fullBrowserAddress('example.com', 'http://example.com/admin')).toBe(
			'http://example.com',
		);
		expect(fullBrowserAddress('example.com?q=1', 'https://example.com/')).toBe(
			'https://example.com?q=1',
		);
	});

	it('leaves another host, a typed scheme and a worktree path as typed', () => {
		expect(fullBrowserAddress('example.com.evil.org', 'https://example.com/')).toBe(
			'example.com.evil.org',
		);
		expect(fullBrowserAddress('github.com', 'http://example.com/')).toBe('github.com');
		expect(fullBrowserAddress('https://example.com/x', 'http://example.com/')).toBe(
			'https://example.com/x',
		);
		expect(fullBrowserAddress('./docs/a.html', 'malini-worktree://ws-1/docs/a.html')).toBe(
			'./docs/a.html',
		);
		expect(fullBrowserAddress('example.com', '')).toBe('example.com');
	});
});
