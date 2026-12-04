import { describe, expect, it } from 'vitest';
import {
	catalogModelLabel,
	earlierVersions,
	effortsForModel,
	filterPickerRows,
	filterPresets,
	modelLabel,
	newestModels,
	normalizeReasoningEffort,
	pickerRows,
	releaseMonth,
	rowRunner,
	selectionLabel,
	withEarlierVersions,
	type AgentModelInfo,
} from './model-catalog';
import type { ModelPreset } from './model-preferences';
import type { ProviderGroup } from './provider';

const catalog = [
	{ id: 'haiku', label: 'Haiku', description: 'Fastest', efforts: [] },
	{ id: 'sonnet', label: 'Sonnet', description: 'Routine', efforts: ['low', 'high'] },
	{ id: 'opus[1m]', label: 'Opus', description: 'Opus with 1M context', efforts: ['low', 'max'] },
] as const satisfies readonly AgentModelInfo[];

function model(id: string, label = id, family?: string): AgentModelInfo {
	return {
		id,
		label,
		description: `${label} from the provider`,
		efforts: [],
		...(family ? { family } : {}),
	};
}

function group(
	id: string,
	ready: boolean,
	models: AgentModelInfo[],
	kind: ProviderGroup['kind'] = 'anthropic',
): ProviderGroup {
	return {
		id,
		name: id.toUpperCase(),
		kind,
		baseUrl: null,
		ready,
		message: '',
		models,
		account: null,
		plan: null,
	};
}

const groups = [
	group(
		'claude',
		true,
		[model('opus', 'Opus 4.8'), model('opus[1m]'), model('haiku', 'Haiku 5.5')],
		'claude',
	),
	group('deepseek', true, [model('deepseek-flash', 'DeepSeek V4.1 Flash', 'deepseek-flash')]),
	group('opencode', false, [
		model('gpt-6.1-sol', 'GPT-6.1 Sol', 'gpt-sol'),
		model('claude-fable-5-1', 'Fable 5.1', 'claude-fable'),
		model('claude-opus-5-5', 'Opus 5.5', 'claude-opus'),
		model('deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', 'deepseek-flash'),
		model('gpt-6-sol', 'GPT-6 Sol', 'gpt-sol'),
	]),
];

const shape = (rows: ReturnType<typeof pickerRows>) =>
	rows.map((row) => `${row.label}: ${row.runners.map((runner) => runner.group.id).join(' ')}`);

describe('Claude Code model catalog', () => {
	it('names aliases and full model ids the way people say them', () => {
		expect(modelLabel('opus[1m]')).toBe('Opus 1M');
		expect(modelLabel('claude-opus-5-5')).toBe('Opus 5.5');
		expect(modelLabel('claude-haiku-4-5-20251001')).toBe('Haiku 4.5');
		expect(catalogModelLabel(catalog, 'opus[1m]')).toBe('Opus');
		expect(
			catalogModelLabel(
				[{ ...catalog[0], id: 'claude-opus-5', label: 'claude-opus-5' }],
				'claude-opus-5',
			),
		).toBe('Opus 5');
	});

	it('offers only the efforts a model supports and falls back to the nearest one', () => {
		expect(effortsForModel(catalog, 'haiku')).toEqual([]);
		expect(effortsForModel(catalog, 'unknown')).toContain('max');
		expect(normalizeReasoningEffort(['low', 'high'], 'medium')).toBe('high');
		expect(normalizeReasoningEffort(['low', 'max'], 'medium')).toBe('max');
		expect(normalizeReasoningEffort([], 'medium')).toBe('medium');
	});
});

