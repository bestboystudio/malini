import type { TurnVariant } from './turn-report';

export type VariantPick = Readonly<{
	picked: TurnVariant;
	options: readonly TurnVariant[];
	reason: string;
}>;

const PICK = /^Go with variant ([A-Z\d]{1,3})(?: \([^)\n]*\))?\.(?:\s*\nWhy: ([\s\S]*?))?\s*$/u;

export function variantPickPrompt(variant: TurnVariant, reason: string): string {
	const named = variant.name ? ` (${variant.name})` : '';
	const why = reason.trim().replace(/\s+/gu, ' ');
	return `Go with variant ${variant.id}${named}.${why ? `\nWhy: ${why}` : ''}`;
}

export function noVariantFitsPrompt(reason: string): string {
	const why = reason.trim().replace(/\s+/gu, ' ');
	return `None of these variants fit; make new ones.${why ? `\nWhy: ${why}` : ''}`;
}

export function readVariantPick(
	prompt: string,
	options: readonly TurnVariant[],
): VariantPick | null {
	const match = PICK.exec(prompt.trim());
	const picked = match ? options.find((option) => option.id === match[1]) : undefined;
	if (!match || !picked) return null;
	return { picked, options, reason: match[2]?.trim() ?? '' };
}

export function variantLabel(variant: TurnVariant): string {
	return variant.name ? `${variant.id} · ${variant.name}` : variant.id;
}
