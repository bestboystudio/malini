import { isMaliniAction } from '$lib/chat/domain/approval-request';
import { canonicalChangedPath } from '$shared/markdown/workstream-path';
import type { RunTimelineItem, SubagentTimelineItem } from './run-timeline';
import {
	blockedLabel,
	isBackgroundAgent,
	isCompaction,
	toolActionKind,
	toolActivityLabel,
	toolDescriptionLabel,
	toolDisplayName,
	shellExitCode,
	toolFailureReason,
	type ToolActionKind,
} from './tool-display-name';

export type ActivityFailure = {
	key: string;
	label: string;
	message: string;
};

export type ActivityGroup = {
	kind: 'activity-group';
	key: string;
	items: readonly RunTimelineItem[];
	verb: string;
	detail: string;
	status: 'running' | 'completed' | 'failed';
	actionKinds: readonly ToolActionKind[];
	failures: readonly ActivityFailure[];
	exitCodes: readonly number[];
};

export type StartedWorkstreams = {
	kind: 'workstreams';
	key: string;
	workstreamIds: readonly string[];
};

export type SavedWidgetCard = {
	kind: 'widget';
	key: string;
	input: Readonly<Record<string, unknown>>;
	output: string | null;
	status: 'running' | 'completed' | 'failed';
};

export type SubagentGroup = {
	kind: 'subagent-group';
	key: string;
	agents: readonly SubagentTimelineItem[];
};

export type WorkFold = {
	kind: 'work-fold';
	key: string;
	rows: readonly RunTimelineItem[];
	verb: string;
	detail: string;
	actionKinds: readonly ToolActionKind[];
};

export type GroupedRunTimelineItem =
	RunTimelineItem | ActivityGroup | StartedWorkstreams | SavedWidgetCard | SubagentGroup | WorkFold;

type FoldedTimelineItem = RunTimelineItem | StartedWorkstreams | SavedWidgetCard;

const START_WORKSTREAM_TOOL = 'mcp__malini__workstreams_create';

const SAVE_WIDGET_TOOL = 'mcp__malini__widgets_save';

export const ACTIVITY_GROUP_MIN_ITEMS = 2;

export const SUBAGENT_GROUP_MIN_AGENTS = 2;

export const ACTIVITY_GROUP_DETAIL_MAX_CHARS = 64;

type MachineActivityItem = Extract<RunTimelineItem, { kind: 'tool' | 'command' | 'file' }>;

type BurstItem = MachineActivityItem | Extract<RunTimelineItem, { kind: 'thought' }>;

type ItemStatus = 'running' | 'completed' | 'failed';

type ActivityVerbStem = 'explore' | 'edit' | 'run' | 'work' | 'try';

const VERB_FORMS: Readonly<Record<ActivityVerbStem, { past: string; present: string }>> = {
	explore: { past: 'Explored', present: 'Exploring' },
	edit: { past: 'Edited', present: 'Editing' },
	run: { past: 'Ran', present: 'Running' },
	work: { past: 'Worked', present: 'Working' },
	try: { past: 'Tried', present: 'Trying' },
};

const TOOL_PATH_KEYS = [
	'file_path',
	'path',
	'filePath',
	'file',
	'filename',
	'notebook_path',
	'notebookPath',
] as const;

export function groupRunTimeline(
	items: readonly RunTimelineItem[],
	lastBurstOpen = false,
): GroupedRunTimelineItem[] {
	const grouped: GroupedRunTimelineItem[] = [];
	let burst: BurstItem[] = [];

	function flush(): void {
		if (burst.length >= ACTIVITY_GROUP_MIN_ITEMS && burst.some(isMachineActivity)) {
			grouped.push(buildActivityGroup(burst));
		} else grouped.push(...burst);
		burst = [];
	}

	for (const item of withoutAskedActions(foldSavedWidgets(foldStartedWorkstreams(items)))) {
		if (!isCard(item) && isBurstItem(item)) {
			burst.push(item);
			continue;
		}
		flush();
		grouped.push(item);
	}
	if (lastBurstOpen) grouped.push(...burst);
	else flush();

	return groupSubagents(grouped);
}