describe('model picker rows', () => {
	const selection = { provider: 'claude', model: 'opus' };

	it('lists each model family once, with every provider that runs it, Claude families first', () => {
		expect(shape(pickerRows(groups, selection))).toEqual([
			'Opus 5.5: claude opencode',
			'Fable 5.1: opencode',
			'Haiku 5.5: claude',
			'DeepSeek V4.1 Flash: deepseek opencode',
			'GPT-6.1 Sol: opencode',
		]);
	});

	it("describes a family in Malini's words and keeps another model's own", () => {
		const lines = pickerRows(groups, selection).map((row) => row.description);
		expect(lines).toEqual([
			'Does the real work. Usually right',
			'For problems that fight back',
			"Fast. Don't ask it to ponder",
			'Quick, and it can see',
			'GPT-6.1 Sol from the provider',
		]);
	});

	it('names a row after the model its selected provider runs', () => {
		const chatgpt = group(
			'chatgpt',
			true,
			[model('gpt-6.1-terra', 'GPT-6.1 Terra', 'gpt-terra')],
			'chatgpt',
		);
		const opencode = group('opencode', false, [
			model('gpt-5.6-terra', 'GPT-5.6 Terra', 'gpt-terra'),
		]);
		const both = [opencode, chatgpt];
		const onChatGpt = { provider: 'chatgpt', model: 'gpt-6.1-terra' };
		const onOpenCode = { provider: 'opencode', model: 'gpt-5.6-terra' };
		expect(shape(pickerRows(both, onOpenCode))).toEqual(['GPT-5.6 Terra: opencode chatgpt']);
		expect(shape(pickerRows(both, onChatGpt))).toEqual(['GPT-6.1 Terra: opencode chatgpt']);
		expect(selectionLabel(both, onChatGpt)).toBe('GPT-6.1 Terra');
	});

	it('keeps a selection the list no longer shows right after its family', () => {
		const older = { provider: 'opencode', model: 'gpt-6-sol' };
		expect(shape(pickerRows(groups, older)).slice(4)).toEqual([
			'GPT-6.1 Sol: opencode',
			'GPT-6 Sol: opencode',
		]);
		expect(shape(pickerRows(groups, { provider: 'gone', model: 'claude-opus-4-1' })).at(-1)).toBe(
			'Opus 4.1: gone',
		);
	});

	it('names a row after the ready provider a pick runs, not a provider that needs a key', () => {
		const opencode = group('opencode', false, [model('gpt-6-luna', 'GPT-6 Luna', 'gpt-luna')]);
		const chatgpt = group(
			'chatgpt',
			true,
			[model('gpt-5.6-luna', 'GPT-5.6 Luna', 'gpt-luna')],
			'chatgpt',
		);
		const [row] = pickerRows([opencode, chatgpt], selection);
		expect(row?.label).toBe('GPT-5.6 Luna');
		expect(row && rowRunner(row, selection, ({ group }) => group.ready).model.id).toBe(
			'gpt-5.6-luna',
		);
	});

	it('names a model its provider dropped the way another provider lists it', () => {
		const chatgpt = group(
			'chatgpt',
			true,
			[model('gpt-6-luna', 'GPT-6 Luna', 'gpt-luna')],
			'chatgpt',
		);
		const dropped = { provider: 'chatgpt', model: 'gpt-6.1-sol' };
		expect(selectionLabel([...groups, chatgpt], dropped)).toBe('GPT-6.1 Sol');
		expect(selectionLabel([chatgpt], dropped)).toBe('Gpt 6.1 Sol');
	});

	it('runs a row on the selected provider, else the first ready one, else the first', () => {
		const rows = pickerRows(groups, selection);
		const ready = (runner: { group: ProviderGroup }) => runner.group.ready;
		const runnerOf = (label: string, current = selection) => {
			const row = rows.find((candidate) => candidate.label === label);
			return row ? rowRunner(row, current, ready).group.id : null;
		};
		expect(runnerOf('Opus 5.5')).toBe('claude');
		expect(runnerOf('Opus 5.5', { provider: 'opencode', model: 'claude-opus-5-5' })).toBe(
			'opencode',
		);
		expect(runnerOf('DeepSeek V4.1 Flash')).toBe('deepseek');
		expect(runnerOf('GPT-6.1 Sol')).toBe('opencode');
	});

	it('names the selection by its row, the same for every provider that runs it', () => {
		expect(selectionLabel(groups, selection)).toBe('Opus 5.5');
		expect(selectionLabel(groups, { provider: 'opencode', model: 'claude-opus-5-5' })).toBe(
			'Opus 5.5',
		);
		expect(selectionLabel(groups, { provider: 'claude', model: 'opus[1m]' })).toBe('Opus 1M');
	});

	it('filters rows by every word across model name, id and provider', () => {
		const rows = pickerRows(groups, selection);
		expect(filterPickerRows(rows, '  ')).toBe(rows);
		expect(shape(filterPickerRows(rows, 'sol'))).toEqual(['GPT-6.1 Sol: opencode']);
		expect(shape(filterPickerRows(rows, 'deepseek opencode'))).toEqual([
			'DeepSeek V4.1 Flash: deepseek opencode',
		]);
		expect(shape(filterPickerRows(rows, 'claude haiku'))).toEqual(['Haiku 5.5: claude']);
		expect(filterPickerRows(rows, 'kimi')).toEqual([]);
	});
});

