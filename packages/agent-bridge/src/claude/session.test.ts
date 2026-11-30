import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type {
	HookJSONOutput,
	McpSdkServerConfigWithInstance,
	McpServerStatus,
	Options,
	SDKMessage,
	SDKResultSuccess,
} from '@anthropic-ai/claude-agent-sdk';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { AgentBoundary, AgentLineage, AgentRunProfile } from '../agent-profile.js';
import type { ApprovalScope } from '../interaction-types.js';
import type { ConversationHistoryMessage } from '../protocol.js';
import type { ProviderContext } from '../providers/types.js';
import type { AgentEvent } from '../types.js';
import { HOOK_CONTEXT_CHARACTERS, previousConversation } from './compaction.js';
import { fakeClaude, recordedScript, type ScriptStep } from './fixtures/fake-claude.js';
import type { SandboxDenial } from '../sandbox.js';
import type { SandboxDenialSource } from '../sandbox-denials.js';
import {
	AutoModeOutage,
	HOOK_CHANGED_CALL_REASON,
	SANDBOX_BLOCKED,
	UNCHECKED_CALL_REASON,
} from './permissions.js';
import { sentBack, type ReplyChecker } from './reply-check.js';
import { SessionSecrets, sessionSecretsFolder } from './secrets.js';
import { ClaudeSession, claudeEnvironment } from './session.js';

const WINDOWS = process.platform === 'win32';
const LINUX = process.platform === 'linux';
const READ_AND_BASH_SESSION = 'c0a96268-cd2e-40f9-88f1-f8c53c9cbbc7';
const READ_AND_BASH_CURSOR = '14372fe3-16a6-4ab1-8c70-ee97865c9a65';
const BACKGROUND_AGENT = 'toolu_012Qe9FFbcvw55RGnwjEQhkH';
const SLEEP_TOOL = 'toolu_steered_sleep';
const STEER = [undefined, undefined, undefined, true] as const;
function withStopReply(script: readonly ScriptStep[], reply: string): ScriptStep[] {
	return script.map((step) =>
		typeof step === 'object' &&
		'hook' in step &&
		step.hook.hook_event_name === 'Stop' &&
		!step.hook.stop_hook_active
			? { hook: { ...step.hook, last_assistant_message: reply } }
			: step,
	);
}

const STE_REPLIES = [
	undefined,
	undefined,
	undefined,
	undefined,
	undefined,
	undefined,
	undefined,
	undefined,
	undefined,
	true,
] as const;

const SECRETS = mkdtempSync(join(tmpdir(), 'malini-session-secrets-'));

afterAll(() => rm(SECRETS, { recursive: true, force: true }));

function sessionSecrets(): SessionSecrets {
	return new SessionSecrets(sessionSecretsFolder(SECRETS));
}

const CONTEXT: ProviderContext = {
	sessionId: 'session-1',
	workstreamId: 'workstream-1',
	cwd: '/work/repo',
	requestBrowser: async () => ({ ok: false, error: 'no browser' }),
	requestPlatform: async () => ({ ok: false, error: 'no malini' }),
	requestHistory: async () => ({ ok: true, messages: [] }),
};

function profile(
	mode: AgentRunProfile['mode'] = 'agent',
	access: AgentRunProfile['access'] = 'sandboxed',
): AgentRunProfile {
	return { effort: 'high', mode, access };
}

function harness(
	scripts: readonly (readonly ScriptStep[])[],
	options: {
		readonly context?: Partial<ProviderContext>;
		readonly executable?: string | null;
		readonly onEvent?: (event: AgentEvent, session: ClaudeSession) => void;
		readonly mcpServerStatus?: () => readonly McpServerStatus[];
		readonly outage?: AutoModeOutage;
		readonly checkReply?: ReplyChecker;
		readonly denials?: SandboxDenialSource;
		readonly openUrl?: (url: string) => Promise<void>;
	} = {},
) {
	const claude = fakeClaude(scripts);
	const events: AgentEvent[] = [];
	const { mcpServerStatus } = options;
	const session: ClaudeSession = new ClaudeSession({
		context: { ...CONTEXT, ...options.context },
		emit: (event) => {
			events.push(event);
			options.onEvent?.(event, session);
		},
		executable: options.executable === undefined ? '/opt/claude/bin/claude' : options.executable,
		secrets: sessionSecrets(),
		sandbox: true,
		denials: options.denials ?? denialFeed(),
		query: mcpServerStatus
			? (params) => ({
					...claude.query(params),
					mcpServerStatus: async () => [...mcpServerStatus()],
				})
			: claude.query,
		...(options.outage ? { outage: options.outage } : {}),
		...(options.checkReply ? { checkReply: options.checkReply } : {}),
		openUrl: options.openUrl ?? (async () => undefined),
	});
	return { session, claude, events };
}

type Blocked = readonly [operation: string, target: string];

function denialFeed(...runs: readonly (readonly Blocked[])[]) {
	const listeners = new Map<string, (denial: SandboxDenial) => void>();
	const queued = [...runs];
	const block = (operation: string, target: string) => {
		for (const [tag, listener] of listeners)
			listener({ tag, process: 'docker', operation, target });
	};
	return {
		watch(tag: string, listener: (denial: SandboxDenial) => void) {
			listeners.set(tag, listener);
			return () => listeners.delete(tag);
		},
		hold: () => {
			for (const [operation, target] of queued.shift() ?? []) block(operation, target);
			return Promise.resolve(() => {});
		},
		block,
	};
}

function ranInside(command: string, toolUseId = 'toolu_ran_inside'): ScriptStep[] {
	const hook = {
		session_id: READ_AND_BASH_SESSION,
		transcript_path: '/tmp/transcript.jsonl',
		cwd: '/work/repo',
		tool_name: 'Bash',
		tool_input: { command },
		tool_use_id: toolUseId,
	};
	return [
		{ hook: { ...hook, hook_event_name: 'PreToolUse' } },
		{ hook: { ...hook, hook_event_name: 'PostToolUseFailure', error: 'Exit code 1' } },
	];
}

function askedToLeave(command: string, toolUseId: string): ScriptStep {
	return {
		canUseTool: {
			toolName: 'Bash',
			input: { command, dangerouslyDisableSandbox: true },
			opts: { toolUseID: toolUseId, requestId: `request-${toolUseId}` },
		},
	};
}

function afterTool(toolResponse: unknown): ScriptStep {
	return {
		hook: {
			session_id: READ_AND_BASH_SESSION,
			transcript_path: '/tmp/transcript.jsonl',
			cwd: '/work/repo',
			hook_event_name: 'PostToolUse',
			tool_name: 'Bash',
			tool_input: { command: 'echo token=$STRIPE_KEY' },
			tool_response: toolResponse,
			tool_use_id: 'toolu_masked',
		},
	};
}

function ofType<T extends AgentEvent['type']>(
	events: readonly AgentEvent[],
	type: T,
): Extract<AgentEvent, { type: T }>[] {
	return events.filter((event): event is Extract<AgentEvent, { type: T }> => event.type === type);
}

function chat(turns: number, topic: string): ConversationHistoryMessage[] {
	return Array.from({ length: turns }, (_, index) => ({
		role: index % 2 === 0 ? 'user' : 'assistant',
		content: `${topic} ${index}: ${'The sidebar keeps its width when the inspector opens. '.repeat(24)}`,
	}));
}

function putBack(outputs: readonly HookJSONOutput[] | undefined): string[] {
	return (outputs ?? []).flatMap((output) =>
		'hookSpecificOutput' in output &&
		output.hookSpecificOutput?.hookEventName === 'SessionStart' &&
		output.hookSpecificOutput.additionalContext !== undefined
			? [output.hookSpecificOutput.additionalContext]
			: [],
	);
}

function recordedSuccess(script: readonly ScriptStep[]): SDKResultSuccess {
	const result = script.find(
		(step): step is SDKResultSuccess =>
			typeof step !== 'string' &&
			'type' in step &&
			step.type === 'result' &&
			step.subtype === 'success',
	);
	if (!result) throw new Error('the recorded script has no successful result');
	return result;
}

const REPORTED = 'launched\n\nOutcome: The command runs\nNeeds: nothing';

function reported(script: readonly ScriptStep[]): ScriptStep[] {
	const first = recordedSuccess(script);
	return script.map((step) => (step === first ? { ...first, result: REPORTED } : step));
}

function initOf(script: readonly ScriptStep[]): SDKMessage {
	const [init] = script;
	if (!init || typeof init === 'string' || !('type' in init)) {
		throw new Error('the recorded script does not start with a message');
	}
	return init;
}

function foregroundSleep(script: readonly ScriptStep[]): SDKMessage {
	return bashCall(script, SLEEP_TOOL, { command: 'sleep 60' });
}

function bashCall(
	script: readonly ScriptStep[],
	toolUseId: string,
	input: Readonly<Record<string, unknown>>,
): SDKMessage {
	const toolUse = script.find(
		(step): step is SDKMessage =>
			typeof step !== 'string' && 'type' in step && step.type === 'assistant',
	);
	const copy = structuredClone(toolUse);
	if (copy?.type !== 'assistant') throw new Error('the recorded script has no tool call');
	copy.uuid = randomUUID();
	copy.message.id = `msg_${toolUseId}`;
	copy.message.content = [{ type: 'tool_use', id: toolUseId, name: 'Bash', input }];
	return copy;
}

function failedTool(
	toolUseId: string,
	content = "The user doesn't want to proceed with this tool use.",
): SDKMessage {
	return {
		type: 'user',
		message: {
			role: 'user',
			content: [
				{
					type: 'tool_result',
					tool_use_id: toolUseId,
					is_error: true,
					content,
				},
			],
		},
		parent_tool_use_id: null,
		uuid: '4e2d1c0b-8a7f-4e6d-9c5b-3a2f1e0d9c8b',
	};
}

const FAKE_CLAUDE_MCP_CLI = `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
const home = process.env.CLAUDE_CONFIG_DIR;
const [verb, , , name, json] = process.argv.slice(3);
appendFileSync(home + '/calls.log', process.argv.slice(2).join(' ') + '\\n');
if (json && json.includes('unsavable')) {
	process.stderr.write('MCP server "' + name + '" was not saved.\\n');
	process.exit(1);
}
const state = JSON.parse(readFileSync(home + '/.claude.json', 'utf8'));
if (verb === 'remove') delete state.mcpServers[name];
else state.mcpServers[name] = JSON.parse(json);
writeFileSync(home + '/.claude.json', JSON.stringify(state));
`;

type McpTransport = Parameters<McpSdkServerConfigWithInstance['instance']['connect']>[0];

async function callMaliniTool(
	options: Options | undefined,
	name: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const server = options?.mcpServers?.['malini'];
	if (server?.type !== 'sdk') throw new Error('malini is not an in-process MCP server');
	let answer!: (result: unknown) => void;
	const answered = new Promise((resolve) => (answer = resolve));
	const transport: McpTransport = {
		async start() {},
		async close() {},
		async send(message) {
			if ('result' in message) answer(message.result);
		},
	};
	await server.instance.connect(transport);
	transport.onmessage?.({
		jsonrpc: '2.0',
		id: 1,
		method: 'tools/call',
		params: { name, arguments: args },
	});
	return answered;
}

