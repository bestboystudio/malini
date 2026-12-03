import { describe, expect, it } from 'vitest';
import { parseVideoChapters } from './video-chapters';

describe('parseVideoChapters', () => {
	it('reads each cue as a chapter at its start, in time order', () => {
		const vtt = [
			'\uFEFFWEBVTT - recording chapters',
			'',
			'2',
			'00:01:05.500 --> 00:02:00.000',
			'Pay &amp; <b>leave</b>',
			'',
			'00:00.000 --> 00:12.000',
			'Sign in',
			'',
			'NOTE a comment, never a chapter',
			'',
			'01:00:00,250 --> 01:00:10.000',
			'The',
			'long   tail',
		].join('\r\n');

		expect(parseVideoChapters(vtt)).toEqual([
			{ start: 0, title: 'Sign in' },
			{ start: 65.5, title: 'Pay & leave' },
			{ start: 3600.25, title: 'The long tail' },
		]);
	});

	it('keeps the first title of a start and skips a cue with no title', () => {
		const vtt =
			'WEBVTT\n\n00:01.000 --> 00:02.000\nFirst\n\n00:01.000 --> 00:03.000\nSecond\n\n00:04.000 --> 00:05.000\n';

		expect(parseVideoChapters(vtt)).toEqual([{ start: 1, title: 'First' }]);
	});

	it('reads nothing from a file that is not WebVTT', () => {
		expect(parseVideoChapters('00:00.000 --> 00:01.000\nIntro')).toEqual([]);
		expect(parseVideoChapters('WEBVTTX\n\n00:00.000 --> 00:01.000\nIntro')).toEqual([]);
	});
});
