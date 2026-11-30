import { describe, expect, it } from 'vitest';
import type { StagedAgentAttachment } from '$lib/chat/domain/composer-actions';
import {
	elementReferenceKey,
	type AgentElementReference,
} from '$lib/chat/domain/element-reference';
import type { AgentTranscriptReference } from '$lib/chat/domain/transcript-reference';
import { imagePreviewQuery } from '$lib/chat/application/queries/image-preview.query.svelte';
import {
	formatBytes,
	promptChipPreview,
	type PromptChipPreviewSources,
} from './prompt-chip-preview';

const IMAGE: StagedAgentAttachment = {
	id: 'att-0123456789abcdef0123456789abcdef',
	displayName: 'image.png',
	relativePath: '.malini/agent-attachments/att-0123456789abcdef0123456789abcdef/image.png',
	mediaType: 'image/png',
	size: 204_800,
	sha256: 'a'.repeat(64),
};

const DOCUMENT: StagedAgentAttachment = {
	id: 'att-fedcba9876543210fedcba9876543210',
	displayName: 'notes.txt',
	relativePath: '.malini/agent-attachments/att-fedcba9876543210fedcba9876543210/notes.txt',
	mediaType: 'text/plain',
	size: 512,
	sha256: 'b'.repeat(64),
};

const TRANSCRIPT: AgentTranscriptReference = {
	sessionId: 'session-9f2c',
	label: 'Composer chips',
};

const ELEMENT: AgentElementReference = {
	url: 'https://example.com/pricing',
	domPath: 'main > section.plans > button.cta',
	rect: { top: 128.4, left: 64, width: 220.6, height: 40 },
	html: '<button class="cta">Start free</button>',
};

function sources(overrides: Partial<PromptChipPreviewSources> = {}): PromptChipPreviewSources {
	return {
		attachments: [IMAGE, DOCUMENT],
		contextFiles: ['src/routes/+page.svelte', 'README.md'],
		transcriptReferences: [TRANSCRIPT],
		elementReferences: [ELEMENT],
		...overrides,
	};
}

