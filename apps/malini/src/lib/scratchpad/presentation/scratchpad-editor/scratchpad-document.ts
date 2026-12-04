import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { scratchpadSchema } from './scratchpad-extensions';

export type ScratchpadDocument =
	Readonly<{ kind: 'readable'; json: JSONContent | null }> | Readonly<{ kind: 'unreadable' }>;

export function readScratchpadDocument(content: string | null): ScratchpadDocument {
	if (content === null) return { kind: 'readable', json: null };
	try {
		const json: JSONContent = scratchpadSchema.nodeFromJSON(JSON.parse(content)).toJSON();
		return { kind: 'readable', json };
	} catch {
		return { kind: 'unreadable' };
	}
}

export function isBlankScratchpad(doc: ProseMirrorNode): boolean {
	const blank = doc.type.createAndFill();
	return blank !== null && doc.eq(blank);
}
