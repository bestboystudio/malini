import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changelogDays } from '../src/lib/changelog.ts';

const shipped = (tag: string, at: string, body: string) => ({
	tag_name: tag,
	published_at: at,
	body,
	draft: false,
	prerelease: false,
});

test('the changelog groups shipped releases by UTC day, newest first, with what users see in each', () => {
	const notes = (...lines: string[]) =>
		[
			"## What's Changed",
			...lines.map((line) => `* ${line} by @szymeo in https://github.com/bestboyhq/malini/pull/1`),
			'',
			'**Full Changelog**: https://github.com/bestboyhq/malini/compare/v0.1.0...v0.2.0',
		].join('\r\n');
	const days = changelogDays([
		shipped('v0.2.0', '2026-12-02T23:59:00Z', notes('feat(chat): show a map', 'docs: tidy')),
		{ ...shipped('v0.4.0', '2026-12-03T09:00:00Z', notes('feat: hidden')), draft: true },
		shipped(
			'v0.3.0',
			'2026-12-03T00:01:00Z',
			notes('fix!: stop a leak', 'perf(app): boot sooner', 'chore: bump'),
		),
		shipped('v0.1.0', '2026-12-02T08:00:00Z', 'First release.'),
		{ tag_name: 'v0.0.1' },
	]);
	assert.deepEqual(days, [
		{
			date: '2026-12-03',
			releases: [
				{
					version: '0.3.0',
					changes: [
						{ kind: 'Fix', summary: 'Stop a leak' },
						{ kind: 'Faster', summary: 'Boot sooner' },
					],
				},
			],
		},
		{
			date: '2026-12-02',
			releases: [
				{ version: '0.2.0', changes: [{ kind: 'New', summary: 'Show a map' }] },
				{ version: '0.1.0', changes: [{ summary: 'First release' }] },
			],
		},
	]);
});