export function groupSubagents(rows: readonly GroupedRunTimelineItem[]): GroupedRunTimelineItem[] {
	const grouped: GroupedRunTimelineItem[] = [];
	let agents: SubagentTimelineItem[] = [];

	function flush(): void {
		const [first] = agents;
		if (first && agents.length >= SUBAGENT_GROUP_MIN_AGENTS) {
			grouped.push({ kind: 'subagent-group', key: `subagents-${first.key}`, agents });
		} else grouped.push(...agents);
		agents = [];
	}

	for (const row of rows) {
		if (row.kind === 'subagent') agents.push(row);
		else if (row.kind === 'subagent-group') agents.push(...row.agents);
		else {
			flush();
			grouped.push(row);
		}
	}
	flush();

	return grouped;
}

export function foldRunWork(
	rows: readonly GroupedRunTimelineItem[],
): readonly GroupedRunTimelineItem[] {
	const answer = rows.filter((row) => row.kind === 'assistant').at(-1);
	const work = rows.filter(
		(row) =>
			row !== answer &&
			row.kind !== 'user' &&
			!isCard(row) &&
			row.kind !== 'work-fold' &&
			!namesMaliniAction(row),
	);
	const [first] = work;
	if (!first || work.length < ACTIVITY_GROUP_MIN_ITEMS) return rows;
	const steps = work.flatMap(timelineItems);
	const ran = steps.filter(isMachineActivity).filter((item) => !neverRan(item));
	const actions = ran.map(itemActionKind);
	const actionKinds = distinct(actions);
	const fold: WorkFold = {
		kind: 'work-fold',
		key: `work-${first.key}`,
		rows: steps,
		verb: VERB_FORMS[ran.length > 0 ? verbStem(actionKinds) : 'work'].past,
		detail: ran.length > 0 ? groupDetail(ran, actions) : pluralize(steps.length, 'step'),
		actionKinds,
	};
	const folded = new Set<GroupedRunTimelineItem>(work);
	return rows.flatMap((row) => (row === first ? [fold] : folded.has(row) ? [] : [row]));
}

export function withPendingRows(
	rows: readonly GroupedRunTimelineItem[],
	pending: readonly RunTimelineItem[],
): readonly GroupedRunTimelineItem[] {
	const drawn = new Set(rows.flatMap(timelineItems).map((item) => item.key));
	const fresh = pending.filter((row) => !drawn.has(row.key));
	return fresh.length > 0 ? groupSubagents([...rows, ...fresh]) : rows;
}

function timelineItems(row: GroupedRunTimelineItem): readonly RunTimelineItem[] {
	if (row.kind === 'activity-group') return row.items;
	if (row.kind === 'subagent-group') return row.agents;
	if (row.kind === 'work-fold') return row.rows;
	return isCard(row) ? [] : [row];
}

function isCard(row: GroupedRunTimelineItem): row is StartedWorkstreams | SavedWidgetCard {
	return row.kind === 'workstreams' || row.kind === 'widget';
}

export function foldStartedWorkstreams(
	items: readonly RunTimelineItem[],
): readonly (RunTimelineItem | StartedWorkstreams)[] {
	const workstreamIds = items.flatMap((item) => startedWorkstreamId(item) ?? []);
	if (workstreamIds.length === 0) return items;
	let shown = false;
	return items.flatMap((item): (RunTimelineItem | StartedWorkstreams)[] => {
		if (startedWorkstreamId(item) === null) return [item];
		if (shown) return [];
		shown = true;
		return [{ kind: 'workstreams', key: `workstreams-${item.key}`, workstreamIds }];
	});
}

function foldSavedWidgets(
	items: readonly (RunTimelineItem | StartedWorkstreams)[],
): readonly FoldedTimelineItem[] {
	return items.map((item): FoldedTimelineItem =>
		item.kind === 'tool' && item.tool.name === SAVE_WIDGET_TOOL
			? {
					kind: 'widget',
					key: `widget-${item.key}`,
					input: isRecord(item.tool.input) ? item.tool.input : {},
					output: typeof item.tool.output === 'string' ? item.tool.output : null,
					status: item.tool.status,
				}
			: item,
	);
}

