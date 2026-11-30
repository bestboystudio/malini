import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type {
	HookCallback,
	PermissionMode,
	PermissionUpdate,
} from '@anthropic-ai/claude-agent-sdk';
import type { AgentBoundary, AgentRunProfile } from '../agent-profile.js';
import type {
	AgentQuestion,
	ApprovalScope,
	PermissionCapability,
	PermissionResourceDescriptor,
	ProviderPermissionDescriptor,
} from '../interaction-types.js';
import {
	claudeChatRecords,
	isHarmlessDenial,
	type SandboxDenial,
	type SandboxGrant,
} from '../sandbox.js';
import { isRecord } from '../type-guards.js';
import { BROWSER_TOOL_HINT } from './browser-mcp.js';
import { MALINI_MCP_SERVER } from './browser-tools.js';
import { MACHINE } from './machine.js';

const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const NETWORK_TOOLS = new Set(['WebFetch', 'WebSearch', 'SandboxNetworkAccess']);

export const MALINI_OWNED_GIT_COMMANDS = [
	'git commit',
	'git push',
	'git checkout',
	'git switch',
	'git reset',
	'git clean',
	'git rebase',
	'git merge',
	'gh pr create',
	'gh pr merge',
] as const;

const STASH_WRITES = ['push', 'save', 'pop', 'apply', 'drop', 'clear', 'store', 'branch'];