describe('promptChipPreview', () => {
	it('previews an image attachment with the resolved asset url', () => {
		const preview = promptChipPreview(
			{ kind: 'attachment', id: IMAGE.id },
			sources({ assetUrl: (path) => `asset://localhost/${path}` }),
		);

		expect(preview).toEqual({
			kind: 'image',
			title: 'image.png',
			src: `asset://localhost/${IMAGE.relativePath}`,
			meta: '200 KB',
		});
	});

	it('falls back to the file card when the asset url is unreachable', () => {
		const preview = promptChipPreview(
			{ kind: 'attachment', id: IMAGE.id },
			sources({ assetUrl: () => null }),
		);

		expect(preview).toEqual({ kind: 'file', title: 'image.png', meta: '200 KB' });
	});

	it('falls back to the file card when no asset resolver is injected at all', () => {
		const preview = promptChipPreview({ kind: 'attachment', id: IMAGE.id }, sources());

		expect(preview).toEqual({ kind: 'file', title: 'image.png', meta: '200 KB' });
	});

	it('draws the file card until the image preview has actually been read', () => {
		const preview = promptChipPreview(
			{ kind: 'attachment', id: IMAGE.id },
			sources({
				assetUrl: () => {
					const image = imagePreviewQuery.data('composer-unprimed', IMAGE.id);
					return image?.status === 'ready' ? image.src : null;
				},
			}),
		);

		expect(preview).toEqual({ kind: 'file', title: 'image.png', meta: '200 KB' });
	});

	it('previews a non-image attachment as a file', () => {
		const preview = promptChipPreview(
			{ kind: 'attachment', id: DOCUMENT.id },
			sources({ assetUrl: (path) => `asset://localhost/${path}` }),
		);

		expect(preview).toEqual({ kind: 'file', title: 'notes.txt', meta: '512 B' });
	});

	it.each([
		['Transcript of Composer chips.md', 'text/plain', '16.7 KB · Markdown'],
		['package.json', 'application/json', '16.7 KB · JSON'],
		['schema.ts', 'application/octet-stream', '16.7 KB · TypeScript'],
		['server.js', 'application/octet-stream', '16.7 KB · JavaScript'],
		['App.svelte', 'application/octet-stream', '16.7 KB · Svelte'],
		['report.pdf', 'application/pdf', '16.7 KB'],
		['Makefile', 'application/octet-stream', '16.7 KB'],
	])('describes %s by its size and file kind, never its %s transport type', (name, type, meta) => {
		const file: StagedAgentAttachment = {
			...DOCUMENT,
			displayName: name,
			mediaType: type,
			size: 17_100,
		};

		expect(
			promptChipPreview({ kind: 'attachment', id: file.id }, sources({ attachments: [file] })),
		).toEqual({ kind: 'file', title: name, meta });
	});

	it('previews a context file as its basename over its full path', () => {
		const preview = promptChipPreview(
			{ kind: 'context', id: 'src/routes/+page.svelte' },
			sources(),
		);

		expect(preview).toEqual({
			kind: 'file',
			title: '+page.svelte',
			meta: 'src/routes/+page.svelte',
		});
	});

	it('previews a transcript as its label and session id', () => {
		const preview = promptChipPreview({ kind: 'transcript', id: TRANSCRIPT.sessionId }, sources());

		expect(preview).toEqual({
			kind: 'lines',
			title: 'Transcript',
			lines: ['Composer chips', 'session-9f2c'],
		});
	});

	it('previews a picked element as its markup over its path and box', () => {
		const preview = promptChipPreview(
			{ kind: 'element', id: elementReferenceKey(ELEMENT) },
			sources(),
		);

		expect(preview).toEqual({
			kind: 'code',
			title: 'button.cta',
			code: '<button class="cta">Start free</button>',
			meta: 'main > section.plans > button.cta · Box: top=128px, left=64px, width=221px, height=40px',
		});
	});

	it('previews a pick by its screenshot, with its comment', () => {
		const pick = { ...ELEMENT, screenshot: IMAGE.id, comment: 'Too loud' };
		const preview = promptChipPreview(
			{ kind: 'element', id: elementReferenceKey(pick) },
			sources({ elementReferences: [pick], assetUrl: (path) => `asset://localhost/${path}` }),
		);

		expect(preview).toEqual({
			kind: 'image',
			title: 'button.cta',
			src: `asset://localhost/${IMAGE.relativePath}`,
			meta: 'main > section.plans > button.cta · Box: top=128px, left=64px, width=221px, height=40px · Comment: Too loud',
		});
	});

	it('previews an area as its size and box', () => {
		const area: AgentElementReference = { url: ELEMENT.url, rect: ELEMENT.rect };
		const preview = promptChipPreview(
			{ kind: 'element', id: elementReferenceKey(area) },
			sources({ elementReferences: [area] }),
		);

		expect(preview).toEqual({
			kind: 'lines',
			title: 'Area 221 × 40',
			lines: ['Box: top=128px, left=64px, width=221px, height=40px'],
		});
	});

	it('reads an element chip id as url plus locator, not either alone', () => {
		const sameSelectorElsewhere = promptChipPreview(
			{
				kind: 'element',
				id: elementReferenceKey({ ...ELEMENT, url: 'https://example.com/other' }),
			},
			sources(),
		);
		const unparseable = promptChipPreview(
			{ kind: 'element', id: 'main > section.plans > button.cta' },
			sources(),
		);

		expect(sameSelectorElsewhere).toBeNull();
		expect(unparseable).toBeNull();
	});

	it('returns null for every kind of stale reference', () => {
		const empty = sources({
			attachments: [],
			contextFiles: [],
			transcriptReferences: [],
			elementReferences: [],
		});

		expect(promptChipPreview({ kind: 'attachment', id: IMAGE.id }, empty)).toBeNull();
		expect(promptChipPreview({ kind: 'context', id: 'README.md' }, empty)).toBeNull();
		expect(promptChipPreview({ kind: 'transcript', id: TRANSCRIPT.sessionId }, empty)).toBeNull();
		expect(
			promptChipPreview({ kind: 'element', id: elementReferenceKey(ELEMENT) }, empty),
		).toBeNull();
	});

	it('does not preview a path the composer never staged', () => {
		expect(
			promptChipPreview({ kind: 'context', id: 'src/routes/+layout.svelte' }, sources()),
		).toBeNull();
	});
});

describe('formatBytes', () => {
	it('keeps byte counts whole', () => {
		expect(formatBytes(0)).toBe('0 B');
		expect(formatBytes(1)).toBe('1 B');
		expect(formatBytes(1023)).toBe('1023 B');
	});

	it('drops a trailing zero decimal rather than claiming precision', () => {
		expect(formatBytes(1024)).toBe('1 KB');
		expect(formatBytes(1024 * 1024)).toBe('1 MB');
		expect(formatBytes(1024 * 1024 * 1024)).toBe('1 GB');
	});

	it('keeps one decimal where it carries information', () => {
		expect(formatBytes(1536)).toBe('1.5 KB');
		expect(formatBytes(10 * 1024 * 1024 + 512 * 1024)).toBe('10.5 MB');
	});

	it('treats a missing or nonsensical size as zero', () => {
		expect(formatBytes(-1)).toBe('0 B');
		expect(formatBytes(Number.NaN)).toBe('0 B');
		expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
	});
});