function withoutAskedActions<Row extends FoldedTimelineItem>(rows: readonly Row[]): readonly Row[] {
	const asked = new Set(
		rows.flatMap((row) =>
			row.kind === 'approval' && isMaliniAction(row.toolName)
				? [callKey(row.toolName, row.input)]
				: [],
		),
	);
	if (asked.size === 0) return rows;
	return rows.filter(
		(row) =>
			row.kind !== 'tool' ||
			row.tool.status === 'failed' ||
			!asked.has(callKey(row.tool.name, row.tool.input)),
	);
}

function callKey(toolName: string | undefined, input: unknown): string {
	return JSON.stringify([toolName, input]);
}

function startedWorkstreamId(item: RunTimelineItem): string | null {
	if (item.kind !== 'tool' || item.tool.name !== START_WORKSTREAM_TOOL) return null;
	if (item.tool.status !== 'completed' || typeof item.tool.output !== 'string') return null;
	try {
		const started: unknown = JSON.parse(item.tool.output);
		const id: unknown = isRecord(started) ? started['id'] : null;
		return typeof id === 'string' ? id : null;
	} catch {
		return null;
	}
}

function namesMaliniAction(row: GroupedRunTimelineItem): boolean {
	if (row.kind === 'tool') return isMaliniAction(row.tool.name);
	return row.kind === 'approval' && isMaliniAction(row.toolName);
}

function isMachineActivity(item: RunTimelineItem): item is MachineActivityItem {
	return (
		(item.kind === 'tool' &&
			!isMaliniAction(item.tool.name) &&
			!isBackgroundAgent(item.tool.name, item.tool.input) &&
			!isCompaction(item.tool.name)) ||
		item.kind === 'command' ||
		item.kind === 'file'
	);
}

function isBurstItem(item: RunTimelineItem): item is BurstItem {
	return item.kind === 'thought' || isMachineActivity(item);
}

function buildActivityGroup(items: readonly BurstItem[]): ActivityGroup {
	const calls = items.filter(isMachineActivity);
	const ran = calls.filter((item) => !neverRan(item));
	const actions = ran.map(itemActionKind);
	const statuses = calls.map(itemStatus);
	const actionKinds = distinct(actions);
	const forms = VERB_FORMS[ran.length > 0 ? verbStem(actionKinds) : 'try'];

	return {
		kind: 'activity-group',
		key: `activity-${items[0]?.key ?? 'empty'}`,
		items: [...items],
		verb: statuses.includes('running') ? forms.present : forms.past,
		detail: ran.length > 0 ? groupDetail(ran, actions) : pluralize(calls.length, 'call'),
		status: groupStatus(statuses),
		actionKinds,
		failures: calls
			.map(itemFailure)
			.filter((failure): failure is ActivityFailure => failure !== null),
		exitCodes: calls.map(itemExitCode).filter((code): code is number => code !== null),
	};
}

function itemActionKind(item: MachineActivityItem): ToolActionKind {
	switch (item.kind) {
		case 'tool':
			return toolActionKind(item.tool.name, item.tool.input);
		case 'command':
			return 'command';
		case 'file':
			return 'edit';
	}
}

function neverRan(item: MachineActivityItem): boolean {
	return item.kind === 'tool' && blockedLabel(item.tool) !== null;
}

function itemStatus(item: MachineActivityItem): ItemStatus {
	if (item.kind !== 'tool') return 'completed';
	if (neverRan(item) || shellExitCode(item.tool.error) !== null) return 'completed';
	return item.tool.status;
}

function itemFailure(item: MachineActivityItem): ActivityFailure | null {
	if (item.kind === 'tool' && itemStatus(item) === 'failed') {
		return {
			key: item.key,
			label:
				toolDescriptionLabel(item.tool.name, item.tool.input) ??
				toolActivityLabel(item.tool.name, item.tool.input),
			message:
				toolFailureReason(item.tool.error) ??
				`${toolDisplayName(item.tool.name, item.tool.input)} failed`,
		};
	}
	return null;
}