describe('earlier versions', () => {
	const version = (id: string, label: string, family: string, released: string) => ({
		...model(id, label, family),
		released,
	});
	const claudeCode = [model('opus', 'Opus 5.5'), model('opus[1m]'), model('haiku', 'Haiku 5.5')];
	const models = withEarlierVersions(claudeCode, [
		version('claude-opus-5-5', 'Opus 5.5', 'claude-opus', '2026-09-22'),
		version('claude-fable-5-1', 'Fable 5.1', 'claude-fable', '2026-09-01'),
		version('claude-opus-4-5', 'Opus 4.5', 'claude-opus', '2025-11-24'),
		version('claude-haiku-4-5', 'Haiku 4.5', 'claude-haiku', '2025-10-15'),
	]);
	const claude = [group('claude', true, [...models], 'claude')];
	const ids = (runners: ReturnType<typeof earlierVersions>) =>
		runners.map((runner) => runner.model.id);

	it('adds versions of the families Claude Code offers, minus the ones its aliases run', () => {
		expect(models.map((entry) => entry.id)).toEqual([
			'opus',
			'opus[1m]',
			'haiku',
			'claude-opus-4-5',
			'claude-haiku-4-5',
		]);
	});

	it('shows earlier versions only for a query, beside the rows it matches', () => {
		const rows = pickerRows(claude, { provider: 'claude', model: 'opus' });
		expect(shape(rows)).toEqual(['Opus 5.5: claude', 'Haiku 5.5: claude']);
		expect(earlierVersions(claude, rows, ' ')).toEqual([]);
		expect(ids(earlierVersions(claude, rows, 'opus'))).toEqual(['claude-opus-4-5']);
		expect(ids(earlierVersions(claude, rows, '4.5 claude'))).toEqual([
			'claude-opus-4-5',
			'claude-haiku-4-5',
		]);
		expect(earlierVersions(claude, rows, 'kimi')).toEqual([]);
	});

	it('keeps a picked version as a row after its family, not among earlier versions', () => {
		const rows = pickerRows(claude, { provider: 'claude', model: 'claude-opus-4-5' });
		expect(shape(rows)).toEqual(['Opus 5.5: claude', 'Opus 4.5: claude', 'Haiku 5.5: claude']);
		expect(earlierVersions(claude, rows, 'opus')).toEqual([]);
	});

	it('keeps a preset on an earlier version listed, and drops one no provider has', () => {
		const presets = [
			{ selection: { provider: 'claude', model: 'opus' }, effort: 'max' as const },
			{ selection: { provider: 'claude', model: 'claude-opus-4-5' }, effort: 'high' as const },
			{ selection: { provider: 'claude', model: 'claude-opus-3-5' }, effort: null },
			{ selection: { provider: 'opencode', model: 'claude-opus-5-5' }, effort: null },
		];
		const ids = (shown: readonly ModelPreset[]) => shown.map((preset) => preset.selection.model);
		expect(ids(filterPresets(claude, presets, ''))).toEqual(['opus', 'claude-opus-4-5']);
		expect(ids(filterPresets(claude, presets, '4.5'))).toEqual(['claude-opus-4-5']);
		expect(ids(filterPresets(claude, presets, 'opus claude'))).toEqual(['opus', 'claude-opus-4-5']);
		expect(filterPresets(claude, presets, 'kimi')).toEqual([]);
	});

	it('finds an earlier version of any provider, so everything it sells can be picked', () => {
		const opencode = [
			group('opencode', true, [
				version('qwen4-max', 'Qwen4 Max', 'qwen-max', '2026-11-16'),
				version('qwen3.8-max', 'Qwen3.8 Max', 'qwen-max', '2026-08-03'),
			]),
		];
		const rows = pickerRows(opencode, { provider: 'opencode', model: 'qwen4-max' });
		expect(shape(rows)).toEqual(['Qwen4 Max: opencode']);
		expect(ids(earlierVersions(opencode, rows, 'qwen'))).toEqual(['qwen3.8-max']);
	});

	it('names the month a version came out', () => {
		expect(releaseMonth('2025-11-24')).toBe('Nov 2025');
		expect(releaseMonth('soon')).toBe('');
	});
});

describe('models two sellers sell', () => {
	const dated = (id: string, label: string, released?: string) => ({
		id,
		label,
		description: label,
		efforts: [],
		...(released ? { released } : {}),
	});

	it('lists each model once, newest first, from the first seller that sells it', () => {
		const go = [dated('hy4', 'Hy4', '2026-10-31'), dated('argon', 'Argon on Go', '2026-10-13')];
		const zen = [
			dated('neon', 'Neon', '2026-11-18'),
			dated('argon', 'Argon on Zen', '2026-10-13'),
			dated('pickle', 'Pickle'),
		];
		expect(newestModels([go, zen]).map((model) => model.label)).toEqual([
			'Neon',
			'Hy4',
			'Argon on Go',
			'Pickle',
		]);
	});
});