const OWNED_GIT_SUBCOMMANDS = new Set(
	MALINI_OWNED_GIT_COMMANDS.filter((command) => command.startsWith('git ')).map((command) =>
		command.slice('git '.length),
	),
);
const GIT_OPTIONS_TAKING_A_VALUE = new Set([
	'-C',
	'-c',
	'--git-dir',
	'--work-tree',
	'--namespace',
	'--config-env',
	'--exec-path',
]);
const COMMAND_PREFIXES = new Set(['env', 'command', 'exec', 'sudo', 'nohup', 'time']);
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/u;
const SHELL_TOKEN =
	/<<(?!<)(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|(\\?)([^\s"'\\;|&<>`(){}]+))(?=[\s;|&<>`(){}]|$)|"[^"]*"|'[^']*'|&&|\|\||[;|&\n`(){}]|[^\s"';|&`(){}]+/gu;
const EXPANSION = /\$\(|`/u;
const SHELL_OPERATOR = /^(?:&&|\|\||[;|&\n`(){}])$/u;
const BRANCH_COMMANDS = new Set(['git checkout', 'git switch', 'git worktree']);
const PACKAGE_RUNNERS = new Set(['npx', 'bunx', 'pnpx', 'uvx']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const RUN_VERBS = new Set(['exec', 'dlx', 'x']);
const VERB_PROGRAMS = new Set(['git', 'gh', ...PACKAGE_MANAGERS]);
const VERB = /^[a-z][a-z0-9:-]*$/u;
const RUNS_ANY_CODE = new Set([...RUN_VERBS, 'run']);
const CHROME_PROGRAM =
	/^(?:google[- ]chrome(?:[- ](?:stable|beta|dev|unstable|canary))?|chrom(?:e|ium)(?:-browser)?|chrome-headless-shell)$/iu;
const PLAYWRIGHT_BROWSER_COMMANDS = new Set([
	'open',
	'codegen',
	'screenshot',
	'pdf',
	'cr',
	'ff',
	'wk',
]);
const PAGE_ARGUMENT = /^(?:https?|file):|\.html?$/iu;
const PAGE_OPENERS: ReadonlySet<string> = new Set(['open', 'xdg-open', 'start']);

const START_A_WORKSTREAM =
	'start a workstream with `workstreams_create` from the `malini` MCP server, after `repositories_clone` when Malini lacks the repository, with `base` set to a tag, branch or commit to start there, and hand its chat the task in `prompt`';
const NO_WORKAROUND =
	'Do not work around this with another clone, git worktree, gh api or a script.';
const CLONE_HINT = `To change this repository's code, ${START_A_WORKSTREAM} instead: Malini commits, pushes and opens pull requests only from its workstreams. A clone made with git is only for reading code.`;

export const steerToMalini: HookCallback = async (input) => {
	if (input.hook_event_name !== 'PreToolUse' || !isRecord(input.tool_input)) return {};
	const command = input.tool_input['command'];
	if (typeof command !== 'string') return {};
	const owned = maliniOwnedCommand(command);
	const browser = owned === null ? otherBrowser(command) : null;
	if (owned !== null || browser !== null) {
		return {
			hookSpecificOutput: {
				hookEventName: 'PreToolUse',
				permissionDecision: 'deny',
				permissionDecisionReason: owned !== null ? refusal(owned) : browserRefusal(browser ?? ''),
			},
		};
	}
	return clonesRepository(command)
		? { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: CLONE_HINT } }
		: {};
};

function refusal(owned: string): string {
	return BRANCH_COMMANDS.has(owned)
		? `Malini runs \`${owned}\` itself: it owns this workstream's branch and every worktree. To restore files, use git restore. To change code in another repository, such as a fork, or apart from this branch, ${START_A_WORKSTREAM}. ${NO_WORKAROUND}`
		: `Malini runs \`${owned}\` itself: leave your changes in the working tree, and Malini commits, pushes, opens and merges pull requests. When the user asks you to open a pull request or to merge, run the Open draft or Merge automation with \`automations_run\` from the \`malini\` MCP server. ${NO_WORKAROUND}`;
}

function browserRefusal(launch: string): string {
	const why = PAGE_OPENERS.has(launch)
		? `\`${launch}\` hands the page to another app on the ${MACHINE}.`
		: `\`${launch}\` drives a browser of its own.`;
	return `${why} Malini's browser replaces it in Malini chats, even where other instructions name it: the page opens in a tab the user sees, with no sandbox exception and no approval. ${BROWSER_TOOL_HINT}`;
}

export function otherBrowser(command: string): string | null {
	for (const [program, args] of programCalls(command)) {
		const [name, rest] = withoutPackageRunner(program, args);
		if (name === 'agent-browser' || CHROME_PROGRAM.test(name)) return name;
		if (name === 'playwright' && PLAYWRIGHT_BROWSER_COMMANDS.has(rest[0] ?? '')) {
			return `playwright ${rest[0]}`;
		}
		if (PAGE_OPENERS.has(name) && rest.some((arg) => PAGE_ARGUMENT.test(arg))) return name;
	}
	return null;
}

function withoutPackageRunner(program: string, args: string[]): readonly [string, string[]] {
	const runs =
		PACKAGE_RUNNERS.has(program) || (PACKAGE_MANAGERS.has(program) && RUN_VERBS.has(args[0] ?? ''));
	if (!runs) return [program, args];
	const words = PACKAGE_RUNNERS.has(program) ? args : args.slice(1);
	const at = words.findIndex((word) => !word.startsWith('-'));
	return at === -1 ? [program, args] : [basename(words[at] ?? ''), words.slice(at + 1)];
}

export function maliniOwnedCommand(command: string): string | null {
	for (const [program, args] of programCalls(command)) {
		if (program === 'git') {
			const owned = ownedGitSubcommand(args);
			if (owned !== null) return owned;
		}
		if (program === 'gh' && args[0] === 'pr' && (args[1] === 'create' || args[1] === 'merge')) {
			return `gh pr ${args[1]}`;
		}
	}
	return null;
}

function clonesRepository(command: string): boolean {
	return programCalls(command).some(
		([program, args]) =>
			(program === 'git' && args[gitSubcommandAt(args)] === 'clone') ||
			(program === 'gh' &&
				args[0] === 'repo' &&
				(args[1] === 'clone' || (args[1] === 'fork' && args.includes('--clone')))),
	);
}

type Heredoc = {
	readonly delimiter: string;
	readonly stripsTabs: boolean;
	readonly expands: boolean;
};

function programCalls(command: string): (readonly [program: string, args: string[]])[] {
	return commandSegments(command).map((words) => {
		let at = 0;
		while (at < words.length && isCommandPrefix(words[at] ?? '', at)) at += 1;
		return [basename(words[at] ?? ''), words.slice(at + 1)] as const;
	});
}

// ponytail: tokenizes quotes, operators and heredocs, not a shell grammar; eval, aliases, scripts and $(…) inside double quotes still pass, and a heredoc body with $(…) or a backtick is read as commands. Parse a real shell grammar if agents reach for those.
function commandSegments(command: string): string[][] {
	const segments: string[][] = [[]];
	const heredocs: Heredoc[] = [];
	const tokens = new RegExp(SHELL_TOKEN);
	for (let match = tokens.exec(command); match !== null; match = tokens.exec(command)) {
		const [token, dash, single, double, escape, bare] = match;
		const delimiter = single ?? double ?? bare;
		if (delimiter !== undefined) {
			heredocs.push({ delimiter, stripsTabs: dash === '-', expands: escape === '' });
		} else if (SHELL_OPERATOR.test(token)) {
			segments.push([]);
			if (token === '\n' && heredocs.length > 0) {
				tokens.lastIndex = heredocBodiesEnd(command, tokens.lastIndex, heredocs.splice(0));
			}
		} else segments.at(-1)?.push(token.replace(/^(["'])(.*)\1$/su, '$2'));
	}
	return segments;
}

function heredocBodiesEnd(command: string, start: number, heredocs: readonly Heredoc[]): number {
	const lines = command.slice(start).split('\n');
	let at = 0;
	for (const { delimiter, stripsTabs, expands } of heredocs) {
		const end = lines.findIndex(
			(line, index) => index >= at && (stripsTabs ? line.replace(/^\t+/u, '') : line) === delimiter,
		);
		const body = lines.slice(at, end);
		if (end === -1 || (expands && body.some((line) => EXPANSION.test(line)))) return start;
		at = end + 1;
	}
	return start + lines.slice(0, at).join('\n').length;
}

function isCommandPrefix(word: string, at: number): boolean {
	return (
		ENV_ASSIGNMENT.test(word) || COMMAND_PREFIXES.has(word) || (at > 0 && word.startsWith('-'))
	);
}

function gitSubcommandAt(args: readonly string[]): number {
	let at = 0;
	while (args[at]?.startsWith('-')) at += GIT_OPTIONS_TAKING_A_VALUE.has(args[at] ?? '') ? 2 : 1;
	return at;
}

function ownedGitSubcommand(args: readonly string[]): string | null {
	const at = gitSubcommandAt(args);
	const subcommand = args[at];
	if (subcommand === undefined) return null;
	if (OWNED_GIT_SUBCOMMANDS.has(subcommand)) return `git ${subcommand}`;
	const action = args[at + 1];
	if (subcommand === 'worktree') return action === 'list' ? null : 'git worktree';
	const writesStash =
		action === undefined || action.startsWith('-') || STASH_WRITES.includes(action);
	return subcommand === 'stash' && writesStash ? 'git stash' : null;
}

export function disallowedTools(): string[] {
	return [
		...MALINI_OWNED_GIT_COMMANDS.map((command) => `Bash(${command}:*)`),
		'Bash(git stash)',
		'Bash(git stash -*)',
		...STASH_WRITES.map((write) => `Bash(git stash ${write}:*)`),
	];
}

export function permissionModeFor(profile: AgentRunProfile | undefined): PermissionMode {
	if (profile?.mode === 'plan') return 'plan';
	switch (profile?.access ?? 'auto') {
		case 'full':
			return 'bypassPermissions';
		case 'auto':
			return 'auto';
		case 'sandboxed':
			return 'acceptEdits';
	}
}

const LEAVES_THE_SANDBOX = `This command asks to run outside Malini's sandbox, where it can read and change anything on your ${MACHINE} and reach any site.`;
const RUNS_IN_THE_SANDBOX = "Sandboxed access runs every command in Malini's sandbox.";
const FULL_RUNS_OUTSIDE = 'Full access runs commands outside the sandbox without asking.';
const CHAT_RUNS_OUTSIDE = 'The user allowed commands outside the sandbox for this chat.';
const MAX_REPORTED_BLOCKS = 10;
const CHROMIUM = /chrom(?:e|ium)/iu;
const CHROME_INSIDE =
	"Chrome cannot start its own sandbox inside Malini's, and opening folders does not change that. Look at pages with Malini's browser tools, such as `browser_open` and `browser_snapshot`, and pass `--no-sandbox` to a Chrome a project's tests launch.";

export const SANDBOX_BLOCKED = 'Everything else stays in the sandbox.';

export function hiddenPaths(boundary: AgentBoundary, claudeDirectory: string): string[] {
	return [...boundary.hidden, ...(boundary.chatRecords ? [] : claudeChatRecords(claudeDirectory))];
}

export function boundaryDenials(boundary: AgentBoundary, hidden: readonly string[]): string[] {
	return [
		...hidden.flatMap((path) => {
			const rule = `/${escapeRuleContent(path)}`;
			return [`Read(${rule})`, `Read(${rule}/**)`];
		}),
		...(boundary.internet ? [] : ['WebFetch', 'WebSearch']),
	];
}

export function boundaryEnvironment(boundary: AgentBoundary): Record<string, string> {
	return boundary.chatRecords ? {} : { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
}

export function leavesTheSandbox(toolName: string, input: Record<string, unknown>): boolean {
	return (
		toolName === 'Bash' &&
		input['dangerouslyDisableSandbox'] === true &&
		typeof input['command'] === 'string'
	);
}

export function confineCommands(
	profile: AgentRunProfile | undefined,
	passOutside: (command: string) => string,
	allowedOutside: () => boolean,
): HookCallback {
	const access = profile?.access ?? 'auto';
	const plan = profile?.mode === 'plan';
	const runsUnasked = access === 'sandboxed' && !plan;
	return async (input) => {
		if (input.hook_event_name !== 'PreToolUse' || !isRecord(input.tool_input)) return {};
		const toolInput = input.tool_input;
		const command = toolInput['command'];
		if (typeof command !== 'string') return {};
		if (!leavesTheSandbox(input.tool_name, toolInput)) {
			return runsUnasked ? decision('allow', RUNS_IN_THE_SANDBOX) : {};
		}
		const full = access === 'full';
		if (!full && (plan || !allowedOutside())) return decision('ask', LEAVES_THE_SANDBOX);
		return {
			hookSpecificOutput: {
				hookEventName: 'PreToolUse',
				permissionDecision: 'allow',
				permissionDecisionReason: full ? FULL_RUNS_OUTSIDE : CHAT_RUNS_OUTSIDE,
				updatedInput: { ...toolInput, command: passOutside(command) },
			},
		};
	};
}

export function sandboxPermission(grants: readonly SandboxGrant[]): ProviderPermissionDescriptor {
	return {
		capability: 'sandbox',
		resources: grants.map(({ kind, path }) => ({ kind, value: path, boundary: 'external' })),
	};
}

export function sandboxBlockedContext(denials: readonly SandboxDenial[]): string | null {
	const chrome = denials.some(({ process }) => CHROMIUM.test(process)) ? [CHROME_INSIDE] : [];
	const reported = denials.filter((denial) => !isHarmlessDenial(denial));
	if (reported.length === 0) return chrome[0] ?? null;
	const more = reported.length - MAX_REPORTED_BLOCKS;
	return [
		"Malini's sandbox blocked this while the command ran:",
		...reported
			.slice(0, MAX_REPORTED_BLOCKS)
			.map(({ process, operation, target }) => `- ${process}: ${operation} ${target}`.trimEnd()),
		...(more > 0 ? [`- and ${more} more`] : []),
		...chrome,
		'When the command failed because of it, run it again with `dangerouslyDisableSandbox: true`: Malini asks the user to allow what it can open inside the sandbox, or keeps the command for the user to run outside while you carry on.',
	].join('\n');
}

function decision(permissionDecision: 'allow' | 'ask', reason: string) {
	return {
		hookSpecificOutput: {
			hookEventName: 'PreToolUse' as const,
			permissionDecision,
			permissionDecisionReason: reason,
		},
	};
}

export function permissionDescriptor(
	toolName: string,
	input: Record<string, unknown>,
	cwd: string,
	blockedPath: string | undefined,
): ProviderPermissionDescriptor {
	if (READ_TOOLS.has(toolName) || WRITE_TOOLS.has(toolName)) {
		const path = blockedPath ?? stringField(input, 'file_path') ?? stringField(input, 'path');
		return {
			capability: READ_TOOLS.has(toolName) ? 'read' : 'write',
			resources: path ? [pathResource(path, cwd)] : [toolResource(toolName)],
		};
	}
	if (toolName === 'Bash') {
		const command = stringField(input, 'command') ?? '';
		return {
			capability: 'execute',
			resources: [{ kind: 'command', value: command, boundary: 'unknown' }],
		};
	}
	if (NETWORK_TOOLS.has(toolName)) {
		const target =
			stringField(input, 'url') ??
			stringField(input, 'query') ??
			stringField(input, 'host') ??
			toolName;
		return {
			capability: 'network',
			resources: [{ kind: 'url', value: target, boundary: 'external' }],
		};
	}
	const maliniWrite = maliniWriteDescriptor(toolName, input);
	if (maliniWrite) return maliniWrite;
	if (toolName.startsWith('mcp__')) {
		const server = toolName.split('__')[1] ?? toolName;
		return {
			capability: 'external-service',
			resources: [{ kind: 'service', value: server, boundary: 'external' }],
		};
	}
	return { capability: 'execute', resources: [toolResource(toolName)] };
}

const MALINI_WRITE_TOOLS: Readonly<
	Record<
		string,
		readonly [capability: PermissionCapability, action: string, nameKey: string | null]
	>
> = {
	mcp__malini__automations_save: ['write', 'Save automation', 'name'],
	mcp__malini__automations_run: ['execute', 'Run automation', 'automation'],
	mcp__malini__repositories_clone: ['write', 'Clone repository', 'repository'],
	mcp__malini__repositories_hide: ['write', 'Hide repository', 'repository'],
	mcp__malini__mcp_servers_add: ['execute', 'Add MCP server', 'name'],
	mcp__malini__workstreams_create: ['write', 'Start a workstream in', 'repository'],
	mcp__malini__workstreams_send: ['write', 'Send a prompt to', 'workstream'],
	mcp__malini__workstreams_archive: ['write', 'Archive workstream', 'workstream'],
};

export function isMaliniTool(toolName: string): boolean {
	return toolName.startsWith(`mcp__${MALINI_MCP_SERVER}__`);
}

function maliniWriteDescriptor(
	toolName: string,
	input: Record<string, unknown>,
): ProviderPermissionDescriptor | null {
	const write = MALINI_WRITE_TOOLS[toolName];
	if (!write) return null;
	const [capability, action, nameKey] = write;
	const name = nameKey && (stringField(input, nameKey) ?? stringField(input, 'id'));
	return {
		capability,
		resources: [
			{ kind: 'tool', value: name ? `${action} ‘${name}’` : action, boundary: 'workstream' },
		],
	};
}

function toolResource(toolName: string): PermissionResourceDescriptor {
	return { kind: 'tool', value: toolName, boundary: 'unknown' };
}

function pathResource(path: string, cwd: string): PermissionResourceDescriptor {
	const absolute = isAbsolute(path) ? path : resolve(cwd, path);
	const canonical = canonicalPath(absolute);
	const inside = isInside(canonicalPath(cwd), canonical);
	return {
		kind: 'path',
		value: path,
		boundary: inside ? 'workstream' : 'external',
		...(inside ? {} : { canonicalValue: canonical }),
	};
}

function canonicalPath(path: string): string {
	try {
		return realpathSync.native(path);
	} catch {
		const parent = dirname(path);
		return parent === path ? path : join(canonicalPath(parent), basename(path));
	}
}

function isInside(root: string, candidate: string): boolean {
	const relation = relative(root, candidate);
	return relation === '' || (!relation.startsWith('..') && !isAbsolute(relation));
}

function stringField(input: Record<string, unknown>, key: string): string | undefined {
	const value = input[key];
	return typeof value === 'string' && value ? value : undefined;
}

export function autoModeRules(
	toolName: string,
	input: Record<string, unknown>,
	cwd: string,
): string[] {
	const command = toolName === 'Bash' ? stringField(input, 'command') : undefined;
	if (command) {
		const verbs = commandVerbRules(command);
		return verbs.length > 0 ? verbs : [`Bash(${escapeRuleContent(command)})`];
	}
	const url = toolName === 'WebFetch' ? stringField(input, 'url') : undefined;
	if (url && URL.canParse(url)) return [`WebFetch(domain:${new URL(url).hostname})`];
	const path =
		READ_TOOLS.has(toolName) || WRITE_TOOLS.has(toolName)
			? (stringField(input, 'file_path') ?? stringField(input, 'notebook_path'))
			: undefined;
	if (path) return [`${toolName}(/${escapeRuleContent(resolve(cwd, path))})`];
	return [toolName];
}

// ponytail: only git, gh and package managers get a verb prefix rule, since their second word names what runs; any other blocked command keeps its exact rule. Add a program here when its blocks keep coming back.
function commandVerbRules(command: string): string[] {
	const rules = commandSegments(command).flatMap(([program, verb]) =>
		program && verb && VERB_PROGRAMS.has(program) && VERB.test(verb) && !RUNS_ANY_CODE.has(verb)
			? [`Bash(${program} ${verb}:*)`]
			: [],
	);
	return [...new Set(rules)];
}

function escapeRuleContent(content: string): string {
	return content.replace(/[()]/gu, '\\$&');
}

export function autoModeCategory(reason: string | undefined): string {
	return reason?.trim().replace(/^\[(.+)\]$/su, '$1') || 'no reason given';
}

export const AUTO_MODE_UNAVAILABLE = 'Classifier unavailable';
export const AUTO_MODE_STOPPED = 'Auto mode unavailable';
export const UNCHECKED_CALL_REASON =
	"Auto mode couldn't check this call: Anthropic's safety check is down.";
export const HOOK_CHANGED_CALL_REASON =
	"Auto mode couldn't check this call: a hook in your Claude Code settings changes it after the check.";

export class AutoModeOutage {
	#until = 0;

	constructor(
		readonly retryDelaysMs: readonly number[] = [5_000, 10_000, 20_000],
		readonly lastsMs = 5 * 60_000,
	) {}

	get down(): boolean {
		return Date.now() < this.#until;
	}

	get remainingMs(): number {
		return Math.max(0, this.#until - Date.now());
	}

	confirm(): void {
		this.#until = Date.now() + this.lastsMs;
	}
}

export function retryKey(toolName: string, input: unknown): string {
	const command = toolName === 'Bash' && isRecord(input) ? input['command'] : undefined;
	return `${toolName}\u0000${typeof command === 'string' ? command : JSON.stringify(input)}`;
}

export function rememberedPermissions(
	toolName: string,
	suggestions: readonly PermissionUpdate[] | undefined,
	scope: ApprovalScope,
): PermissionUpdate[] | undefined {
	if (scope === 'once' || isMaliniTool(toolName) || !suggestions || suggestions.length === 0) {
		return undefined;
	}
	return suggestions.map((suggestion) => ({ ...suggestion, destination: 'session' }));
}

export function approvedInput(
	toolName: string,
	input: Record<string, unknown>,
	updatedInput: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
	return updatedInput && isMaliniTool(toolName) ? { ...updatedInput } : input;
}

export function claudeQuestions(input: Record<string, unknown>): AgentQuestion[] {
	const questions = Array.isArray(input['questions']) ? input['questions'] : [];
	return questions.filter(isRecord).map((question, index) => ({
		id: `q${index}`,
		prompt: typeof question['question'] === 'string' ? question['question'] : '',
		...(typeof question['header'] === 'string' ? { header: question['header'] } : {}),
		options: (Array.isArray(question['options']) ? question['options'] : [])
			.filter(isRecord)
			.map((option) => ({
				label: typeof option['label'] === 'string' ? option['label'] : '',
				...(typeof option['description'] === 'string'
					? { description: option['description'] }
					: {}),
			})),
		multiSelect: question['multiSelect'] === true,
		allowFreeText: true,
	}));
}

export function claudeAnswers(
	questions: readonly AgentQuestion[],
	answers: readonly { readonly questionId: string; readonly values: readonly string[] }[],
): Record<string, string> {
	const byId = new Map(answers.map((answer) => [answer.questionId, answer.values]));
	return Object.fromEntries(
		questions.map((question) => [question.prompt, (byId.get(question.id) ?? []).join(', ')]),
	);
}