function itemExitCode(item: MachineActivityItem): number | null {
	if (item.kind === 'tool') return shellExitCode(item.tool.error);
	if (item.kind === 'command' && item.exitCode) return item.exitCode;
	return null;
}

function groupStatus(statuses: readonly ItemStatus[]): ItemStatus {
	if (statuses.includes('failed')) return 'failed';
	if (statuses.includes('running')) return 'running';
	return 'completed';
}

function distinct(actions: readonly ToolActionKind[]): ToolActionKind[] {
	return [...new Set(actions)];
}

export function leadActionKind(actionKinds: readonly ToolActionKind[]): ToolActionKind | null {
	const stem = verbStem(actionKinds);
	if (stem === 'edit') return 'edit';
	return stem === 'work' ? null : (actionKinds[0] ?? null);
}

function verbStem(actionKinds: readonly ToolActionKind[]): ActivityVerbStem {
	if (actionKinds.includes('edit')) return 'edit';
	if (actionKinds.every((kind) => kind === 'read' || kind === 'search')) return 'explore';
	if (actionKinds.every((kind) => kind === 'command')) return 'run';
	return 'work';
}

function groupDetail(
	items: readonly MachineActivityItem[],
	actions: readonly ToolActionKind[],
): string {
	const edited = distinctFiles(items, actions, 'edit');
	const readOnly = distinctFiles(items, actions, 'read').filter((path) => !edited.includes(path));
	const files = edited.length > 0 ? edited : readOnly;
	let searches = 0;
	let commands = 0;
	for (const [index, item] of items.entries()) {
		if (item.kind === 'command') commands += 1;
		if (item.kind !== 'tool') continue;
		if (actions[index] === 'search') searches += 1;
		if (actions[index] === 'command') commands += 1;
	}

	const clauses: string[] = [];
	const onlyFile = files[0];
	if (files.length === 1 && onlyFile !== undefined) clauses.push(basename(onlyFile));
	else if (files.length > 1) clauses.push(pluralize(files.length, 'file'));
	if (files === edited && readOnly.length > 0) clauses.push(`read ${readOnly.length}`);
	if (searches > 0) clauses.push(pluralize(searches, 'search', 'searches'));
	if (commands > 0) clauses.push(pluralize(commands, 'command'));

	if (clauses.length === 0) clauses.push(pluralize(items.length, 'step'));

	return capDetail(clauses);
}

function distinctFiles(
	items: readonly MachineActivityItem[],
	actions: readonly ToolActionKind[],
	action: 'read' | 'edit',
): string[] {
	const paths = new Set<string>();
	for (const [index, item] of items.entries()) {
		if (actions[index] !== action) continue;
		const raw = filePathOf(item);
		if (raw === null) continue;
		const canonical = canonicalChangedPath(raw);
		if (canonical) paths.add(canonical);
	}
	return [...paths];
}

function filePathOf(item: MachineActivityItem): string | null {
	if (item.kind === 'file') return item.path;
	return item.kind === 'tool' ? stringField(item.tool.input, TOOL_PATH_KEYS) : null;
}

function capDetail(clauses: readonly string[]): string {
	const kept = [...clauses];
	while (kept.length > 1 && kept.join(' · ').length > ACTIVITY_GROUP_DETAIL_MAX_CHARS) kept.pop();
	const detail = kept.join(' · ');
	if (detail.length <= ACTIVITY_GROUP_DETAIL_MAX_CHARS) return detail;
	return `${detail.slice(0, ACTIVITY_GROUP_DETAIL_MAX_CHARS - 1)}…`;
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

function basename(path: string): string {
	const index = path.lastIndexOf('/');
	return index === -1 ? path : path.slice(index + 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(input: unknown, keys: readonly string[]): string | null {
	if (!isRecord(input)) return null;
	for (const key of keys) {
		const value = input[key];
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return null;
}