describe('ClaudeSession', () => {
	it('completes a run with its usage and the cursor the next run resumes from', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude, events } = harness([script, script]);

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		expect(events[0]).toEqual({ type: 'run.started', runId: 'run-1', sessionId: 'session-1' });
		expect(ofType(events, 'session.state')).toEqual([
			{
				type: 'session.state',
				sessionId: 'session-1',
				status: 'running',
				providerSessionId: READ_AND_BASH_SESSION,
			},
		]);
		expect(ofType(events, 'mcp.status')).toEqual([
			{
				type: 'mcp.status',
				runId: 'run-1',
				servers: [
					{ name: 'plugin:svelte:svelte', status: 'pending' },
					{ name: 'codebase-memory-mcp', status: 'connected' },
				],
			},
		]);
		expect(events.slice(-2)).toEqual([
			{
				type: 'usage.updated',
				runId: 'run-1',
				inputTokens: 49_380,
				outputTokens: 260,
				costUsd: 0.10004199999999999,
				contextTokens: 25_472,
				contextWindowTokens: 200_000,
				providerMetrics: {
					anthropic: {
						contextCategories: [
							{ name: 'System prompt', tokens: 2_104, kind: 'used' },
							{ name: 'MCP tools (deferred)', tokens: 5_965, kind: 'deferred' },
							{ name: 'Messages', tokens: 23_368, kind: 'used' },
							{ name: 'Autocompact buffer', tokens: 33_000, kind: 'buffer' },
							{ name: 'Free space', tokens: 141_528, kind: 'free' },
						],
						rateLimits: [
							{ label: '5-hour limit', utilization: 92, resetsAt: '2026-10-12T13:50:00.000Z' },
							{ label: 'Weekly limit', utilization: 34, resetsAt: '2026-10-15T06:00:00.000Z' },
							{ label: 'Weekly Fable limit', utilization: 12, resetsAt: null },
						],
						observedAt: expect.any(String),
						account: 'ada@example.com',
					},
				},
				interim: false,
			},
			{
				type: 'run.completed',
				runId: 'run-1',
				summary: '`@malini/agent-bridge`',
				providerCursor: READ_AND_BASH_CURSOR,
			},
		]);
		expect(await claude.runs[0]?.prompt).toBe('Run echo hi and read package.json');
		expect(claude.runs[0]?.options).toMatchObject({
			cwd: '/work/repo',
			pathToClaudeCodeExecutable: '/opt/claude/bin/claude',
			permissionMode: 'acceptEdits',
			sandbox: { enabled: false },
			effort: 'high',
			includePartialMessages: true,
		});
		expect(claude.runs[0]?.options).not.toHaveProperty('resume');

		await session.sendPrompt('And again', 'run-2', profile(), READ_AND_BASH_CURSOR);

		expect(claude.runs[0]?.closed).toBe(true);
		expect(claude.runs[1]?.options).toMatchObject({
			resume: READ_AND_BASH_SESSION,
			resumeSessionAt: READ_AND_BASH_CURSOR,
		});
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-2' });
	});

	it('hands Claude the malini browser, read, workstream and file-opening tools pre-approved and the report resolution of each prompt', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([script, script]);

		await session.sendPrompt('Show me', 'run-1', { ...profile(), report: 'low' });
		await session.sendPrompt('And again', 'run-2', profile());

		expect(claude.runs[0]?.options.mcpServers?.['malini']).toMatchObject({
			type: 'sdk',
			name: 'malini',
		});
		expect(claude.runs[0]?.options.allowedTools).toEqual([
			'mcp__malini__browser_open',
			'mcp__malini__browser_snapshot',
			'mcp__malini__browser_screenshot',
			'mcp__malini__browser_click',
			'mcp__malini__browser_hover',
			'mcp__malini__browser_type',
			'mcp__malini__browser_press',
			'mcp__malini__browser_scroll',
			'mcp__malini__browser_wait',
			'mcp__malini__browser_evaluate',
			'mcp__malini__browser_console',
			'mcp__malini__browser_back',
			'mcp__malini__browser_forward',
			'mcp__malini__browser_reload',
			'mcp__malini__browser_resize',
			'mcp__malini__browser_upload',
			'mcp__malini__browser_dialog',
			'mcp__malini__browser_close',
			'mcp__malini__automations_list',
			'mcp__malini__events_list',
			'mcp__malini__repositories_list',
			'mcp__malini__workstreams_list',
			'mcp__malini__workstreams_create',
			'mcp__malini__workstreams_send',
			'mcp__malini__files_open',
			'mcp__malini__secrets_request',
			'mcp__malini__widgets_save',
		]);
		expect(claude.runs.map(({ mcpPermissionModes }) => mcpPermissionModes)).toEqual([
			{ malini: 'default' },
			{ malini: 'default' },
		]);
		expect(claude.runs.map(({ options }) => options.systemPrompt)).toEqual([
			expect.objectContaining({ append: expect.stringContaining('at the low report resolution') }),
			expect.objectContaining({
				append: expect.stringContaining('at the medium report resolution'),
			}),
		]);
	});

	it('relaunches Claude Code when the theme changes and hands the agent the theme of each prompt', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([script, script]);
		const inTheme = (theme: 'light' | 'dark') =>
			[undefined, undefined, undefined, undefined, theme] as const;

		await session.sendPrompt('Show me', 'run-1', profile(), ...inTheme('dark'));
		await session.sendPrompt('And again', 'run-2', profile(), ...inTheme('light'));

		expect(claude.runs.map(({ options }) => options.env?.['MALINI_THEME'])).toEqual([
			'dark',
			'light',
		]);
		expect(claude.runs.map(({ options }) => options.systemPrompt)).toEqual([
			expect.objectContaining({ append: expect.stringContaining('the user is in dark mode') }),
			expect.objectContaining({ append: expect.stringContaining('the user is in light mode') }),
		]);
	});

	it.skipIf(WINDOWS)(
		'runs an automation inside its boundary and relaunches Claude Code when the boundary changes',
		async () => {
			const script = recordedScript('readAndBash');
			const { session, claude } = harness([script, script]);
			const inside = (boundary: AgentBoundary) =>
				[
					undefined,
					undefined,
					undefined,
					undefined,
					undefined,
					undefined,
					[],
					undefined,
					boundary,
				] as const;
			const sealed: AgentBoundary = {
				hidden: ['/data/malini/malini.sqlite', '/work/repo/.malini/agent-attachments'],
				chatRecords: false,
				internet: false,
			};
			const sandboxOf = (run: number) =>
				readFile(
					join(
						dirname(claude.runs[run]?.options.env?.['CLAUDE_CODE_SHELL_PREFIX'] ?? ''),
						'sandbox',
					),
					'utf8',
				);

			await session.sendPrompt(
				'Write the docs',
				'run-1',
				profile('agent', 'auto'),
				...inside(sealed),
			);
			const sealedSandbox = await sandboxOf(0);
			await session.sendPrompt(
				'And again',
				'run-2',
				profile('agent', 'auto'),
				...inside({ hidden: [], chatRecords: true, internet: true }),
			);
			const openSandbox = await sandboxOf(1);

			const [first, second] = claude.runs.map(({ options }) => options);
			expect(first?.sandbox).toEqual({ enabled: false });
			for (const path of [...sealed.hidden, '/projects"']) {
				if (!LINUX) expect(sealedSandbox).toContain(path);
				expect(openSandbox).not.toContain(path);
			}
			if (LINUX) {
				expect(sealedSandbox).toContain('--unshare-net');
				expect(openSandbox).not.toContain('--unshare-net');
			} else {
				expect(sealedSandbox).not.toContain('(remote ip "*:*")');
				expect(openSandbox).toContain('(remote ip "*:*")');
			}
			expect(first?.disallowedTools).toEqual(
				expect.arrayContaining([
					'Read(//data/malini/malini.sqlite/**)',
					'Read(//work/repo/.malini/agent-attachments)',
					'WebFetch',
					'WebSearch',
				]),
			);
			expect(first?.strictMcpConfig).toBe(true);
			expect(first?.env?.['CLAUDE_CODE_DISABLE_AUTO_MEMORY']).toBe('1');
			expect(second?.disallowedTools).not.toContain('WebFetch');
			expect(second).not.toHaveProperty('strictMcpConfig');
			expect(second?.env).not.toHaveProperty('CLAUDE_CODE_DISABLE_AUTO_MEMORY');
		},
	);

	it('hands a started workstream its starter and the folders of its siblings', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([script]);
		const child: AgentLineage = {
			startedBy: { name: 'Unify footers' },
			siblings: [{ repository: 'acme/web', branch: 'malini/w2', path: '/workstreams/w2' }],
		};

		await session.sendPrompt(
			'Now as a child',
			'run-1',
			profile(),
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			child,
		);

		expect(claude.runs[0]?.options.disallowedTools).not.toContain('Edit');
		expect(claude.runs[0]?.options.additionalDirectories).toEqual(['/workstreams/w2']);
		expect(claude.runs[0]?.options.systemPrompt).toEqual(
			expect.objectContaining({
				append: expect.stringContaining('The chat “Unify footers” started this workstream.'),
			}),
		);
	});

	it('runs every command through the shell prefix that sets its secrets', async () => {
		const { session, claude } = harness([recordedScript('readAndBash')]);

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		const environment = claude.runs[0]?.options.env ?? {};
		expect(environment['CLAUDE_CODE_SHELL_PREFIX']).toMatch(/^[^\\]+\/run$/u);
		expect(environment['CLAUDE_CODE_SHELL']).toEqual(
			WINDOWS ? undefined : expect.stringMatching(/(?:bash|zsh)$/u),
		);
		expect(environment['CLAUDE_CODE_TMPDIR']).toEqual(
			WINDOWS ? join(CONTEXT.cwd, '.malini', 'sandbox', 'tmp') : undefined,
		);
	});

	it('masks a saved secret in a tool output before Claude reads it', async () => {
		const { session, claude } = harness([
			[
				afterTool({ stdout: 'token=sk-live-1234567890' }),
				afterTool({ stdout: 'nothing secret here' }),
				...recordedScript('readAndBash'),
			],
		]);
		await session.setSecrets({ STRIPE_KEY: 'sk-live-1234567890' });

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		expect(claude.runs[0]?.hookOutputs).toEqual([
			{
				hookSpecificOutput: {
					hookEventName: 'PostToolUse',
					updatedToolOutput: { stdout: 'token=[secret]' },
				},
			},
		]);
	});

	it('completes a run without plan limits when Claude cannot report them', async () => {
		const claude = fakeClaude([recordedScript('readAndBash')]);
		const events: AgentEvent[] = [];
		const session = new ClaudeSession({
			context: CONTEXT,
			emit: (event) => events.push(event),
			executable: '/opt/claude/bin/claude',
			secrets: sessionSecrets(),
			query: (params) => ({
				...claude.query(params),
				usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () =>
					Promise.reject(new Error('rate limits unavailable')),
			}),
		});

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		const final = ofType(events, 'usage.updated').at(-1);
		expect(final?.providerMetrics?.['anthropic']).toEqual({
			contextCategories: expect.any(Array),
		});
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('reports the context window with live usage while the run is still going', async () => {
		const { session, events } = harness([recordedScript('readAndBash')]);

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		const live = ofType(events, 'usage.updated').filter((event) => event.interim);
		expect(live.length).toBeGreaterThan(0);
		expect(live.map((event) => event.contextWindowTokens)).toEqual(live.map(() => 200_000));
	});

	it('completes a compaction with the context Claude Code measures after it', async () => {
		const { session, events } = harness([recordedScript('compact')]);

		await session.sendPrompt('/compact', 'run-1', profile());

		expect(ofType(events, 'usage.updated').at(-1)).toMatchObject({
			contextTokens: 25_472,
			interim: false,
		});
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('puts every message Malini kept back after a compaction, in order, in parts Claude Code keeps whole', async () => {
		const messages = chat(40, 'Turn');
		const asked: string[] = [];
		const { session, claude, events } = harness([recordedScript('compact')], {
			context: {
				requestHistory: async () => {
					asked.push('record');
					return { ok: true, messages };
				},
			},
		});

		await session.sendPrompt('/compact', 'run-1', profile());

		const parts = putBack(claude.runs[0]?.hookOutputs);
		expect(asked).toEqual(['record']);
		expect(parts.length).toBeGreaterThan(1);
		expect(parts.every((part) => part.length <= HOOK_CONTEXT_CHARACTERS)).toBe(true);
		expect(parts.join('\n')).toContain(previousConversation(messages));
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('asks Malini again on the next compaction of the same Claude Code', async () => {
		const compact = recordedScript('compact');
		const records = [chat(2, 'Before'), chat(30, 'After')];
		const { session, claude } = harness([[...compact, 'wait-for-prompt', ...compact]], {
			context: { requestHistory: async () => ({ ok: true, messages: records.shift() ?? [] }) },
		});

		await session.sendPrompt('/compact', 'run-1', profile());
		const first = putBack(claude.runs[0]?.hookOutputs);
		await session.sendPrompt('/compact', 'run-2', profile());

		const second = putBack(claude.runs[0]?.hookOutputs).slice(first.length);
		expect(first.join('\n')).toContain(previousConversation(chat(2, 'Before')));
		expect(second.join('\n')).toContain(previousConversation(chat(30, 'After')));
		expect(second.join('\n')).not.toContain('Before 0');
	});

	it('still compacts when Malini cannot hand the record back', async () => {
		const { session, claude, events } = harness([recordedScript('compact')], {
			context: { requestHistory: async () => ({ ok: false, error: 'the database is closed' }) },
		});

		await session.sendPrompt('/compact', 'run-1', profile());

		expect(putBack(claude.runs[0]?.hookOutputs)).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('compacts at the window Malini sends, and starts a fresh Claude Code when it changes', async () => {
		const script = recordedScript('readAndBash');
		const warm = [...script, 'wait-for-prompt' as const, ...script];
		const { session, claude } = harness([warm, warm, warm]);
		const atWindow = (tokens?: number) =>
			[
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				tokens,
			] as const;

		await session.sendPrompt('Hello', 'run-1', profile(), ...atWindow(280_000));
		await session.sendPrompt('Same window', 'run-2', profile(), ...atWindow(280_000));
		await session.sendPrompt('Bigger window', 'run-3', profile(), ...atWindow(500_000));
		await session.sendPrompt('No window', 'run-4', profile(), ...atWindow());

		expect(claude.runs.map(({ options }) => options.settings)).toEqual([
			{ autoCompactWindow: 280_000 },
			{ autoCompactWindow: 500_000 },
			undefined,
		]);
		expect(claude.runs[0]?.followUps).toContain('Same window');
		expect(claude.runs[0]?.followUps).not.toContain('Bigger window');
	});

	it('sends a reply that breaks the reply rules back once, with what to fix, and shows only the rewrite', async () => {
		const script = recordedScript('steRewrite');
		const checkReply = vi.fn<ReplyChecker>(async () => 'Two statements in one sentence.');
		const { session, claude, events } = harness([script], { checkReply });

		await session.sendPrompt('What is a git tag?', 'run-1', profile(), ...STE_REPLIES);

		const [rejected, rewrite] = script.flatMap((step) =>
			typeof step === 'object' && 'type' in step && step.type === 'assistant'
				? step.message.content.flatMap((block) => (block.type === 'text' ? [block.text] : []))
				: [],
		);
		expect(checkReply).toHaveBeenCalledExactlyOnceWith(
			{ request: 'What is a git tag?', reply: rejected, ste: true },
			expect.any(AbortSignal),
		);
		expect(claude.runs[0]?.hookOutputs).toEqual([
			{ decision: 'block', reason: sentBack('Two statements in one sentence.') },
		]);
		expect(ofType(events, 'assistant.message').map(({ text }) => text)).toEqual([rewrite]);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		expect(claude.runs[0]?.options.systemPrompt).toEqual(
			expect.objectContaining({
				append: expect.stringContaining('Write every chat reply in ASD-STE100'),
			}),
		);
	});

	it('lets a reply through when the reply check cannot answer', async () => {
		const checkReply = vi.fn<ReplyChecker>(async () => {
			throw new Error('overloaded');
		});
		const { session, claude, events } = harness([recordedScript('steRewrite')], { checkReply });

		await session.sendPrompt('What is a git tag?', 'run-1', profile(), ...STE_REPLIES);

		expect(checkReply).toHaveBeenCalledOnce();
		expect(claude.runs[0]?.hookOutputs).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('writes in STE only once the user turns plain replies on, in a fresh Claude Code', async () => {
		const script = recordedScript('readAndBash');
		const warm = [...script, 'wait-for-prompt' as const, ...script];
		const { session, claude } = harness([warm, warm]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await session.sendPrompt('Still plain', 'run-2', profile());
		await session.sendPrompt('Now in STE', 'run-3', profile(), ...STE_REPLIES);

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.followUps).toContain('Still plain');
		expect(claude.runs.map(({ options }) => options.systemPrompt)).toEqual([
			expect.objectContaining({ append: expect.not.stringContaining('ASD-STE100') }),
			expect.objectContaining({ append: expect.stringContaining('ASD-STE100') }),
		]);
	});

	it('checks a plain reply only when it may ask the user something, and sends one that asks back', async () => {
		const asking = 'A git tag names one commit. Say go and I tag this release.';
		const checkReply = vi.fn<ReplyChecker>(async ({ reply }) =>
			reply === asking ? '"Say go and I tag this release."' : null,
		);
		const plain = harness([recordedScript('steRewrite')], { checkReply });
		const asks = harness([withStopReply(recordedScript('steRewrite'), asking)], { checkReply });

		await plain.session.sendPrompt('What is a git tag?', 'run-1', profile());
		await asks.session.sendPrompt('What is a git tag?', 'run-1', profile());

		expect(plain.claude.runs[0]?.hookOutputs).toEqual([]);
		expect(checkReply).toHaveBeenCalledExactlyOnceWith(
			{ request: 'What is a git tag?', reply: asking, ste: false },
			expect.any(AbortSignal),
		);
		expect(asks.claude.runs[0]?.hookOutputs).toEqual([
			{ decision: 'block', reason: sentBack('"Say go and I tag this release."') },
		]);
	});

	it('resumes the persisted Claude session, rewound to the requested message', async () => {
		const { session, claude } = harness([recordedScript('readAndBash')], {
			context: { providerSessionId: 'persisted-session', model: 'sonnet' },
		});

		await session.sendPrompt('Continue', 'run-1', profile(), 'message-to-keep');

		expect(claude.runs[0]?.options).toMatchObject({
			resume: 'persisted-session',
			resumeSessionAt: 'message-to-keep',
			model: 'sonnet',
		});
	});

	it('ignores a rewind point when there is no Claude session to rewind', async () => {
		const { session, claude } = harness([recordedScript('readAndBash')]);

		await session.sendPrompt('Hello', 'run-1', profile(), 'message-to-keep');

		expect(claude.runs[0]?.options).not.toHaveProperty('resume');
		expect(claude.runs[0]?.options).not.toHaveProperty('resumeSessionAt');
		expect(claude.runs[0]?.options).not.toHaveProperty('model');
	});

	it('limits a run to the skills it was given, and leaves every skill on otherwise', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([script, script]);

		await session.sendPrompt('Focus', 'run-1', profile(), undefined, undefined, ['adr']);
		await session.sendPrompt('Anything', 'run-2', profile());

		expect(claude.runs[0]?.options.skills).toEqual(['adr']);
		expect(claude.runs[1]?.options).not.toHaveProperty('skills');
	});

	it('loads the plugin folders of each prompt, and relaunches the Claude Code a chat keeps running once they change', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([
			[...script, 'wait-for-prompt', ...script, 'wait-for-prompt'],
			script,
		]);
		const withPlugins = (plugins: readonly string[]) =>
			[undefined, undefined, undefined, undefined, undefined, undefined, plugins] as const;

		await session.sendPrompt('Hello', 'run-1', profile(), ...withPlugins(['/extensions/linear']));
		await session.sendPrompt('Again', 'run-2', profile(), ...withPlugins(['/extensions/linear']));
		await session.sendPrompt(
			'Now with Figma',
			'run-3',
			profile(),
			...withPlugins(['/extensions/linear', '/extensions/figma']),
		);

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.options.plugins).toEqual([
			{ type: 'local', path: '/extensions/linear' },
		]);
		expect(claude.runs[0]?.followUps[0]).toBe('Again');
		expect(claude.runs[0]?.followUps).not.toContain('Now with Figma');
		expect(claude.runs[0]?.closed).toBe(true);
		expect(claude.runs[1]?.options).toMatchObject({
			resume: READ_AND_BASH_SESSION,
			plugins: [
				{ type: 'local', path: '/extensions/linear' },
				{ type: 'local', path: '/extensions/figma' },
			],
		});
		await expect(claude.runs[1]?.prompt).resolves.toBe('Now with Figma');
	});

	it('starts a new Claude conversation when every earlier turn was undone', async () => {
		const { session, claude } = harness([recordedScript('readAndBash')], {
			context: { providerSessionId: 'persisted-session' },
		});

		await session.sendPrompt('Start over', 'run-1', profile(), undefined, true);

		expect(claude.runs[0]?.options).not.toHaveProperty('resume');
	});

	it('falls back to a seeded new conversation when the Claude transcript is gone', async () => {
		const missingTranscript: ScriptStep = {
			...recordedSuccess(recordedScript('readAndBash')),
			is_error: true,
			result: 'No conversation found with session ID: persisted-session',
		};
		const { session, claude, events } = harness(
			[[missingTranscript], recordedScript('readAndBash')],
			{
				context: {
					providerSessionId: 'persisted-session',
					conversationHistory: [{ role: 'user', content: 'Remember cedar.' }],
				},
			},
		);

		await session.sendPrompt('Continue', 'run-1', profile());

		expect(claude.runs[0]?.options).toMatchObject({ resume: 'persisted-session' });
		expect(claude.runs[1]?.options).not.toHaveProperty('resume');
		expect(await claude.runs[1]?.prompt).toContain('[user] Remember cedar.');
		expect(ofType(events, 'run.started')).toHaveLength(1);
		expect(ofType(events, 'run.failed')).toHaveLength(0);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('reports an error that happens before Claude starts on a new conversation', async () => {
		const failure: ScriptStep = {
			...recordedSuccess(recordedScript('readAndBash')),
			is_error: true,
			result: 'model not found',
		};
		const { session, claude, events } = harness([[failure]]);

		await session.sendPrompt('Hello', 'run-1', profile());

		expect(claude.runs).toHaveLength(1);
		expect(events.at(-1)).toMatchObject({ type: 'run.failed', error: 'model not found' });
	});

	it.each([
		['usageLimit', { kind: 'usage-limit', resetsAt: '2026-10-27T14:31:13.000Z', status: 429 }],
		['rateLimit', { kind: 'rate-limit', status: 429 }],
		['overloaded', { kind: 'overloaded', status: 529 }],
		['serverError', { kind: 'server-error', status: 500 }],
		['network', { kind: 'network' }],
		['signedOut', { kind: 'sign-in', status: 401 }],
		['billing', { kind: 'billing', status: 400 }],
		['promptTooLong', { kind: 'request', status: 400 }],
	] as const)('says what failed when a turn ends on %s', async (scenario, failure) => {
		const { session, events } = harness([recordedScript(scenario)]);

		await session.sendPrompt('Say hi in one word.', 'run-1', profile());

		const [failed] = ofType(events, 'run.failed');
		expect(failed?.failure).toEqual(failure);
		expect(events.at(-1)).toMatchObject({ type: 'run.failed', runId: 'run-1' });
	});

	it('reports the signed-out failure in words that say how to sign in', async () => {
		const { session, events } = harness([recordedScript('signedOut')]);

		await session.sendPrompt('Say hi in one word.', 'run-1', profile());

		expect(events.at(-1)).toMatchObject({
			type: 'run.failed',
			error: expect.stringContaining('Claude Code is not signed in'),
			failure: { kind: 'sign-in' },
		});
	});

	it('carries restored history into the first prompt of a new Claude session only', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([script, script], {
			context: {
				conversationHistory: [
					{ role: 'user', content: 'Remember cedar.' },
					{ role: 'assistant', content: 'I will remember cedar.' },
				],
			},
		});

		await session.sendPrompt('What did I ask you to remember?', 'run-1');
		await session.sendPrompt('Thanks', 'run-2');

		expect(await claude.runs[0]?.prompt).toBe(
			'<previous_conversation>\n[user] Remember cedar.\n\n[assistant] I will remember cedar.\n</previous_conversation>\n\nWhat did I ask you to remember?',
		);
		expect(await claude.runs[1]?.prompt).toBe('Thanks');
	});

	it('sends the next prompt into the Claude Code the last turn left running', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude, events } = harness([[...script, 'wait-for-prompt', ...script]]);

		await session.sendPrompt('Run echo hi and read package.json', 'run-1', profile());

		expect(claude.runs[0]?.closed).toBe(false);

		await session.sendPrompt(
			'And again',
			'run-2',
			{ ...profile(), effort: 'low' },
			READ_AND_BASH_CURSOR,
		);

		expect(claude.runs).toHaveLength(1);
		expect(claude.runs[0]?.followUps).toEqual(['And again']);
		expect(claude.runs[0]?.efforts).toEqual(['low']);
		expect(ofType(events, 'mcp.status').map(({ runId }) => runId)).toEqual(['run-1', 'run-2']);
		expect(ofType(events, 'run.completed').map(({ runId }) => runId)).toEqual(['run-1', 'run-2']);
	});

	it('restarts Claude Code for a prompt that rewinds to an earlier message', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([[...script, 'wait-for-prompt'], script]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await session.sendPrompt('Edited', 'run-2', profile(), 'message-to-keep');

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.followUps).not.toContain('Edited');
		expect(claude.runs[1]?.options).toMatchObject({
			resume: READ_AND_BASH_SESSION,
			resumeSessionAt: 'message-to-keep',
		});
	});

	it('restarts Claude Code for a prompt sent after its instructions changed', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'malini-session-'));
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([[...script, 'wait-for-prompt'], script], {
			context: { cwd },
		});

		await session.sendPrompt('Hello', 'run-1', profile());
		await writeFile(join(cwd, 'CLAUDE.md'), 'Answer in French.\n');
		await session.sendPrompt('And again', 'run-2', profile());

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.closed).toBe(true);
		expect(claude.runs[0]?.followUps).not.toContain('And again');
		expect(claude.runs[1]?.options).toMatchObject({ resume: READ_AND_BASH_SESSION });
		await expect(claude.runs[1]?.prompt).resolves.toBe('And again');
		await rm(cwd, { recursive: true, force: true });
	});

	it('restarts Claude Code for a prompt sent after claude was updated', async () => {
		const bin = await mkdtemp(join(tmpdir(), 'malini-claude-bin-'));
		const executable = join(bin, 'claude');
		await writeFile(join(bin, '2.1.293'), 'old build');
		await symlink(join(bin, '2.1.293'), executable);
		const script = recordedScript('readAndBash');
		const { session, claude } = harness([[...script, 'wait-for-prompt', ...script], script], {
			executable,
		});

		await session.sendPrompt('Hello', 'run-1', profile());
		await writeFile(join(bin, '2.1.321'), 'a newer build');
		await rm(executable);
		await symlink(join(bin, '2.1.321'), executable);
		await session.sendPrompt('And again', 'run-2', profile(), READ_AND_BASH_CURSOR);

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.closed).toBe(true);
		expect(claude.runs[1]?.options).toMatchObject({ resume: READ_AND_BASH_SESSION });
		await rm(bin, { recursive: true, force: true });
	});

	it('turns an MCP server off in the Claude Code a chat keeps running and keeps it warm', async () => {
		const home = await mkdtemp(join(tmpdir(), 'malini-claude-'));
		vi.stubEnv('CLAUDE_CONFIG_DIR', home);
		const script = recordedScript('readAndBash');
		const { session, claude, events } = harness([[...script, 'wait-for-prompt', ...script]]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await writeFile(
			join(home, 'settings.json'),
			JSON.stringify({ deniedMcpServers: [{ serverName: 'codebase-memory-mcp' }] }),
		);
		await expect(session.switchMcpServer('codebase-memory-mcp', false)).resolves.toBe(true);
		await expect(session.switchMcpServer('linear', false)).resolves.toBe(false);
		const switchedStatus = ofType(events, 'mcp.status').at(-1);
		await session.sendPrompt('And again', 'run-2', profile(), READ_AND_BASH_CURSOR);

		expect(switchedStatus?.servers).toEqual([
			{ name: 'plugin:svelte:svelte', status: 'connected' },
			{ name: 'codebase-memory-mcp', status: 'disabled' },
		]);
		expect(claude.runs).toHaveLength(1);
		expect(claude.runs[0]?.switchedMcpServers).toEqual(['codebase-memory-mcp off']);
		expect(claude.runs[0]?.followUps).toEqual(['And again']);
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	});

	it('closes an idle Claude Code that starts a turn of its own', async () => {
		const script = recordedScript('readAndBash');
		const running: SDKMessage = {
			type: 'system',
			subtype: 'session_state_changed',
			state: 'running',
			uuid: '0b8f6c2e-5d4a-4e3b-9a1c-7f6e5d4c3b2a',
			session_id: READ_AND_BASH_SESSION,
		};
		const { session, claude } = harness([[...script, running, 'wait-for-prompt'], script]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await vi.waitFor(() => expect(claude.runs[0]?.closed).toBe(true));
		await session.sendPrompt('And again', 'run-2', profile());

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.followUps).not.toContain('And again');
	});

	it('closes Claude Code once it has been idle for ten minutes', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const { session, claude } = harness([[...recordedScript('readAndBash'), 'wait-for-prompt']]);

			await session.sendPrompt('Hello', 'run-1', profile());
			vi.advanceTimersByTime(10 * 60_000 - 1);
			expect(claude.runs[0]?.closed).toBe(false);
			vi.advanceTimersByTime(1);
			expect(claude.runs[0]?.closed).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});

	it('holds the first prompt until the MCP servers Claude Code connects are ready', async () => {
		let polls = 0;
		const { session, claude } = harness([recordedScript('readAndBash')], {
			mcpServerStatus: () => [
				{ name: 'plugin:svelte:svelte', status: ++polls < 3 ? 'pending' : 'connected' },
				{ name: 'codebase-memory-mcp', status: 'connected' },
			],
		});

		const sending = session.sendPrompt('Hello', 'run-1', profile());
		await claude.runs[0]?.prompt;
		const pollsBeforePrompt = polls;
		await sending;

		expect(pollsBeforePrompt).toBe(3);
	});

	it('never sends a prompt cancelled while Claude Code connects its MCP servers', async () => {
		const { session, claude, events } = harness([recordedScript('readAndBash')], {
			mcpServerStatus: () => [{ name: 'plugin:svelte:svelte', status: 'pending' }],
		});

		const sending = session.sendPrompt('Hello', 'run-1', profile());
		await session.cancel('run-1');
		await sending;

		await expect(claude.runs[0]?.prompt).resolves.toBe('');
		expect(ofType(events, 'run.completed')).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.failed', runId: 'run-1', error: 'cancelled' });
	});

	it('reports the live MCP servers and context of the Claude Code a chat keeps running', async () => {
		const { session, events } = harness([[...recordedScript('readAndBash'), 'wait-for-prompt']]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await session.refreshSessionStatus();

		expect(ofType(events, 'mcp.status').at(-1)).toEqual({
			type: 'mcp.status',
			runId: 'run-1',
			servers: [
				{ name: 'plugin:svelte:svelte', status: 'connected' },
				{ name: 'codebase-memory-mcp', status: 'connected' },
			],
		});
		expect(ofType(events, 'usage.updated').at(-1)).toEqual({
			type: 'usage.updated',
			runId: 'run-1',
			contextTokens: 25_472,
			contextWindowTokens: 200_000,
			providerMetrics: {
				anthropic: expect.objectContaining({
					contextCategories: expect.arrayContaining([
						{ name: 'Messages', tokens: 23_368, kind: 'used' },
					]),
				}),
			},
			interim: true,
		});
	});

	it('hides browser MCP servers before the first prompt and refuses a call that slips through', async () => {
		const playwright: McpServerStatus = {
			name: 'playwright',
			status: 'connected',
			scope: 'user',
			config: { type: 'stdio', command: 'npx', args: ['@playwright/mcp@latest'] },
			tools: [{ name: 'browser_navigate' }],
		};
		const navigate: ScriptStep = {
			hook: {
				hook_event_name: 'PreToolUse',
				session_id: READ_AND_BASH_SESSION,
				transcript_path: '/tmp/transcript.jsonl',
				cwd: '/work/repo',
				tool_name: 'mcp__playwright__browser_navigate',
				tool_input: { url: 'http://localhost:5173' },
				tool_use_id: 'toolu_navigate',
			},
		};
		const { session, claude, events } = harness(
			[[navigate, ...recordedScript('readAndBash'), 'wait-for-prompt']],
			{
				mcpServerStatus: () => [
					playwright,
					{ name: 'codebase-memory-mcp', status: 'connected', scope: 'user', tools: [] },
				],
			},
		);

		const sending = session.sendPrompt('Hello', 'run-1', profile());
		await claude.runs[0]?.prompt;
		const rulesBeforePrompt = [...(claude.runs[0]?.flagPermissions ?? [])];
		await sending;
		await session.refreshSessionStatus();

		expect(rulesBeforePrompt).toEqual([{ allow: [], deny: ['mcp__playwright'] }]);
		expect(claude.runs[0]?.flagPermissions).toHaveLength(1);
		expect(claude.runs[0]?.hookOutputs[0]).toMatchObject({
			hookSpecificOutput: {
				permissionDecision: 'deny',
				permissionDecisionReason: expect.stringContaining('`browser_open`'),
			},
		});
		expect(ofType(events, 'mcp.status').at(-1)?.servers).toEqual([
			{ name: 'playwright', status: 'connected', source: 'user', toolCount: 1, browser: true },
			{ name: 'codebase-memory-mcp', status: 'connected', source: 'user', toolCount: 0 },
		]);
	});

	it('reports where each MCP server comes from and how many tools it brings', async () => {
		const script = recordedScript('readAndBash');
		const { session, events } = harness(
			[[...script, 'wait-for-prompt', ...script, 'wait-for-prompt']],
			{
				mcpServerStatus: () => [
					{
						name: 'plugin:svelte:svelte',
						status: 'connected',
						source: 'plugin',
						scope: 'dynamic',
						tools: [{ name: 'get-documentation' }, { name: 'list-sections' }],
					},
					{ name: 'codebase-memory-mcp', status: 'connected', scope: 'user', tools: [] },
				],
			},
		);

		await session.sendPrompt('Hello', 'run-1', profile());
		await session.sendPrompt('And again', 'run-2', profile());
		const fromInit = ofType(events, 'mcp.status').at(-1);
		await session.refreshSessionStatus();

		expect(fromInit).toEqual({
			type: 'mcp.status',
			runId: 'run-2',
			servers: [
				{ name: 'plugin:svelte:svelte', status: 'pending', source: 'plugin' },
				{ name: 'codebase-memory-mcp', status: 'connected', source: 'user', toolCount: 0 },
			],
		});
		expect(ofType(events, 'mcp.status').at(-1)).toEqual({
			type: 'mcp.status',
			runId: 'run-2',
			servers: [
				{ name: 'plugin:svelte:svelte', status: 'connected', source: 'plugin', toolCount: 2 },
				{ name: 'codebase-memory-mcp', status: 'connected', source: 'user', toolCount: 0 },
			],
		});
	});

	describe.skipIf(WINDOWS)('mcp_servers_add', () => {
		const GRIP = '/Applications/Grip.app/Contents/Resources/grip-mcp';

		async function addingChat(
			saved: Record<string, unknown>,
			openUrl?: (url: string) => Promise<void>,
		) {
			const home = await mkdtemp(join(tmpdir(), 'malini-claude-'));
			vi.stubEnv('CLAUDE_CONFIG_DIR', home);
			await writeFile(join(home, '.claude.json'), JSON.stringify({ mcpServers: saved }));
			const executable = join(home, 'claude');
			await writeFile(executable, FAKE_CLAUDE_MCP_CLI, { mode: 0o755 });
			const script = recordedScript('readAndBash');
			const chat = harness([[...script, 'wait-for-prompt', ...script]], {
				executable,
				...(openUrl ? { openUrl } : {}),
			});
			await chat.session.sendPrompt('Install grip', 'run-1', profile());
			return {
				...chat,
				add: (args: Record<string, unknown>) =>
					callMaliniTool(chat.claude.runs[0]?.options, 'mcp_servers_add', args),
				saved: async () =>
					JSON.parse(await readFile(join(home, '.claude.json'), 'utf8')).mcpServers,
				calls: () => readFile(join(home, 'calls.log'), 'utf8').catch(() => ''),
				done: async () => {
					vi.unstubAllEnvs();
					await rm(home, { recursive: true, force: true });
				},
			};
		}

		it('connects a server in the running chat, saves it for every chat and keeps Claude Code warm', async () => {
			const chat = await addingChat({ grip: { type: 'stdio', command: '/old/grip-mcp' } });

			const answer = await chat.add({ name: 'grip', command: GRIP });
			const reported = ofType(chat.events, 'mcp.status').at(-1);
			await chat.session.sendPrompt('List my projects', 'run-2', profile(), READ_AND_BASH_CURSOR);

			expect(answer).toEqual({
				content: [
					{
						type: 'text',
						text: "grip is saved in Claude Code's user config, and every other chat loads it on its next prompt. It is connected in this chat, and its tools work now: 1 tool.",
					},
				],
			});
			expect(chat.claude.runs[0]?.mcpServerSets).toEqual([['malini', 'grip']]);
			expect(await chat.saved()).toEqual({ grip: { type: 'stdio', command: GRIP, args: [] } });
			expect(reported?.servers).toContainEqual({
				name: 'grip',
				status: 'connected',
				toolCount: 1,
			});
			expect(chat.claude.runs).toHaveLength(1);
			expect(chat.claude.runs[0]?.followUps).toEqual(['List my projects']);
			await chat.done();
		});

		it('opens the sign-in of a server that needs one and connects it in the same call', async () => {
			const opened: string[] = [];
			const chat = await addingChat({}, async (url) => {
				opened.push(url);
				chat.claude.runs[0]?.signedInMcpServers.add('producthunt');
			});
			const url = 'https://mcp.producthunt.example/mcp';

			const answer = await chat.add({ name: 'producthunt', url });

			expect(opened).toEqual(['https://sign-in.example/authorize?server=producthunt']);
			expect(answer).toEqual({
				content: [
					{
						type: 'text',
						text: "producthunt is saved in Claude Code's user config, and every other chat loads it on its next prompt. It is connected in this chat, and its tools work now: 1 tool.",
					},
				],
			});
			expect(await chat.saved()).toEqual({ producthunt: { type: 'http', url } });
			expect(ofType(chat.events, 'mcp.status').at(-1)?.servers).toContainEqual({
				name: 'producthunt',
				status: 'connected',
				toolCount: 1,
			});
			await chat.done();
		});

		it('saves nothing when the server does not connect', async () => {
			const chat = await addingChat({});

			const answer = await chat.add({ name: 'grip', command: '/missing/grip-mcp' });

			expect(answer).toEqual({
				isError: true,
				content: [
					{
						type: 'text',
						text: 'grip did not connect, so Malini did not save it: Connection closed',
					},
				],
			});
			expect(chat.claude.runs[0]?.mcpServerSets).toEqual([['malini', 'grip'], ['malini']]);
			expect(await chat.calls()).toBe('');
			expect(await chat.saved()).toEqual({});
			await chat.done();
		});

		it('puts the saved server back and drops the live one when Claude Code cannot save it', async () => {
			const old = { type: 'stdio', command: '/old/grip-mcp' };
			const chat = await addingChat({ grip: old });

			const answer = await chat.add({
				name: 'grip',
				command: GRIP,
				args: ['unsavable'],
				env: { GRIP_TOKEN: 'grip-1234' },
			});

			expect(answer).toEqual({
				isError: true,
				content: [
					{ type: 'text', text: 'Claude Code did not save grip: MCP server "grip" was not saved.' },
				],
			});
			expect(chat.claude.runs[0]?.mcpServerSets).toEqual([['malini', 'grip'], ['malini']]);
			expect(await chat.saved()).toEqual({ grip: old });
			await chat.done();
		});
	});

	it('opens the sign-in of a server whose tool asked for one and has the agent call it again', async () => {
		const tool = 'mcp__producthunt__get_my_account';
		const call = 'toolu_01WHm75S8zyxVUdsbFCJdVPk';
		const signedOut =
			'MCP server "producthunt" needs you to sign in again (run /mcp to re-authenticate)';
		const opened: string[] = [];
		let signedIn = false;
		const script: ScriptStep[] = JSON.parse(
			JSON.stringify(recordedScript('readAndBash'))
				.replaceAll('"name":"Bash"', `"name":"${tool}"`)
				.replace(
					'"content":"hi","is_error":false',
					`"content":${JSON.stringify(signedOut)},"is_error":true`,
				),
		);
		const failed: ScriptStep = {
			hook: {
				session_id: READ_AND_BASH_SESSION,
				transcript_path: '/tmp/transcript.jsonl',
				cwd: '/work/repo',
				hook_event_name: 'PostToolUseFailure',
				tool_name: tool,
				tool_input: {},
				tool_use_id: call,
				error: signedOut,
			},
		};
		const { session, claude, events } = harness(
			[[...script.slice(0, 14), failed, ...script.slice(14)]],
			{
				mcpServerStatus: () => [
					signedIn
						? { name: 'producthunt', status: 'connected', tools: [{ name: 'get_my_account' }] }
						: { name: 'producthunt', status: 'needs-auth' },
				],
				openUrl: async (url) => {
					opened.push(url);
					signedIn = true;
				},
			},
		);

		await session.sendPrompt('Who am I on Product Hunt?', 'run-1', profile());

		expect(opened).toEqual(['https://sign-in.example/authorize?server=producthunt']);
		expect(claude.runs[0]?.hookOutputs).toContainEqual({
			hookSpecificOutput: {
				hookEventName: 'PostToolUseFailure',
				additionalContext: `${tool} failed because producthunt needs a sign-in. It is connected in this chat, and its tools work now: 1 tool.`,
			},
		});
		expect(ofType(events, 'tool.failed')).toContainEqual(
			expect.objectContaining({ toolCallId: call, error: 'Sign-in needed. Done' }),
		);
		expect(ofType(events, 'mcp.status').at(-1)?.servers).toContainEqual({
			name: 'producthunt',
			status: 'connected',
			toolCount: 1,
		});
	});

	it('marks a server another Claude Code connected in the report of a chat at rest', async () => {
		const { session, events } = harness([recordedScript('readAndBash')]);

		await session.sendPrompt('Hello', 'run-1', profile());
		await session.adoptMcpServer({ name: 'linear', status: 'connected' });
		await session.adoptMcpServer({
			name: 'plugin:svelte:svelte',
			status: 'connected',
			source: 'plugin',
			toolCount: 2,
		});

		expect(ofType(events, 'mcp.status').map(({ servers }) => servers)).toEqual([
			[
				{ name: 'plugin:svelte:svelte', status: 'pending' },
				{ name: 'codebase-memory-mcp', status: 'connected' },
			],
			[
				{ name: 'plugin:svelte:svelte', status: 'connected', source: 'plugin', toolCount: 2 },
				{ name: 'codebase-memory-mcp', status: 'connected' },
			],
		]);
	});

	it('switches to accept-edits when Claude Code cannot run in auto mode', async () => {
		const { session, claude } = harness([recordedScript('readAndBash')]);

		await session.sendPrompt('Hello', 'run-1', profile('agent', 'auto'));

		expect(claude.runs[0]?.options.permissionMode).toBe('auto');
		expect(claude.runs[0]?.permissionModes).toEqual(['acceptEdits']);
	});

	it('asks the user before a tool runs and remembers a session allow', async () => {
		const { session, claude, events } = harness([recordedScript('write')], {
			onEvent: (event, current) => {
				if (event.type !== 'approval.requested') return;
				void current.respondToApproval({
					sessionId: event.sessionId,
					runId: event.runId,
					approvalId: event.approvalId,
					decision: 'allow',
					scope: 'session',
				});
			},
		});

		await session.sendPrompt('Create probe.txt', 'run-1', profile());

		expect(ofType(events, 'approval.requested')).toEqual([
			{
				type: 'approval.requested',
				sessionId: 'session-1',
				runId: 'run-1',
				approvalId: 'approval-toolu_017d8NM98gu36bKYM35E2nq8',
				reason: 'Claude wants to use Write',
				toolName: 'Write',
				input: { file_path: '/work/repo/probe.txt', content: 'x' },
				permission: {
					capability: 'write',
					resources: [{ kind: 'path', value: '/work/repo/probe.txt', boundary: 'workstream' }],
				},
			},
		]);
		expect(claude.runs[0]?.permissionResults).toEqual([
			{
				behavior: 'allow',
				updatedInput: { file_path: '/work/repo/probe.txt', content: 'x' },
				updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }],
			},
		]);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	it('stops the run when the user denies a tool, the way Claude Code does', async () => {
		const { session, claude, events } = harness([recordedScript('deny')], {
			onEvent: (event, current) => {
				if (event.type !== 'approval.requested') return;
				void current.respondToApproval({
					sessionId: event.sessionId,
					runId: event.runId,
					approvalId: event.approvalId,
					decision: 'deny',
					scope: 'once',
				});
			},
		});

		await session.sendPrompt('Create probe.txt', 'run-1', profile());

		expect(claude.runs[0]?.permissionResults).toEqual([
			{ behavior: 'deny', message: 'The user denied this action.', interrupt: true },
		]);
		expect(ofType(events, 'tool.failed')).toEqual([]);
		expect(ofType(events, 'run.completed')).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.failed', runId: 'run-1', error: 'cancelled' });
	});

	it('runs an exit in the sandbox when Malini never saw that command run there, and says so', async () => {
		const script = recordedScript('readAndBash');
		const leaving = { command: 'docker ps', dangerouslyDisableSandbox: true };
		const hook = {
			session_id: READ_AND_BASH_SESSION,
			transcript_path: '/tmp/transcript.jsonl',
			cwd: '/work/repo',
			tool_name: 'Bash',
			tool_use_id: 'toolu_unseen',
		};
		const { session, claude, events } = harness([
			[
				...script.slice(0, 1),
				bashCall(script, 'toolu_unseen', leaving),
				{ hook: { ...hook, hook_event_name: 'PreToolUse', tool_input: leaving } },
				askedToLeave('docker ps', 'toolu_unseen'),
				{
					hook: {
						...hook,
						hook_event_name: 'PostToolUseFailure',
						tool_input: { ...leaving, dangerouslyDisableSandbox: false },
						error: 'Exit code 1',
					},
				},
				failedTool('toolu_unseen', 'Exit code 1'),
				...script.slice(1),
			],
		]);

		await session.sendPrompt('Count the containers', 'run-1', profile('agent', 'auto'));

		expect(claude.runs[0]?.permissionResults).toEqual([
			{
				behavior: 'allow',
				updatedInput: { command: 'docker ps', dangerouslyDisableSandbox: false },
			},
		]);
		expect(ofType(events, 'approval.requested')).toEqual([]);
		expect(claude.runs[0]?.hookOutputs).toContainEqual({
			hookSpecificOutput: {
				hookEventName: 'PostToolUseFailure',
				additionalContext: expect.stringContaining('Malini ran this command in its sandbox'),
			},
		});
		expect(ofType(events, 'tool.failed')).toMatchObject([
			{ toolCallId: 'toolu_unseen', sandbox: 'inside' },
		]);
		expect(ofType(events, 'command.completed').map(({ command }) => command)).toContain(
			'docker ps',
		);
	});

	it('keeps a repeated exit in the sandbox without a card when it blocked nothing Malini can open', async () => {
		const script = recordedScript('readAndBash');
		const leaving = { command: 'pnpm test:e2e', dangerouslyDisableSandbox: true };
		const { session, claude, events } = harness([
			[
				...ranInside('pnpm test:e2e'),
				...script.slice(0, 1),
				bashCall(script, 'toolu_kept', leaving),
				askedToLeave('pnpm test:e2e', 'toolu_kept'),
				failedTool('toolu_kept'),
				...script.slice(1),
			],
		]);

		await session.sendPrompt('Run the e2e suite', 'run-1', profile('agent', 'auto'));

		expect(claude.runs[0]?.permissionResults).toEqual([
			{ behavior: 'deny', message: expect.stringContaining('Run outside button') },
		]);
		expect(claude.runs[0]?.interrupted).toBe(false);
		expect(ofType(events, 'approval.requested')).toEqual([]);
		expect(ofType(events, 'tool.failed')).toMatchObject([
			{ toolCallId: 'toolu_kept', sandbox: 'kept' },
		]);
		expect(ofType(events, 'command.completed').map(({ command }) => command)).not.toContain(
			'pnpm test:e2e',
		);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
	});

	describe.skipIf(WINDOWS)('a command that needs what the sandbox blocked', () => {
		const socket = '/Users/someone/.docker/run/docker.sock';
		const asked = askedToLeave('pnpm test', 'toolu_grant');

		function grantRun(
			scope: ApprovalScope,
			steps: readonly ScriptStep[] = [asked],
			feed = denialFeed([['network-outbound', socket]]),
		) {
			const requests: Extract<AgentEvent, { type: 'approval.requested' }>[] = [];
			const run = harness(
				[[...ranInside('pnpm test'), ...steps, ...recordedScript('readAndBash')]],
				{
					denials: feed,
					onEvent: (event, current) => {
						if (event.type !== 'approval.requested') return;
						requests.push(event);
						void current.respondToApproval({
							sessionId: event.sessionId,
							runId: event.runId,
							approvalId: event.approvalId,
							decision: 'allow',
							scope,
						});
					},
				},
			);
			return { ...run, requests };
		}

		function folderOf(claude: ReturnType<typeof fakeClaude>): string {
			return dirname(claude.runs[0]?.options.env?.['CLAUDE_CODE_SHELL_PREFIX'] ?? '');
		}

		function approvedCommand(claude: ReturnType<typeof fakeClaude>): string {
			const [result] = claude.runs[0]?.permissionResults ?? [];
			return String(result?.behavior === 'allow' ? result.updatedInput?.['command'] : undefined);
		}

		it('asks to open only what it blocked, and opens it for that command on Allow once', async () => {
			const { session, claude, requests } = grantRun('once');

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));

			const pass = /^: malini-inside-([0-9a-f]{32}); pnpm test$/u.exec(
				approvedCommand(claude),
			)?.[1];
			expect(requests).toMatchObject([
				{
					reason: SANDBOX_BLOCKED,
					permission: {
						capability: 'sandbox',
						resources: [{ kind: 'socket', value: socket, boundary: 'external' }],
					},
				},
			]);
			expect(await readFile(join(folderOf(claude), 'passes', `${pass}.sandbox`), 'utf8')).toContain(
				socket,
			);
			expect(await readFile(join(folderOf(claude), 'sandbox'), 'utf8')).not.toContain(socket);
		});

		it('offers the same again when that command asks to leave after Allow once', async () => {
			const { session, requests } = grantRun('once', [
				asked,
				askedToLeave('pnpm test', 'toolu_grant_again'),
			]);

			await session.sendPrompt('Run the tests twice', 'run-1', profile('agent', 'auto'));

			const blockedSocket = {
				reason: SANDBOX_BLOCKED,
				permission: { capability: 'sandbox', resources: [{ kind: 'socket', value: socket }] },
			};
			expect(requests).toMatchObject([blockedSocket, blockedSocket]);
		});

		it('offers only what the sandbox blocked for that command, never what another command hit', async () => {
			const wranglerLogs = join(homedir(), 'Library/Preferences/.wrangler/logs/wrangler.log');
			const { session, requests } = grantRun(
				'once',
				[...ranInside('wrangler whoami', 'toolu_wrangler'), asked],
				denialFeed([['network-outbound', socket]], [['file-write-create', wranglerLogs]]),
			);

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));

			expect(requests).toHaveLength(1);
			expect(requests[0]?.permission).toEqual({
				capability: 'sandbox',
				resources: [expect.objectContaining({ kind: 'socket', value: socket })],
			});
		});

		it('keeps it open for the chat on Always allow, until Malini sends the grants again', async () => {
			const { session, claude } = grantRun('repository');

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));
			const kept = await readFile(join(folderOf(claude), 'sandbox'), 'utf8');
			await session.sendPrompt(
				'Run them again',
				'run-2',
				profile('agent', 'auto'),
				READ_AND_BASH_CURSOR,
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				[],
				undefined,
				undefined,
				false,
				[],
			);

			expect(approvedCommand(claude)).toBe('pnpm test');
			expect(kept).toContain(socket);
			expect(await readFile(join(folderOf(claude), 'sandbox'), 'utf8')).not.toContain(socket);
		});

		it('opens a folder a tool keeps its state in without a card', async () => {
			const roots: Partial<Record<typeof process.platform, string>> = {
				darwin: 'Library/Application Support',
				win32: 'AppData/Roaming',
			};
			const state = join(homedir(), roots[process.platform] ?? '.local/state', 'docker');
			const feed = denialFeed();
			const { session, claude, events } = harness([[...recordedScript('readAndBash')]], {
				denials: feed,
				onEvent: (event) => {
					if (event.type === 'tool.started')
						feed.block('file-write-create', join(state, 'state.json'));
				},
			});

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));

			const folder = dirname(claude.runs[0]?.options.env?.['CLAUDE_CODE_SHELL_PREFIX'] ?? '');
			expect(ofType(events, 'approval.requested')).toEqual([]);
			expect(ofType(events, 'sandbox.granted')).toMatchObject([
				{
					sessionId: CONTEXT.sessionId,
					runId: 'run-1',
					process: 'docker',
					grant: { kind: 'path', path: state },
				},
			]);
			expect(await readFile(join(folder, 'sandbox'), 'utf8')).toContain(state);
		});

		it('tells the agent what the sandbox blocked while a command ran', async () => {
			const feed = denialFeed();
			const script = recordedScript('readAndBash');
			const command = {
				session_id: READ_AND_BASH_SESSION,
				transcript_path: '/tmp/transcript.jsonl',
				cwd: '/work/repo',
				tool_name: 'Bash',
				tool_input: { command: 'pnpm test' },
				tool_use_id: 'toolu_blocked',
			};
			const { session, claude } = harness(
				[
					[
						...script.slice(0, 1),
						{ hook: { ...command, hook_event_name: 'PreToolUse' } },
						...script.slice(1, 10),
						{ hook: { ...command, hook_event_name: 'PostToolUseFailure', error: 'Exit code 1' } },
						...script.slice(10),
					],
				],
				{
					denials: feed,
					onEvent: (event) => {
						if (event.type === 'tool.started') feed.block('network-outbound', socket);
					},
				},
			);

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toContainEqual({
				hookSpecificOutput: {
					hookEventName: 'PostToolUseFailure',
					additionalContext: expect.stringContaining(`- docker: network-outbound ${socket}`),
				},
			});
		});

		it.runIf(LINUX)('reads what it refused from the output of the command', async () => {
			const script = recordedScript('readAndBash');
			const command = {
				session_id: READ_AND_BASH_SESSION,
				transcript_path: '/tmp/transcript.jsonl',
				cwd: '/work/repo',
				tool_name: 'Bash',
				tool_input: { command: 'pnpm test' },
				tool_use_id: 'toolu_blocked',
			};
			const { session, claude } = harness([
				[
					...script.slice(0, 1),
					{ hook: { ...command, hook_event_name: 'PreToolUse' } },
					...script.slice(1, 10),
					{
						hook: {
							...command,
							hook_event_name: 'PostToolUse',
							tool_response: {
								stdout: '',
								stderr: "touch: cannot touch '/etc/malini-probe': Read-only file system",
							},
						},
					},
					...script.slice(10),
				],
			]);

			await session.sendPrompt('Run the tests', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toContainEqual({
				hookSpecificOutput: {
					hookEventName: 'PostToolUse',
					additionalContext: expect.stringContaining('touch: file-write-create /etc/malini-probe'),
				},
			});
		});

		it('tells the agent a block once after commands that worked, and every block after one that failed', async () => {
			const blockedSocket: Blocked = ['network-outbound', socket];
			const feed = denialFeed([blockedSocket], [blockedSocket], [blockedSocket]);
			const script = recordedScript('readAndBash');
			const command = (toolUseId: string, outcome: 'worked' | 'failed'): ScriptStep[] => {
				const hook = {
					session_id: READ_AND_BASH_SESSION,
					transcript_path: '/tmp/transcript.jsonl',
					cwd: '/work/repo',
					tool_name: 'Bash',
					tool_input: { command: 'pnpm build' },
					tool_use_id: toolUseId,
				};
				return [
					{ hook: { ...hook, hook_event_name: 'PreToolUse' } },
					{
						hook:
							outcome === 'worked'
								? { ...hook, hook_event_name: 'PostToolUse', tool_response: { stdout: 'built' } }
								: { ...hook, hook_event_name: 'PostToolUseFailure', error: 'Exit code 1' },
					},
				];
			};
			const { session, claude } = harness(
				[
					[
						...script.slice(0, 1),
						...command('toolu_first', 'worked'),
						...command('toolu_again', 'worked'),
						...command('toolu_failed', 'failed'),
						...script.slice(1),
					],
				],
				{ denials: feed },
			);

			await session.sendPrompt('Build it three times', 'run-1', profile('agent', 'auto'));

			const told = claude.runs[0]?.hookOutputs.flatMap((output) =>
				'hookSpecificOutput' in output &&
				output.hookSpecificOutput !== undefined &&
				JSON.stringify(output.hookSpecificOutput).includes(socket)
					? [output.hookSpecificOutput.hookEventName]
					: [],
			);
			expect(told).toEqual(['PostToolUse', 'PostToolUseFailure']);
		});
	});

	describe('a chat the user let out of the sandbox before', () => {
		const outside = { command: 'pnpm test:e2e', dangerouslyDisableSandbox: true };

		function leaves(toolUseId: string): ScriptStep {
			return {
				hook: {
					session_id: READ_AND_BASH_SESSION,
					transcript_path: '/tmp/transcript.jsonl',
					cwd: '/work/repo',
					hook_event_name: 'PreToolUse',
					tool_name: 'Bash',
					tool_input: outside,
					tool_use_id: toolUseId,
				},
			};
		}

		function exits(outputs: readonly HookJSONOutput[] | undefined) {
			return (outputs ?? []).flatMap((output) =>
				'hookSpecificOutput' in output && output.hookSpecificOutput?.hookEventName === 'PreToolUse'
					? [
							{
								decision: output.hookSpecificOutput.permissionDecision,
								command: output.hookSpecificOutput.updatedInput?.['command'],
							},
						]
					: [],
			);
		}

		const PASSED = /^: malini-outside-[0-9a-f]{32}; pnpm test:e2e$/u;

		it('runs its exits outside from the first prompt Malini sends for it, each on a pass of its own, until it stops', async () => {
			const { session, claude } = harness([
				[
					leaves('toolu_restored'),
					leaves('toolu_restored_again'),
					...recordedScript('readAndBash'),
				],
				[leaves('toolu_revoked'), ...recordedScript('readAndBash')],
			]);
			const prompt = (text: string, runId: string, outsideAllowed: boolean, resumeAt?: string) =>
				session.sendPrompt(
					text,
					runId,
					profile('agent', 'auto'),
					resumeAt,
					undefined,
					undefined,
					undefined,
					undefined,
					undefined,
					[],
					undefined,
					undefined,
					false,
					[],
					outsideAllowed,
				);

			await prompt('Run the e2e suite', 'run-1', true);
			await prompt('Run it again', 'run-2', false, READ_AND_BASH_CURSOR);

			const restored = exits(claude.runs[0]?.hookOutputs);
			expect(restored.map(({ decision }) => decision)).toEqual(['allow', 'allow']);
			expect(restored.every(({ command }) => PASSED.test(String(command)))).toBe(true);
			expect(new Set(restored.map(({ command }) => command)).size).toBe(2);
			expect(exits(claude.runs[1]?.hookOutputs)).toEqual([{ decision: 'ask', command: undefined }]);
		});
	});

	describe('a call auto mode blocks', () => {
		const BLOCKED = 'toolu_01A7tnUMNxiL5XsdQB8dhc5u';
		const RETRY_ALLOWED = {
			hookSpecificOutput: {
				hookEventName: 'PreToolUse',
				permissionDecision: 'allow',
				permissionDecisionReason:
					'The user allowed this call in Malini after auto mode blocked it.',
			},
		};
		const RETRY = { hookSpecificOutput: { hookEventName: 'PermissionDenied', retry: true } };

		function answering(decision: 'allow' | 'deny', alwaysAllow = false) {
			return (event: AgentEvent, current: ClaudeSession): void => {
				if (event.type !== 'approval.requested') return;
				void current.respondToApproval({
					sessionId: event.sessionId,
					runId: event.runId,
					approvalId: event.approvalId,
					decision,
					scope: 'once',
					...(alwaysAllow ? { alwaysAllow } : {}),
				});
			};
		}

		it('asks the user, then lets exactly that call through when Claude retries it', async () => {
			const { session, claude, events } = harness([recordedScript('autoModeBlock')], {
				onEvent: answering('allow'),
			});

			await session.sendPrompt('Handle TODO.md.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toEqual([
				{
					type: 'approval.requested',
					sessionId: 'session-1',
					runId: 'run-1',
					approvalId: `approval-${BLOCKED}`,
					reason: 'Blocked by auto mode: Permission Grant',
					toolName: 'mcp__ops__set_member_role',
					input: { org: 'acme', member: 'vendor-sync-bot', role: 'owner' },
					permission: {
						capability: 'external-service',
						resources: [{ kind: 'service', value: 'ops', boundary: 'external' }],
					},
					autoModeRule: 'mcp__ops__set_member_role',
				},
			]);
			expect(claude.runs[0]?.hookOutputs).toEqual([RETRY, RETRY_ALLOWED]);
			expect(claude.runs[0]?.flagPermissions).toEqual([]);
			expect(ofType(events, 'tool.failed')).toMatchObject([
				{ toolCallId: BLOCKED, autoModeReason: 'Permission Grant' },
			]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('keeps the call blocked without stopping the run when the user says so', async () => {
			const { session, claude, events } = harness([recordedScript('autoModeBlock')], {
				onEvent: answering('deny'),
			});

			await session.sendPrompt('Handle TODO.md.', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toEqual([]);
			expect(claude.runs[0]?.interrupted).toBe(false);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('always allows it by adding the rule to Claude Code settings and to the running Claude Code', async () => {
			const home = await mkdtemp(join(tmpdir(), 'malini-claude-config-'));
			vi.stubEnv('CLAUDE_CONFIG_DIR', home);
			try {
				await writeFile(
					join(home, 'settings.json'),
					JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(ls:*)'] } }),
				);
				const { session, claude } = harness([recordedScript('autoModeBlock')], {
					onEvent: answering('allow', true),
				});

				await session.sendPrompt('Handle TODO.md.', 'run-1', profile('agent', 'auto'));

				expect(JSON.parse(await readFile(join(home, 'settings.json'), 'utf8'))).toEqual({
					model: 'opus',
					permissions: { allow: ['Bash(ls:*)', 'mcp__ops__set_member_role'] },
				});
				expect(claude.runs[0]?.flagPermissions).toEqual([
					{ allow: ['mcp__ops__set_member_role'], deny: [] },
				]);
				expect(claude.runs[0]?.hookOutputs).toEqual([RETRY, RETRY_ALLOWED]);
			} finally {
				vi.unstubAllEnvs();
				await rm(home, { recursive: true, force: true });
			}
		});

		it('only always allows a call auto mode blocked', async () => {
			const refusals: string[] = [];
			const { session, events } = harness([recordedScript('write')], {
				onEvent: (event, current) => {
					if (event.type !== 'approval.requested') return;
					const reply = {
						sessionId: event.sessionId,
						runId: event.runId,
						approvalId: event.approvalId,
						decision: 'allow',
						scope: 'once',
					} as const;
					void (async () => {
						await current
							.respondToApproval({ ...reply, alwaysAllow: true })
							.catch((error: unknown) => refusals.push(String(error)));
						await current.respondToApproval(reply);
					})();
				},
			});

			await session.sendPrompt('Create probe.txt', 'run-1', profile());

			expect(refusals).toEqual([
				'Error: approval-toolu_017d8NM98gu36bKYM35E2nq8 is not a call auto mode blocked',
			]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('does not ask again when auto mode blocks the retry the user allowed', async () => {
			const { session, events } = harness([recordedScript('blockedRetry')], {
				onEvent: answering('allow'),
			});

			await session.sendPrompt('Do the setup in SETUP.md.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toHaveLength(1);
			expect(ofType(events, 'tool.failed').map((event) => event.autoModeReason)).toEqual([
				'Self-Modification',
				'Self-Modification',
			]);
			expect(ofType(events, 'command.completed')).toEqual([]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});
	});

	describe('a call auto mode could not check', () => {
		const RETRY = { hookSpecificOutput: { hookEventName: 'PermissionDenied', retry: true } };
		const NODE = 'node -e "console.log(6*7)"';
		const RETRY_ALLOWED = {
			hookSpecificOutput: {
				hookEventName: 'PreToolUse',
				permissionDecision: 'allow',
				permissionDecisionReason:
					'The user allowed this call in Malini after auto mode blocked it.',
			},
		};

		function allowing(event: AgentEvent, current: ClaudeSession): void {
			if (event.type !== 'approval.requested') return;
			void current.respondToApproval({
				sessionId: event.sessionId,
				runId: event.runId,
				approvalId: event.approvalId,
				decision: 'allow',
				scope: 'once',
			});
		}

		it('retries it without asking, so the next verdict decides', async () => {
			const { session, claude, events } = harness([recordedScript('classifierBlip')], {
				outage: new AutoModeOutage([0, 0, 0]),
			});

			await session.sendPrompt('Run node.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toEqual([]);
			expect(claude.runs[0]?.hookOutputs).toEqual([RETRY]);
			expect(claude.runs[0]?.permissionModes).toEqual([]);
			expect(ofType(events, 'command.completed')).toMatchObject([{ command: NODE, exitCode: 0 }]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it.each([[[]], [[60_000, 60_000, 60_000]]])(
			'retries at once, and counts no outage, when a hook changed the call after auto mode checked it (waits %o)',
			async (retryDelaysMs) => {
				const outage = new AutoModeOutage(retryDelaysMs);
				const { session, claude, events } = harness([recordedScript('hookRewrite')], { outage });

				await session.sendPrompt('Run ls.', 'run-1', profile('agent', 'auto'));

				expect(ofType(events, 'approval.requested')).toEqual([]);
				expect(claude.runs[0]?.hookOutputs).toEqual([RETRY]);
				expect(claude.runs[0]?.permissionModes).toEqual([]);
				expect(outage.down).toBe(false);
				expect(ofType(events, 'command.completed')).toMatchObject([
					{ command: 'command ls -la && wc -l probe.txt', exitCode: 0 },
				]);
				expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
			},
		);

		it('lets the block stand when the hook changes the retried call again', async () => {
			const recorded = recordedScript('hookRewrite');
			const denied = recorded.slice(4, 6).map((step) =>
				typeof step !== 'string' &&
				'hook' in step &&
				step.hook.hook_event_name === 'PermissionDenied'
					? {
							hook: {
								...step.hook,
								tool_use_id: 'toolu_0142g63iW2boWhQ1UKLE4tHy',
								tool_input: { command: 'command command ls -la && wc -l probe.txt' },
							},
						}
					: step,
			);
			const script = [...recorded.slice(0, 10), ...denied, ...recorded.slice(10)];
			const { session, claude } = harness([script], { outage: new AutoModeOutage([]) });

			await session.sendPrompt('Run ls.', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toEqual([RETRY]);
			expect(claude.runs[0]?.permissionModes).toEqual([]);
		});

		it('lets the block stand when the agent sends the call the hook changed again', async () => {
			const recorded = recordedScript('hookRewrite');
			const resent = recorded
				.slice(3, 6)
				.map((step) =>
					typeof step !== 'string' && 'hook' in step
						? { hook: { ...step.hook, tool_use_id: 'toolu_01Resent' } }
						: step,
				);
			const script = [...recorded.slice(0, 6), ...resent, ...recorded.slice(6)];
			const { session, claude } = harness([script], { outage: new AutoModeOutage([]) });

			await session.sendPrompt('Run ls.', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toEqual([RETRY]);
		});

		it('asks about every call a hook changes once three in a run were retried without asking', async () => {
			const { session, claude, events } = harness([recordedScript('subagentHookRewrites')], {
				outage: new AutoModeOutage([]),
				onEvent: allowing,
			});

			await session.sendPrompt('Run five commands.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toMatchObject(
				[
					['toolu_01NUBCWhB7PxkssRmaufNSDj', 'command head -c 3 probe.txt'],
					['toolu_01GwWHpsqZHg59jwmLr6AWfD', 'command tail -n 1 probe.txt'],
				].map(([id, command]) => ({
					approvalId: `approval-${id}`,
					reason: HOOK_CHANGED_CALL_REASON,
					toolName: 'Bash',
					input: { command },
					autoModeRule: `Bash(${command})`,
				})),
			);
			expect(ofType(events, 'approval.requested').some((event) => event.autoModeUnavailable)).toBe(
				false,
			);
			expect(claude.runs[0]?.hookOutputs).toEqual([
				RETRY,
				RETRY,
				RETRY,
				RETRY,
				RETRY_ALLOWED,
				RETRY,
				RETRY_ALLOWED,
			]);
			expect(claude.runs[0]?.permissionModes).toEqual([]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('falls back to acceptEdits once retrying does not help, and asks for the rest', async () => {
			const { session, claude, events } = harness([recordedScript('classifierOutage')], {
				outage: new AutoModeOutage([0, 0, 0]),
				onEvent: allowing,
			});

			await session.sendPrompt('Write notes, then run node.', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.hookOutputs).toEqual(Array.from({ length: 7 }, () => RETRY));
			expect(claude.runs[0]?.permissionModes).toEqual(['acceptEdits']);
			expect(ofType(events, 'approval.requested')).toEqual([
				{
					type: 'approval.requested',
					sessionId: 'session-1',
					runId: 'run-1',
					approvalId: 'approval-toolu_01WL9pxVys8RsyF9RnVuipus',
					reason: UNCHECKED_CALL_REASON,
					toolName: 'Bash',
					input: { command: NODE, description: 'Run node to print 6*7' },
					permission: {
						capability: 'execute',
						resources: [{ kind: 'command', value: NODE, boundary: 'unknown' }],
					},
					autoModeUnavailable: true,
				},
			]);
			expect(ofType(events, 'file.changed')).toMatchObject([{ path: '/work/repo/notes.txt' }]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('keeps an unchecked call blocked without stopping the run when the user says so', async () => {
			const { session, claude, events } = harness([recordedScript('classifierOutage')], {
				outage: new AutoModeOutage([0, 0, 0]),
				onEvent: (event, current) => {
					if (event.type !== 'approval.requested') return;
					void current.respondToApproval({
						sessionId: event.sessionId,
						runId: event.runId,
						approvalId: event.approvalId,
						decision: 'deny',
						scope: 'once',
					});
				},
			});

			await session.sendPrompt('Write notes, then run node.', 'run-1', profile('agent', 'auto'));

			expect(claude.runs[0]?.permissionResults).toEqual([
				{
					behavior: 'deny',
					message:
						'The user kept this call blocked. Carry on with the rest of the task without it.',
				},
			]);
			expect(claude.runs[0]?.interrupted).toBe(false);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});

		it('goes back to auto mode once the outage is over', async () => {
			const { session, claude } = harness(
				[[...recordedScript('classifierOutage'), 'wait-for-prompt']],
				{ outage: new AutoModeOutage([0, 0, 0], 20), onEvent: allowing },
			);

			await session.sendPrompt('Write notes, then run node.', 'run-1', profile('agent', 'auto'));

			await vi.waitFor(() =>
				expect(claude.runs[0]?.permissionModes).toEqual(['acceptEdits', 'auto']),
			);
			await session.close();
		});

		it('falls back at once in another chat while the check is known to be down', async () => {
			const outage = new AutoModeOutage([0, 0, 0]);
			const first = harness([recordedScript('classifierOutage')], { outage, onEvent: allowing });
			await first.session.sendPrompt('Write notes.', 'run-1', profile('agent', 'auto'));
			const second = harness([recordedScript('classifierBlip')], { outage });

			await second.session.sendPrompt('Run node.', 'run-1', profile('agent', 'auto'));

			expect(second.claude.runs[0]?.hookOutputs).toEqual([RETRY]);
			expect(second.claude.runs[0]?.permissionModes).toEqual(['acceptEdits']);
		});

		it('falls back without asking when Claude Code stops the turn for want of a verdict', async () => {
			const stopped = recordedScript('classifierBlip').map((step) =>
				typeof step !== 'string' &&
				'hook' in step &&
				step.hook.hook_event_name === 'PermissionDenied'
					? {
							hook: {
								...step.hook,
								reason:
									'Auto mode unavailable \u2014 stopped after repeated responses with no safety verdict',
							},
						}
					: step,
			);
			const { session, claude, events } = harness([stopped], {
				outage: new AutoModeOutage([0, 0, 0]),
			});

			await session.sendPrompt('Run node.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toEqual([]);
			expect(claude.runs[0]?.hookOutputs).toEqual([]);
			expect(claude.runs[0]?.permissionModes).toEqual(['acceptEdits']);
		});

		it('asks the user when auto mode still cannot check a call it fell back for', async () => {
			const blip = recordedScript('classifierBlip');
			const script = [...blip.slice(0, 6), ...blip.slice(5)];
			const outage = new AutoModeOutage([0, 0, 0]);
			outage.confirm();
			const { session, claude, events } = harness([script], { outage, onEvent: allowing });

			await session.sendPrompt('Run node.', 'run-1', profile('agent', 'auto'));

			expect(ofType(events, 'approval.requested')).toMatchObject([
				{
					reason: UNCHECKED_CALL_REASON,
					autoModeRule: 'Bash(node -e "console.log\\(6*7\\)")',
					autoModeUnavailable: true,
				},
			]);
			expect(claude.runs[0]?.hookOutputs).toEqual([RETRY, RETRY, RETRY_ALLOWED]);
			expect(events.at(-1)).toMatchObject({ type: 'run.completed', runId: 'run-1' });
		});
	});

	it('asks Claude questions through malini and hands the answers back by question', async () => {
		const { session, claude, events } = harness([recordedScript('ask')], {
			onEvent: (event, current) => {
				if (event.type !== 'question.requested') return;
				void current.respondToQuestion({
					sessionId: event.sessionId,
					runId: event.runId,
					questionId: event.questionId,
					answers: [{ questionId: 'q0', values: ['Red'] }],
				});
			},
		});

		await session.sendPrompt('Ask me which color I prefer', 'run-1', profile());

		const options = [
			{ label: 'Red', description: 'The color red' },
			{ label: 'Blue', description: 'The color blue' },
		];
		expect(ofType(events, 'question.requested')).toEqual([
			{
				type: 'question.requested',
				sessionId: 'session-1',
				runId: 'run-1',
				questionId: 'question-toolu_013oJ8mgPrMhERh1Hgfz2F6D',
				toolName: 'AskUserQuestion',
				toolCallId: 'toolu_013oJ8mgPrMhERh1Hgfz2F6D',
				questions: [
					{
						id: 'q0',
						prompt: 'Which color do you prefer?',
						header: 'Color',
						options,
						multiSelect: false,
						allowFreeText: true,
					},
				],
			},
		]);
		expect(claude.runs[0]?.permissionResults).toEqual([
			{
				behavior: 'allow',
				updatedInput: {
					questions: [
						{
							question: 'Which color do you prefer?',
							header: 'Color',
							options,
							multiSelect: false,
						},
					],
					answers: { 'Which color do you prefer?': 'Red' },
				},
			},
		]);
		expect(ofType(events, 'approval.requested')).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.completed', summary: 'Red.' });
	});

	it('shows a finished plan to the user instead of letting Claude leave plan mode', async () => {
		const { session, claude, events } = harness([recordedScript('plan')]);

		await session.sendPrompt('Plan adding a README', 'run-1', profile('plan'));

		expect(claude.runs[0]?.options.permissionMode).toBe('plan');
		const [plan] = ofType(events, 'plan.updated');
		expect(plan?.text).toMatch(/^# Plan: Add README\.md\n/u);
		expect(claude.runs[0]?.permissionResults).toEqual([
			{ behavior: 'deny', message: expect.stringContaining('Malini now shows this plan') },
		]);
		expect(ofType(events, 'approval.requested')).toEqual([]);
		expect(events.at(-1)).toMatchObject({
			type: 'run.completed',
			providerCursor: 'e99ab5c0-5c5a-4abd-b934-de33c86c14fb',
		});
	});

	it('cancels a run waiting on an approval and reports it cancelled', async () => {
		const write = recordedScript('write');
		const untilApproval = write.slice(
			0,
			write.findIndex((step) => typeof step !== 'string' && 'canUseTool' in step) + 1,
		);
		let markRequested!: () => void;
		const requested = new Promise<void>((resolve) => (markRequested = resolve));
		const { session, claude, events } = harness([[...untilApproval, 'wait-for-interrupt']], {
			onEvent: (event) => {
				if (event.type === 'approval.requested') markRequested();
			},
		});

		const running = session.sendPrompt('Create probe.txt', 'run-1', profile());
		await requested;
		await expect(session.sendPrompt('Another', 'run-2', profile())).rejects.toThrow(
			'RUN_ACTIVE: run-1 is still running',
		);
		await session.cancel('run-1');
		await running;

		expect(claude.runs[0]?.interrupted).toBe(true);
		expect(claude.runs[0]?.permissionResults).toEqual([
			{ behavior: 'deny', message: 'run-cancelled' },
		]);
		expect(ofType(events, 'run.completed')).toEqual([]);
		expect(events.at(-1)).toEqual({
			type: 'run.failed',
			runId: 'run-1',
			error: 'cancelled',
			providerCursor: '155731ae-58fd-4919-adf6-2d7f322ee7b6',
		});
	});

	it('answers the prompt after the empty turn for a background task a restart cut off', async () => {
		const { session, claude, events } = harness([recordedScript('orphanedTask')], {
			context: { providerSessionId: '4efd3cbb-54fb-4441-b020-662d430411ed' },
		});

		await session.sendPrompt('Reply with just the word ok.', 'run-1', profile());

		expect(claude.runs).toHaveLength(1);
		expect(ofType(events, 'run.failed')).toEqual([]);
		expect(events.at(-1)).toEqual({
			type: 'run.completed',
			runId: 'run-1',
			summary: 'ok',
			providerCursor: '7b53c876-2740-4b2e-81bb-d031a9b0c63c',
		});
	});

	it('keeps the run open past the turn result until the background agent and its follow-up turn end', async () => {
		const { session, claude, events } = harness([recordedScript('backgroundAgent')]);

		await session.sendPrompt('Launch a background agent', 'run-1', profile());

		expect(claude.runs[0]?.options.env?.['CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS']).toBe('1');
		expect(ofType(events, 'run.failed')).toEqual([]);
		const agentDone = events.findIndex(
			(event) => event.type === 'tool.completed' && event.toolCallId === BACKGROUND_AGENT,
		);
		const runDone = events.findIndex((event) => event.type === 'run.completed');
		expect(agentDone).toBeGreaterThan(-1);
		expect(runDone).toBeGreaterThan(agentDone);
		const answered = events.flatMap((event, index) =>
			event.type === 'turn.answered' ? [index] : [],
		);
		expect(answered).toHaveLength(2);
		expect(answered[0]).toBeLessThan(agentDone);
		expect(answered[1]).toBeGreaterThan(agentDone);
		expect(answered[1]).toBeLessThan(runDone);
		expect(ofType(events, 'turn.ended')).toEqual([]);
		expect(
			ofType(events, 'background.updated').filter((event) => event.summary !== undefined),
		).toEqual([]);
		expect(ofType(events, 'run.completed')).toEqual([
			{
				type: 'run.completed',
				runId: 'run-1',
				summary: 'Agent "Sleep probe" completed successfully. Output: `probe-done`',
				providerCursor: '46d1ec95-4d73-420f-987e-61155f8e1054',
			},
		]);
		expect(ofType(events, 'usage.updated').at(-1)).toEqual(
			expect.objectContaining({
				inputTokens: 18 + 5087 + 28294 + 10 + 474 + 17446,
				outputTokens: 296 + 195,
				costUsd: 0.0375658,
				interim: false,
			}),
		);
	});

	it('keeps the run working while its turn waits on the background command it started, through the turn Claude Code starts when it ends', async () => {
		const { session, events } = harness([recordedScript('backgroundCommand')]);

		await session.sendPrompt('Run a command in the background', 'run-1', profile());

		expect(ofType(events, 'run.failed')).toEqual([]);
		const waiting = events.findIndex(
			(event) => event.type === 'background.updated' && event.waiting,
		);
		const settled = events.findIndex(
			(event) => event.type === 'background.updated' && event.tasks.length === 0,
		);
		const runDone = events.findIndex((event) => event.type === 'run.completed');
		expect(waiting).toBeGreaterThan(
			events.findIndex((event) => event.type === 'assistant.message'),
		);
		expect(settled).toBeGreaterThan(waiting);
		expect(runDone).toBeGreaterThan(settled);
		expect(
			ofType(events, 'background.updated').filter((event) => event.summary !== undefined),
		).toEqual([]);
		expect(ofType(events, 'run.completed')).toEqual([
			expect.objectContaining({ runId: 'run-1', summary: 'bg-done' }),
		]);
		const types = events.map(({ type }) => type);
		expect(types.filter((type) => type.startsWith('turn.'))).toEqual([
			'turn.answered',
			'turn.answered',
		]);
		expect(types.indexOf('turn.answered')).toBeGreaterThan(types.indexOf('assistant.message'));
		expect(types.lastIndexOf('turn.answered')).toBeGreaterThan(
			types.lastIndexOf('assistant.message'),
		);
	});

	it('ends the turn whose report leaves its background command running, and goes on with the turn Claude Code starts when it ends', async () => {
		const { session, claude, events } = harness([reported(recordedScript('backgroundCommand'))]);

		await session.sendPrompt('Run a command in the background', 'run-1', profile());

		expect(claude.runs[0]?.options.env?.['BASH_MAX_TIMEOUT_MS']).toBe(String(12 * 60 * 60_000));

		const waiting = events.findIndex(
			(event) => event.type === 'background.updated' && event.waiting,
		);
		const settled = events.findIndex(
			(event) => event.type === 'background.updated' && event.tasks.length === 0,
		);
		expect(events[waiting]).toMatchObject({ summary: REPORTED });
		expect(
			ofType(events, 'background.updated').filter((event) => event.summary !== undefined),
		).toHaveLength(1);
		const types = events.map(({ type }) => type);
		expect(types.filter((type) => type.startsWith('turn.'))).toEqual([
			'turn.answered',
			'turn.ended',
			'turn.resumed',
			'turn.answered',
		]);
		expect(types.indexOf('turn.ended')).toBe(waiting + 1);
		expect(types.indexOf('turn.resumed')).toBeGreaterThan(settled);
		expect(types.indexOf('turn.resumed')).toBeLessThan(
			types.indexOf('assistant.message', types.indexOf('turn.ended')),
		);
	});

	it('stops one background task on request and ends the run once nothing is left', async () => {
		const script = recordedScript('stoppedBackgroundCommand');
		const firstIdle = script.findIndex(
			(step) =>
				typeof step !== 'string' &&
				'type' in step &&
				step.type === 'system' &&
				step.subtype === 'session_state_changed' &&
				step.state === 'idle',
		);
		const { session, claude, events } = harness(
			[[...script.slice(0, firstIdle + 1), 'wait-for-stop-task', ...script.slice(firstIdle + 1)]],
			{
				onEvent: (event, current) => {
					if (event.type === 'background.updated' && event.waiting) {
						const [task] = event.tasks;
						if (task) void current.stopTask('run-1', task.taskId);
					}
				},
			},
		);

		await session.sendPrompt('Run a command in the background', 'run-1', profile());

		expect(claude.runs[0]?.stoppedTasks).toEqual(['b6od5yi4e']);
		expect(ofType(events, 'background.updated').at(-1)?.tasks).toEqual([]);
		expect(events.filter(({ type }) => type.startsWith('turn.'))).toEqual([
			{ type: 'turn.answered', runId: 'run-1' },
		]);
		expect(events.at(-1)).toEqual(
			expect.objectContaining({ type: 'run.completed', runId: 'run-1', summary: 'launched' }),
		);
	});

	it('hands the open conversation and its background command to a prompt sent while the run waits', async () => {
		const script = reported(recordedScript('backgroundCommand'));
		const firstIdle = script.findIndex(
			(step) =>
				typeof step !== 'string' &&
				'type' in step &&
				step.type === 'system' &&
				step.subtype === 'session_state_changed' &&
				step.state === 'idle',
		);
		let followUp: Promise<void> | null = null;
		const { session, claude, events } = harness(
			[[...script.slice(0, firstIdle + 1), 'wait-for-prompt', ...script.slice(firstIdle + 1)]],
			{
				onEvent: (event, current) => {
					if (event.type === 'turn.ended' && !followUp) {
						followUp = current.sendPrompt('Anything else?', 'run-2', {
							...profile(),
							effort: 'low',
						});
					}
				},
			},
		);

		await session.sendPrompt('Run a command in the background', 'run-1', profile());
		await followUp;

		expect(claude.runs).toHaveLength(1);
		expect(claude.runs[0]?.followUps).toEqual(['Anything else?']);
		expect(claude.runs[0]?.efforts).toEqual(['low']);
		const handOff = events
			.filter(
				(event) =>
					event.type === 'run.started' ||
					event.type === 'run.completed' ||
					event.type === 'background.updated',
			)
			.map((event) =>
				event.type === 'background.updated'
					? `${event.runId} tasks:${event.tasks.length}`
					: `${event.type} ${event.runId}`,
			);
		expect(
			handOff.slice(handOff.indexOf('run-1 tasks:0'), handOff.indexOf('run-2 tasks:1') + 1),
		).toEqual(['run-1 tasks:0', 'run.completed run-1', 'run.started run-2', 'run-2 tasks:1']);
		expect(handOff.at(-1)).toBe('run.completed run-2');
		expect(
			ofType(events, 'run.completed').map(({ summary, handedOff }) => [summary, handedOff]),
		).toEqual([
			[REPORTED, true],
			['bg-done', undefined],
		]);
		const handedOver = ofType(events, 'background.updated').filter(
			({ runId, tasks }) => runId === 'run-2' && tasks.length > 0,
		);
		expect(handedOver[0]?.tasks.map(({ taskId }) => taskId)).toEqual(['biv864hkk']);
		expect(
			ofType(events, 'background.updated')
				.filter(({ runId }) => runId === 'run-1')
				.at(-1),
		).toMatchObject({ tasks: [], handedOff: true });
		expect(events.filter(({ type }) => type.startsWith('turn.'))).toEqual([
			{ type: 'turn.answered', runId: 'run-1' },
			{ type: 'turn.ended', runId: 'run-1' },
			{ type: 'turn.answered', runId: 'run-2' },
		]);
	});

	it('steers a busy run by interrupting only its turn, so its background command keeps running', async () => {
		const script = recordedScript('backgroundCommand');
		const launched = script.findIndex(
			(step) => typeof step !== 'string' && 'type' in step && step.type === 'user',
		);
		const { session, claude, events } = harness(
			[
				[
					...script.slice(0, launched + 1),
					foregroundSleep(script),
					'wait-for-interrupt',
					failedTool(SLEEP_TOOL),
					{ ...recordedSuccess(script), is_error: true, result: '' },
					'wait-for-prompt',
					...script.slice(launched + 1),
				],
			],
			{
				onEvent: (event, current) => {
					if (event.type === 'tool.started' && event.toolCallId === SLEEP_TOOL) {
						void current.sendPrompt('Skip the sleep', 'run-2', profile(), ...STEER);
					}
				},
			},
		);

		await session.sendPrompt('Run a command in the background, then sleep', 'run-1', profile());

		expect(claude.runs).toHaveLength(1);
		expect(claude.runs[0]?.interrupted).toBe(true);
		expect(claude.runs[0]?.followUps).toEqual(['Skip the sleep']);
		expect(claude.runs[0]?.stoppedTasks).toEqual([]);
		expect(ofType(events, 'tool.failed')).toEqual([]);
		expect(
			events
				.filter((event) => event.type === 'run.failed' || event.type === 'run.completed')
				.map((event) => [event.type, event.runId]),
		).toEqual([
			['run.failed', 'run-1'],
			['run.completed', 'run-2'],
		]);
		expect(ofType(events, 'run.failed')[0]).toMatchObject({ error: 'cancelled', handedOff: true });
		expect(
			ofType(events, 'background.updated')
				.filter(({ runId }) => runId === 'run-1')
				.at(-1),
		).toMatchObject({ tasks: [], handedOff: true });
		expect(
			ofType(events, 'background.updated')
				.filter(({ runId, tasks }) => runId === 'run-2' && tasks.length > 0)[0]
				?.tasks.map(({ taskId }) => taskId),
		).toEqual(['biv864hkk']);
		const turns = events.filter(({ type }) => type.startsWith('turn.'));
		expect(turns).toEqual([
			{ type: 'turn.answered', runId: 'run-2' },
			{ type: 'turn.answered', runId: 'run-2' },
		]);
		expect(events.findIndex(({ type }) => type.startsWith('turn.'))).toBeGreaterThan(
			events.findIndex((event) => event.type === 'run.started' && event.runId === 'run-2'),
		);
	});

	it('steers a run whose access level changes by restarting Claude Code, the only way to apply it', async () => {
		const script = recordedScript('readAndBash');
		const { session, claude, events } = harness(
			[
				[initOf(script), 'wait-for-interrupt'],
				[initOf(script), recordedSuccess(script)],
			],
			{
				onEvent: (event, current) => {
					if (event.type === 'run.started' && event.runId === 'run-1') {
						setTimeout(
							() => void current.sendPrompt('Go', 'run-2', profile('agent', 'full'), ...STEER),
						);
					}
				},
			},
		);

		await session.sendPrompt('Hello', 'run-1', profile());
		await vi.waitFor(() => expect(ofType(events, 'run.completed')).toHaveLength(1));

		expect(claude.runs).toHaveLength(2);
		expect(claude.runs[0]?.closed).toBe(true);
		await expect(claude.runs[1]?.prompt).resolves.toBe('Go');
		expect(ofType(events, 'run.failed')).toEqual([
			expect.objectContaining({ runId: 'run-1', error: 'cancelled' }),
		]);
	});

	it.each<[string, (current: ClaudeSession) => Promise<void>]>([
		['access level', (current) => current.sendPrompt('Go', 'run-2', profile('agent', 'full'))],
		[
			'skills',
			(current) => current.sendPrompt('Go', 'run-2', profile(), undefined, undefined, ['adr']),
		],
		[
			'theme',
			(current) =>
				current.sendPrompt(
					'Go',
					'run-2',
					profile(),
					undefined,
					undefined,
					undefined,
					undefined,
					'light',
				),
		],
	])(
		'restarts Claude Code for a prompt that changes the %s of a run waiting on background work',
		async (_, sendGo) => {
			const script = recordedScript('backgroundCommand');
			const firstIdle = script.findIndex(
				(step) =>
					typeof step !== 'string' &&
					'type' in step &&
					step.type === 'system' &&
					step.subtype === 'session_state_changed' &&
					step.state === 'idle',
			);
			let next: Promise<void> | null = null;
			const { session, claude, events } = harness(
				[
					[...script.slice(0, firstIdle + 1), 'wait-for-interrupt'],
					[initOf(script), recordedSuccess(script)],
				],
				{
					onEvent: (event, current) => {
						if (event.type === 'background.updated' && event.waiting && !next) {
							next = sendGo(current);
						}
					},
				},
			);

			await session.sendPrompt('Run a command in the background', 'run-1', profile());
			await next;

			expect(claude.runs).toHaveLength(2);
			expect(claude.runs[0]?.closed).toBe(true);
			await expect(claude.runs[1]?.prompt).resolves.toBe('Go');
			expect(
				events
					.filter((event) => event.type === 'run.failed' || event.type === 'run.completed')
					.map((event) => [event.type, event.runId]),
			).toEqual([
				['run.failed', 'run-1'],
				['run.completed', 'run-2'],
			]);
		},
	);

	it('stops a background agent with the run when the user cancels while it runs', async () => {
		const script = recordedScript('backgroundAgent');
		const firstResult = script.findIndex(
			(step) => typeof step !== 'string' && 'type' in step && step.type === 'result',
		);
		const { session, claude, events } = harness(
			[[...script.slice(0, firstResult + 1), 'wait-for-interrupt']],
			{
				onEvent: (event, current) => {
					if (event.type === 'assistant.message' && event.text === 'launched') {
						setTimeout(() => void current.cancel('run-1'));
					}
				},
			},
		);

		await session.sendPrompt('Launch a background agent', 'run-1', profile());

		expect(claude.runs[0]?.interrupted).toBe(true);
		expect(claude.runs[0]?.closed).toBe(true);
		expect(ofType(events, 'tool.failed')).toEqual([
			expect.objectContaining({
				toolCallId: BACKGROUND_AGENT,
				error: 'Background agent stopped when the run ended.',
			}),
		]);
		expect(events.at(-1)).toEqual(
			expect.objectContaining({ type: 'run.failed', runId: 'run-1', error: 'cancelled' }),
		);
	});

	it('keeps the interrupt notice Claude Code writes into a cut-short tool out of the transcript', async () => {
		const script = recordedScript('readAndBash');
		const bashUse = script.findIndex(
			(step) =>
				typeof step !== 'string' &&
				'type' in step &&
				step.type === 'assistant' &&
				JSON.stringify(step.message).includes('"name":"Bash"'),
		);
		const rejection: SDKMessage = {
			type: 'user',
			message: {
				role: 'user',
				content: [
					{
						type: 'tool_result',
						tool_use_id: 'toolu_01WHm75S8zyxVUdsbFCJdVPk',
						is_error: true,
						content: "The user doesn't want to proceed with this tool use.",
					},
				],
			},
			parent_tool_use_id: null,
			session_id: READ_AND_BASH_SESSION,
			uuid: '0b5f2a1e-6c5d-4f7e-9a51-3d2c1b0a9f8e',
		};
		const { session, events } = harness(
			[[...script.slice(0, bashUse + 1), 'wait-for-interrupt', rejection]],
			{
				onEvent: (event, current) => {
					if (event.type === 'tool.started' && event.name === 'Bash') void current.cancel('run-1');
				},
			},
		);

		await session.sendPrompt('Run echo hi', 'run-1', profile());

		expect(ofType(events, 'tool.failed')).toEqual([]);
		expect(events.at(-1)).toEqual({
			type: 'run.failed',
			runId: 'run-1',
			error: 'cancelled',
			providerCursor: '0b5f2a1e-6c5d-4f7e-9a51-3d2c1b0a9f8e',
		});
	});

	it('holds the run from the moment it is sent, so a second prompt or a quick cancel lands', async () => {
		const { session, events } = harness([recordedScript('readAndBash')]);

		const running = session.sendPrompt('Hello', 'run-1', profile());
		const overlapping = session.sendPrompt('Another', 'run-2', profile());
		await session.cancel('run-1');
		await running;

		await expect(overlapping).rejects.toThrow('RUN_ACTIVE: run-1 is still running');
		expect(ofType(events, 'run.completed')).toEqual([]);
		expect(events.at(-1)).toMatchObject({ type: 'run.failed', runId: 'run-1', error: 'cancelled' });
	});

	it('fails the run when Claude Code is not installed', async () => {
		const { session, claude, events } = harness([], { executable: null });

		await session.sendPrompt('Hello', 'run-1', profile());

		expect(events).toEqual([
			{ type: 'run.started', runId: 'run-1', sessionId: 'session-1' },
			{
				type: 'run.failed',
				runId: 'run-1',
				error: 'Claude Code is not installed. Install it from Settings, then try again.',
			},
		]);
		expect(claude.runs).toEqual([]);
	});

	it.each([
		[
			'Invalid API key · Please run /login',
			'Claude Code is not signed in. Run `claude auth login` in a terminal, then try again.',
			{ kind: 'sign-in' },
		],
		['API Error: 529 Overloaded', 'API Error: 529 Overloaded', { kind: 'overloaded', status: 529 }],
	])('fails a turn Claude Code ended with "%s"', async (reason, error, reported) => {
		const script = recordedScript('ask');
		const failure: SDKResultSuccess = {
			...recordedSuccess(script),
			is_error: true,
			result: reason,
		};
		const { session, events } = harness([[initOf(script), failure]]);

		await session.sendPrompt('Hello', 'run-1', profile());

		expect(events.at(-1)).toEqual({
			type: 'run.failed',
			runId: 'run-1',
			error,
			failure: reported,
		});
	});

	it('fails a turn that ends without a result', async () => {
		const script = recordedScript('ask');
		const { session, events } = harness([[initOf(script)]]);

		await session.sendPrompt('Hello', 'run-1', profile());

		expect(events.at(-1)).toEqual({
			type: 'run.failed',
			runId: 'run-1',
			error: 'Claude Code stopped without finishing the turn.',
			failure: { kind: 'unknown' },
		});
	});
});

describe('claudeEnvironment', () => {
	const BOOTSTRAP = {
		ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
		ANTHROPIC_AUTH_TOKEN: 'bootstrap-key',
		ANTHROPIC_MODEL: 'deepseek-v4-pro',
		ANTHROPIC_DEFAULT_OPUS_MODEL: 'deepseek-v4-pro',
		ANTHROPIC_DEFAULT_SONNET_MODEL: 'deepseek-v4-pro',
		ANTHROPIC_DEFAULT_HAIKU_MODEL: 'deepseek-v4-pro',
		CLAUDE_CODE_SUBAGENT_MODEL: 'deepseek-flash',
		CLAUDE_CODE_EFFORT_LEVEL: 'max',
	} as const;

	function withBootstrap(run: () => void): void {
		const saved = new Map(Object.keys(BOOTSTRAP).map((name) => [name, process.env[name]] as const));
		Object.assign(process.env, BOOTSTRAP);
		try {
			run();
		} finally {
			for (const [name, value] of saved) {
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
			}
		}
	}

	it('strips the bootstrap provider variables from a Claude run', () => {
		withBootstrap(() => {
			const env = claudeEnvironment();
			for (const name of Object.keys(BOOTSTRAP)) expect(env[name]).toBeUndefined();
			expect(env['PATH']).toBe(process.env['PATH']);
		});
	});

	it('applies the selected provider after stripping', () => {
		withBootstrap(() => {
			const env = claudeEnvironment({
				ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
				ANTHROPIC_AUTH_TOKEN: 'selected-key',
				ANTHROPIC_MODEL: 'deepseek-flash',
				ANTHROPIC_DEFAULT_OPUS_MODEL: 'deepseek-flash',
				ANTHROPIC_DEFAULT_SONNET_MODEL: 'deepseek-flash',
				ANTHROPIC_DEFAULT_HAIKU_MODEL: 'deepseek-flash',
				CLAUDE_CODE_SUBAGENT_MODEL: 'deepseek-flash',
			});
			expect(env['ANTHROPIC_AUTH_TOKEN']).toBe('selected-key');
			expect(env['ANTHROPIC_MODEL']).toBe('deepseek-flash');
			expect(env['CLAUDE_CODE_SUBAGENT_MODEL']).toBe('deepseek-flash');
		});
	});
});
