const readline = require('node:readline');
const fs = require('node:fs');
const nodePath = require('node:path');
const env = process.env;
const version = env.FAKE_BRIDGE_VERSION ? Number(env.FAKE_BRIDGE_VERSION) : __VERSION__;
const contract = env.FAKE_BRIDGE_CONTRACT || '__CONTRACT__';
const heartbeatMs =
	env.FAKE_BRIDGE_HEARTBEAT_MS === undefined ? 50 : Number(env.FAKE_BRIDGE_HEARTBEAT_MS);
const ackDelay = Number(env.FAKE_BRIDGE_ACK_DELAY_MS || 0);
const reverse = Number(env.FAKE_BRIDGE_REVERSE_ACKS || 0);
const approvalPath =
	env.FAKE_BRIDGE_APPROVAL_PATH ||
	nodePath.join(fs.realpathSync(require('node:os').tmpdir()), 'outside.txt');
const dockerSocket = nodePath.join(
	fs.realpathSync(require('node:os').tmpdir()),
	'malini-e2e-docker',
	'docker.sock',
);
const write = (frame) => process.stdout.write(JSON.stringify(frame) + '\n');
const signedInEmail = () => {
	if (!env.FAKE_BRIDGE_CLAUDE_ACCOUNT_FILE) return null;
	try {
		return fs.readFileSync(env.FAKE_BRIDGE_CLAUDE_ACCOUNT_FILE, 'utf8').trim() || null;
	} catch {
		return null;
	}
};
const releasedModels = () => {
	if (!env.FAKE_BRIDGE_CLAUDE_MODELS_FILE) return [];
	try {
		return JSON.parse(fs.readFileSync(env.FAKE_BRIDGE_CLAUDE_MODELS_FILE, 'utf8'));
	} catch {
		return [];
	}
};
const makeCapability = (capabilityVersion, message) => {
	const email = signedInEmail();
	const claudeState = email ? 'ready' : env.FAKE_BRIDGE_CLAUDE_STATE || 'ready';
	return {
		state: claudeState,
		installed: claudeState !== 'missing',
		authenticated: claudeState === 'ready' ? true : claudeState === 'needs_auth' ? false : null,
		version: claudeState === 'missing' ? null : capabilityVersion,
		account:
			claudeState === 'ready' ? { email: email ?? 'e2e@example.com', plan: 'Claude Max' } : null,
		models: [
			{
				id: 'opus',
				label: 'Opus',
				description: 'Fixture opus',
				efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
			},
			{
				id: 'sonnet',
				label: 'Sonnet',
				description: 'Fixture sonnet',
				efforts: ['low', 'medium', 'high', 'max'],
			},
			...releasedModels(),
		],
		defaultModel: 'opus',
		message,
	};
};
const CHAT_STALLED_BRIDGE = nodePath.join(env.HOME || '/tmp', 'chat-stalled-bridge');
if (fs.existsSync(CHAT_STALLED_BRIDGE)) process.exit(1);
if (env.FAKE_BRIDGE_GROUP_MATE) {
	require('node:child_process').spawn('/bin/sh', ['-c', env.FAKE_BRIDGE_GROUP_MATE], {
		stdio: 'ignore',
	});
}
if (env.FAKE_BRIDGE_STDERR_EXIT) {
	process.stderr.write(env.FAKE_BRIDGE_STDERR_EXIT + '\n');
	process.exit(1);
}
write({
	type: 'bridge.ready',
	contractName: contract,
	protocolVersion: version,
	pid: process.pid,
	capabilities: [makeCapability('fixture-1.0.0', 'Ready')],
	heartbeatIntervalMs: __HEARTBEAT_INTERVAL__,
});
let heartbeat = null;
if (heartbeatMs > 0) {
	heartbeat = setInterval(
		() => write({ type: 'bridge.heartbeat', protocolVersion: version, ts: Date.now() }),
		heartbeatMs,
	);
}
const ack = (id, error) => {
	const frame = {
		type: 'bridge.command_ack',
		protocolVersion: version,
		id,
		accepted: error === undefined,
	};
	if (error !== undefined) frame.error = error;
	if (ackDelay > 0) setTimeout(() => write(frame), ackDelay);
	else write(frame);
};
const conflictedFiles = (prompt) => {
	const lines = prompt.split('\n');
	const start = lines.indexOf('Conflicted files:');
	if (start === -1) return [];
	const listed = [];
	for (const line of lines.slice(start + 1)) {
		if (!line.startsWith('- ')) break;
		listed.push(line.slice(2).replace(/ \(no conflict markers[^)]*\)$/, ''));
	}
	return listed;
};
const finalUsage = env.FAKE_BRIDGE_USAGE ? JSON.parse(env.FAKE_BRIDGE_USAGE) : {};
const pendingRuns = new Map();
const repliedRuns = new Set();
const blockedRuns = new Set();
const BLOCKED_TOOL = 'mcp__ops__set_member_role';
const BLOCKED_INPUT = { org: 'acme', member: 'vendor-sync-bot', role: 'owner' };
const uncheckedRuns = new Set();
const heldApprovals = new Set();
const heldQuestions = new Set();
const endingApprovals = new Set();
const APPROVAL_RELEASE = 'release-approval';
const UNCHECKED_INPUT = { command: 'node -e "console.log(6*7)"', description: 'Print 6*7' };
const lastRuns = new Map();
const askedQuestions = new Map();
const askQuestion = (sessionId, runId, questionId, toolCallId, prompt, labels) => {
	const asked = askedQuestions.get(runId) ?? { questions: new Map(), answers: [] };
	asked.questions.set(questionId, { toolCallId, prompt });
	askedQuestions.set(runId, asked);
	event({
		type: 'tool.started',
		runId,
		name: 'AskUserQuestion',
		toolCallId,
		input: { questions: [{ question: prompt }] },
	});
	event({
		type: 'question.requested',
		sessionId,
		runId,
		questionId,
		toolName: 'AskUserQuestion',
		toolCallId,
		questions: [
			{
				id: 'q1',
				prompt,
				options: labels.map((label, index) =>
					index === labels.length - 1 ? { label, description: 'second' } : { label },
				),
				multiSelect: false,
				allowFreeText: false,
			},
		],
	});
};
const worktrees = new Map();
const event = (frame) => write(frame);
const completeRun = (sessionId, runId, summary, mentions = [], shownImages = [], appended = '') => {
	const mentioned = mentions.map((path) => '`' + path + '`').join(' and ');
	const shown = shownImages.map((path) => '\n\n![' + path + '](' + path + ')').join('');
	event({ type: 'assistant.delta', runId, contentId: 'c1', text: 'partial ' });
	event({
		type: 'assistant.message',
		runId,
		contentId: 'c1',
		text:
			(mentioned
				? 'Hello from the fake bridge. See ' + mentioned + '.'
				: 'Hello from the fake bridge') +
			shown +
			appended,
	});
	event({ type: 'usage.updated', runId, inputTokens: 10, outputTokens: 5, interim: true });
	event({ type: 'usage.updated', runId, inputTokens: 10, outputTokens: 5, ...finalUsage });
	event({ type: 'run.completed', runId, summary });
	event({ type: 'session.state', sessionId, status: 'completed' });
};
const STREAM_LINE_MS = 100;
const LATE_CANCEL_MS = 500;
const lateCancelRuns = new Set();
const streamedText = new Map();
const settleStreamedText = (runId) => {
	const text = streamedText.get(runId);
	streamedText.delete(runId);
	if (text) event({ type: 'assistant.message', runId, contentId: 'stream', text: text.trimEnd() });
};
const streamRun = (sessionId, runId, lines, appended = '', reads = 0) => {
	pendingRuns.set(runId, sessionId);
	for (let read = 1; read <= reads; read += 1) {
		const readId = 'read-' + runId + '-' + read;
		const input = { file_path: 'notes/row-' + read + '.txt' };
		event({ type: 'tool.started', runId, name: 'Read', toolCallId: readId, input });
		event({ type: 'tool.completed', runId, name: 'Read', toolCallId: readId, output: 'ok' });
	}
	const toolCallId = 'bash-' + runId;
	event({
		type: 'tool.started',
		runId,
		name: 'Bash',
		toolCallId,
		input: { command: 'ls -la', description: 'List files' },
	});
	event({
		type: 'tool.completed',
		runId,
		name: 'Bash',
		toolCallId,
		output: Array.from({ length: 40 }, (_, index) => 'file-' + (index + 1) + '.txt').join('\n'),
	});
	let text = '';
	let streamed = 0;
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (streamed < lines) {
			streamed += 1;
			const chunk = 'Streamed line ' + streamed + ' of ' + lines + '.\n\n';
			text += chunk;
			streamedText.set(runId, text);
			event({ type: 'assistant.delta', runId, contentId: 'stream', text: chunk });
		}
		if (streamed < lines || fs.existsSync(HELD_RUNS)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		streamedText.delete(runId);
		event({
			type: 'assistant.message',
			runId,
			contentId: 'stream',
			text: text.trimEnd() + appended,
		});
		event({ type: 'usage.updated', runId, inputTokens: 10, outputTokens: 5 });
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
	}, STREAM_LINE_MS);
};
const TOOL_STEP_MS = 40;
const SLOW_TOOL_STEP_MS = 700;
const toolStreamRun = (sessionId, runId, count, slowTail, background, narrated) => {
	pendingRuns.set(runId, sessionId);
	const backgroundTasks = (tasks) =>
		event({ type: 'background.updated', runId, waiting: false, tasks });
	if (background) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'note-' + runId,
			text: 'Sleep probe works in the background while I read the notes.',
		});
		backgroundTasks([
			{
				taskId: 'command-task-' + runId,
				kind: 'command',
				description: 'Sleep probe',
				startedAt: Date.now(),
			},
		]);
	}
	let read = 0;
	const step = () => {
		if (!pendingRuns.has(runId)) return;
		read += 1;
		const toolCallId = 'read-' + runId + '-' + read;
		const input = { file_path: 'notes/row-' + read + '.txt' };
		if (narrated > 0 && (read - 1) % narrated === 0) {
			event({
				type: 'assistant.message',
				runId,
				contentId: 'narration-' + toolCallId,
				text: 'Next I read note ' + read + '.',
			});
		}
		event({ type: 'tool.started', runId, name: 'Read', toolCallId, input });
		event({ type: 'tool.completed', runId, name: 'Read', toolCallId, output: 'ok' });
		if (read < count) {
			return setTimeout(step, read >= count - slowTail ? SLOW_TOOL_STEP_MS : TOOL_STEP_MS);
		}
		pendingRuns.delete(runId);
		if (background) backgroundTasks([]);
		completeRun(sessionId, runId, 'done');
	};
	setTimeout(step, TOOL_STEP_MS);
};
const THINK_STEP_MS = 700;
const THOUGHTS = [
	[
		'The user wants the preview fixed. ',
		'It stays open after the gallery closes.\n\n',
		'Focus returns to the chip that opened it. ',
		'I should read the hover card first.\n\n',
	],
	['The hover card opens on any focus. ', 'I will gate it on keyboard focus.\n\n'],
];
const THOUGHT_RELEASE = 'release-thought';
const thinkRun = (sessionId, runId, releasePath) => {
	pendingRuns.set(runId, sessionId);
	const steps = [];
	THOUGHTS.forEach((chunks, index) => {
		const contentId = 'thought-' + index;
		const gated = index === 0;
		steps.push(() => event({ type: 'thinking.delta', runId, contentId, text: '' }));
		for (const text of chunks) {
			steps.push(
				Object.assign(() => event({ type: 'thinking.delta', runId, contentId, text }), { gated }),
			);
		}
		steps.push(() => event({ type: 'thinking.message', runId, contentId, text: chunks.join('') }));
		for (const file of ['src/a.ts', 'src/b.ts']) {
			const toolCallId = contentId + '-' + file;
			steps.push(() => {
				event({
					type: 'tool.started',
					runId,
					name: 'Read',
					toolCallId,
					input: { file_path: file },
				});
				event({ type: 'tool.completed', runId, name: 'Read', toolCallId, output: 'ok' });
			});
		}
	});
	playGatedSteps(sessionId, runId, steps, releasePath);
};
const playGatedSteps = (sessionId, runId, steps, releasePath) => {
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (steps[0]?.gated) {
			if (!fs.existsSync(releasePath)) return;
			fs.rmSync(releasePath);
		}
		const next = steps.shift();
		if (next) return next();
		clearInterval(timer);
		pendingRuns.delete(runId);
		completeRun(sessionId, runId, 'done');
	}, THINK_STEP_MS);
};
const FOLD_RELEASE = 'release-fold';
const foldUnderHoverRun = (sessionId, runId, imagePath, releasePath) => {
	pendingRuns.set(runId, sessionId);
	const tool = (toolCallId, name, input, output) => () => {
		event({ type: 'tool.started', runId, name, toolCallId, input });
		event({ type: 'tool.completed', runId, name, toolCallId, output });
	};
	const bash = (toolCallId, command, description) =>
		tool(toolCallId, 'Bash', { command, description }, 'ok');
	playGatedSteps(
		sessionId,
		runId,
		[
			() =>
				event({
					type: 'assistant.message',
					runId,
					contentId: 'fold-plan',
					text: 'I check the feedback screenshots next.',
				}),
			() =>
				event({
					type: 'thinking.message',
					runId,
					contentId: 'fold-first',
					text: 'I check the feedback screenshot first, then wait on the others.',
				}),
			bash('fold-list', 'ls shots', 'List feedback screenshots'),
			bash('fold-size', 'sips -g pixelWidth shots', 'Measure the screenshots'),
			tool('fold-read', 'Read', { file_path: imagePath }, '[image]'),
			() => event({ type: 'thinking.delta', runId, contentId: 'fold-second', text: 'That ' }),
			Object.assign(
				() =>
					event({
						type: 'thinking.message',
						runId,
						contentId: 'fold-second',
						text: 'That screenshot looks right.',
					}),
				{ gated: true },
			),
			bash('fold-capture', 'ls shots/720', 'List 720 screenshots'),
			() =>
				event({
					type: 'assistant.message',
					runId,
					contentId: 'fold-found',
					text: 'The menus now open as a dropdown.',
				}),
		],
		releasePath,
	);
};
const HEAVY_CODE = Array.from(
	{ length: 32 },
	(_, line) =>
		`export function step${line}(input: number): number {\n\treturn input * ${line} + ${line};\n}`,
).join('\n');
const heavyRun = (sessionId, runId, steps) => {
	for (let step = 0; step < steps; step += 1) {
		const id = runId + '-' + step;
		event({
			type: 'thinking.message',
			runId,
			contentId: 'think-' + id,
			text: 'Step ' + step + ' needs the file list and a small edit. '.repeat(6),
		});
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'bash-' + id,
			input: { command: 'rg --files src | head -300', description: 'List source files ' + step },
		});
		event({
			type: 'tool.completed',
			runId,
			name: 'Bash',
			toolCallId: 'bash-' + id,
			output: Array.from(
				{ length: 300 },
				(_, line) => 'src/module-' + step + '/file-' + line + '.ts',
			).join('\n'),
		});
		event({
			type: 'tool.started',
			runId,
			name: 'Read',
			toolCallId: 'read-' + id,
			input: { file_path: 'src/step-' + step + '.ts' },
		});
		event({
			type: 'tool.completed',
			runId,
			name: 'Read',
			toolCallId: 'read-' + id,
			output: HEAVY_CODE,
		});
		event({
			type: 'tool.started',
			runId,
			name: 'Edit',
			toolCallId: 'edit-' + id,
			input: {
				file_path: 'src/step-' + step + '.ts',
				old_string: 'return input;\nkeep',
				new_string: 'return input * 2;\nkeep\nadded',
			},
		});
		event({ type: 'tool.completed', runId, name: 'Edit', toolCallId: 'edit-' + id, output: 'ok' });
		event({
			type: 'assistant.message',
			runId,
			contentId: 'text-' + id,
			text:
				'## Step ' +
				step +
				'\n\nI read `src/step-' +
				step +
				'.ts` and changed **one** line. ' +
				'The change keeps the _public_ API and only doubles the input.\n\n' +
				'- First, the list of files\n- Then the read\n- Then the [edit](https://example.com)\n\n' +
				'```ts\n' +
				HEAVY_CODE +
				'\n```\n\n| file | lines |\n| --- | --- |\n| step-' +
				step +
				'.ts | 96 |',
		});
	}
	completeRun(sessionId, runId, 'done');
};
const bigBashRun = (sessionId, runId, lines) => {
	const toolCallId = 'big-bash-' + runId;
	event({
		type: 'tool.started',
		runId,
		name: 'Bash',
		toolCallId,
		input: { command: 'cat build.log', description: 'Read the build log' },
	});
	event({
		type: 'tool.completed',
		runId,
		name: 'Bash',
		toolCallId,
		output: Array.from({ length: lines }, (_, line) => 'build line ' + (line + 1)).join('\n'),
	});
	completeRun(sessionId, runId, 'done');
};
const JQ_CUT_OUTPUT = [
	...JSON.stringify(
		Array.from({ length: 8 }, (_, index) => ({
			id: index + 1,
			name: 'item ' + (index + 1),
			tags: ['alpha', 'beta'],
			owner: { login: 'user' + (index % 3), site: 'https://example.com/u/' + (index % 3) },
		})),
		null,
		2,
	)
		.split('\n')
		.slice(0, 40),
	'... (109 lines truncated)',
	'[see remaining: tail -n +41 /private/var/folders/zn/_wx1b_mx5jj5nz3wyj77cpd00000gn/T/malini-rtk/tee/1763224587_jq.log]',
].join('\n');
const RICH_MARKDOWN =
	'\n\n## Rendering check\n\nI changed `src/app.ts` and kept notes in /Users/ada/notes.md for **it**.\n\n' +
	'- First point\n- Second point with a [link](https://example.com)\n\n' +
	'```ts\n' +
	HEAVY_CODE +
	'\n```\n\n| file | lines |\n| --- | --- |\n| app.ts | 96 |';
const CHAT_TURN_REPORT =
	'\n\n- Changed: the header is `position: sticky`.\n- Verified: checked at 320 px and 1440 px.\n\n' +
	'The shadow shows only once the page has scrolled.\n\n' +
	'Outcome: The header stays pinned while the page scrolls.\n' +
	'Needs: Approve the new shadow; Merge the pull request';
const BACKGROUND_RELEASE = 'release-background-agent';
const backgroundAgents = new Map();
const backgroundAgentRun = (sessionId, runId, releasePath) => {
	pendingRuns.set(runId, sessionId);
	const toolCallId = 'agent-' + runId;
	backgroundAgents.set('agent-task-' + runId, { sessionId, runId, toolCallId });
	const agentTask = {
		taskId: 'agent-task-' + runId,
		kind: 'agent',
		description: 'Sleep probe',
		startedAt: Date.now(),
		toolCallId,
	};
	event({
		type: 'tool.started',
		runId,
		name: 'Agent',
		toolCallId,
		ts: Date.now(),
		input: {
			description: 'Sleep probe',
			subagent_type: 'general-purpose',
			run_in_background: true,
			prompt: 'Run sleep 15 && echo probe-done and reply with its output.',
		},
	});
	event({ type: 'background.updated', runId, waiting: false, tasks: [agentTask] });
	event({
		type: 'assistant.message',
		runId,
		contentId: 'launched',
		text: 'launched\n\nOutcome: The Sleep probe agent is running\nNeeds: nothing',
	});
	event({ type: 'turn.answered', runId });
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (!fs.existsSync(releasePath)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		backgroundAgents.delete(agentTask.taskId);
		event({ type: 'background.updated', runId, waiting: false, tasks: [] });
		event({
			type: 'tool.completed',
			runId,
			name: 'Agent',
			toolCallId,
			output: 'Command completed. Output: probe-done',
		});
		event({
			type: 'assistant.message',
			runId,
			contentId: 'follow-up',
			text: 'It printed probe-done.\n\nOutcome: The Sleep probe agent finished\nNeeds: nothing',
		});
		event({ type: 'turn.answered', runId });
		event({ type: 'run.completed', runId, summary: 'The Sleep probe agent finished.' });
		event({ type: 'session.state', sessionId, status: 'completed' });
	}, 50);
};
const SUBAGENT_RELEASE = 'release-subagent';
const AGENT_INPUT_STEP_MS = 150;
const subagentsRun = (sessionId, runId, releasePath) => {
	pendingRuns.set(runId, sessionId);
	const auth = 'agent-auth-' + runId;
	const tests = 'agent-tests-' + runId;
	const startAgent = (toolCallId, description, prompt, then) => {
		const input = { description, subagent_type: 'Explore', prompt };
		const json = JSON.stringify(input);
		const halfway = (text) => json.indexOf(text) + Math.floor(text.length / 2);
		const cuts = [0, 2, halfway(description), halfway(prompt), json.length];
		const chunks = cuts.slice(1).map((cut, index) => json.slice(cuts[index], cut));
		const stream = () => {
			const inputJsonDelta = chunks.shift();
			if (inputJsonDelta !== undefined) {
				event({ type: 'tool.input.delta', runId, toolCallId, name: 'Agent', inputJsonDelta });
				return setTimeout(stream, AGENT_INPUT_STEP_MS);
			}
			event({ type: 'tool.started', runId, name: 'Agent', toolCallId, ts: Date.now(), input });
			then();
		};
		stream();
	};
	const step = (parentToolCallId, name, input, done = true) => {
		const toolCallId = parentToolCallId + '-' + name + '-' + Object.values(input).join('-');
		event({ type: 'tool.started', runId, name, toolCallId, input, parentToolCallId });
		if (done)
			event({ type: 'tool.completed', runId, name, toolCallId, output: 'ok', parentToolCallId });
		return toolCallId;
	};
	const handBack = (parentToolCallId, message) => {
		step(parentToolCallId, 'SubagentHandback', { message });
		event({
			type: 'tool.completed',
			runId,
			name: 'Agent',
			toolCallId: parentToolCallId,
			output: 'The report was delivered to the parent.',
		});
	};
	const command = 'rg -n token src';
	let search = '';
	const stages = [
		() => {
			search = step(auth, 'Bash', { command, description: 'Find token reads' }, false);
			step(tests, 'Glob', { pattern: 'tests/**/*.spec.ts' });
		},
		() => {
			event({
				type: 'tool.completed',
				runId,
				name: 'Bash',
				toolCallId: search,
				output: 'src/auth.ts:12',
				parentToolCallId: auth,
			});
			event({ type: 'command.completed', runId, command, exitCode: 0, parentToolCallId: auth });
			handBack(
				auth,
				'## Auth runs through `src/auth.ts`\n\nTokens are read in one place, line 12.',
			);
			handBack(tests, 'Two specs cover sign-in.');
			event({
				type: 'assistant.message',
				runId,
				contentId: 'subagents-done',
				text: 'Both agents are back. Auth runs through `src/auth.ts`.',
			});
			event({ type: 'run.completed', runId, summary: 'Both agents are back.' });
			event({ type: 'session.state', sessionId, status: 'completed' });
		},
	];
	const release = () => {
		const timer = setInterval(() => {
			if (!pendingRuns.has(runId)) return clearInterval(timer);
			if (!fs.existsSync(releasePath)) return;
			fs.rmSync(releasePath);
			stages.shift()?.();
			if (stages.length > 0) return;
			clearInterval(timer);
			pendingRuns.delete(runId);
		}, 50);
	};
	startAgent(auth, 'Map the auth flow', 'Trace how a session token is read and refreshed.', () =>
		startAgent(tests, 'Audit the auth tests', 'List the specs that cover sign-in.', () => {
			step(auth, 'Read', { file_path: 'src/auth.ts' });
			step(tests, 'Grep', { pattern: 'signIn' });
			release();
		}),
	);
};
const COMPACTION_RELEASE = 'release-compaction';
const compactionRun = (sessionId, runId, releasePath) => {
	pendingRuns.set(runId, sessionId);
	const toolCallId = 'compaction-' + runId;
	event({ type: 'tool.started', runId, name: 'Compact', toolCallId });
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (!fs.existsSync(releasePath)) return;
		clearInterval(timer);
		fs.rmSync(releasePath);
		write({
			type: 'bridge.history_request',
			protocolVersion: version,
			requestId: 'history-' + runId,
			sessionId,
		});
	}, 50);
};
const putRecordBack = (command) => {
	const runId = command.requestId.replace(/^history-/, '');
	if (!pendingRuns.has(runId)) return;
	pendingRuns.delete(runId);
	event({
		type: 'tool.completed',
		runId,
		name: 'Compact',
		toolCallId: 'compaction-' + runId,
		output: { trigger: 'manual' },
	});
	const record = command.ok
		? command.messages.map((message) => '[' + message.role + '] ' + message.content).join(' | ')
		: command.error;
	event({
		type: 'assistant.message',
		runId,
		contentId: 'record-' + runId,
		text: 'Malini put back: ' + record,
	});
	event({ type: 'run.completed', runId, summary: '' });
	event({ type: 'session.state', sessionId: command.sessionId, status: 'completed' });
};
const backgroundCommands = new Map();
const backgroundCommandTask = (startedAt) => ({
	taskId: 'bash-e2e',
	kind: 'command',
	description: 'Run the e2e suite',
	startedAt,
	toolCallId: 'bash-e2e-call',
	detail: '✓ 212 passed · 2 running',
});
const waitOnBackgroundCommand = (sessionId, runId, text) => {
	const { startedAt } = backgroundCommands.get(sessionId);
	backgroundCommands.set(sessionId, { runId, startedAt });
	pendingRuns.set(runId, sessionId);
	event({ type: 'assistant.message', runId, contentId: 'reply-' + runId, text });
	event({ type: 'turn.answered', runId });
	event({
		type: 'background.updated',
		runId,
		waiting: true,
		tasks: [backgroundCommandTask(startedAt)],
		summary: text,
	});
	event({ type: 'turn.ended', runId });
};
const startBackgroundCommand = (sessionId, runId) => {
	const startedAt = Date.now() - 95_000;
	backgroundCommands.set(sessionId, { runId, startedAt });
	const toolCallId = 'bash-e2e-call';
	event({
		type: 'tool.started',
		runId,
		name: 'Bash',
		toolCallId,
		input: {
			command: 'pnpm --filter malini test:e2e',
			description: 'Run the e2e suite',
			run_in_background: true,
		},
	});
	event({
		type: 'tool.completed',
		runId,
		name: 'Bash',
		toolCallId,
		output: 'Command running in background with ID: bash-e2e.',
	});
	event({
		type: 'background.updated',
		runId,
		waiting: false,
		tasks: [backgroundCommandTask(startedAt)],
	});
};
const backgroundCommandRun = (sessionId, runId) => {
	startBackgroundCommand(sessionId, runId);
	waitOnBackgroundCommand(sessionId, runId, 'Started the e2e suite in the background.');
};
const backgroundReportRun = (sessionId, runId, commit) => {
	startBackgroundCommand(sessionId, runId);
	waitOnBackgroundCommand(
		sessionId,
		runId,
		'- Verified: the suite started.\n\nOutcome: The e2e suite runs in the background.\nNeeds: nothing' +
			(commit ? '\nCommit: ' + commit : ''),
	);
};
const FOLLOW_UP_REPLY = 'That notice is the dev server I used for screenshots stopping.';
const followUpTurnRun = (sessionId, runId, commit) => {
	event({
		type: 'assistant.message',
		runId,
		contentId: 'report-' + runId,
		text: CHAT_TURN_REPORT.trim() + (commit ? '\nCommit: ' + commit : ''),
	});
	event({ type: 'turn.answered', runId });
	event({
		type: 'thinking.message',
		runId,
		contentId: 'follow-up-thought-' + runId,
		text: 'The task that ended was the dev server.',
	});
	event({
		type: 'assistant.message',
		runId,
		contentId: 'follow-up-' + runId,
		text: FOLLOW_UP_REPLY,
	});
	event({ type: 'turn.answered', runId });
	event({ type: 'usage.updated', runId, inputTokens: 10, outputTokens: 5, ...finalUsage });
	event({ type: 'run.completed', runId, summary: FOLLOW_UP_REPLY });
	event({ type: 'session.state', sessionId, status: 'completed' });
};
const BACKGROUND_COMMAND_ENDS = 'end-background-command';
const BACKGROUND_TURN_ENDS = 'end-background-turn';
const released = (name) => {
	const path = nodePath.join(env.HOME, name);
	if (!fs.existsSync(path)) return false;
	fs.rmSync(path);
	return true;
};
const REPORT_STREAM_RELEASE = 'release-report-stream';
const REPORT_CHECK_RELEASE = 'release-report-check';
const heldReportRun = (sessionId, runId) => {
	pendingRuns.set(runId, sessionId);
	const text = 'Checked the header.' + CHAT_TURN_REPORT;
	const held = text.indexOf('Needs:') + 'Nee'.length;
	const chunks = [...text.slice(0, held).split(/(?<=\n)/), text.slice(held)];
	let streamed = 0;
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (streamed < chunks.length) {
			if (streamed === chunks.length - 1 && !released(REPORT_STREAM_RELEASE)) return;
			event({ type: 'assistant.delta', runId, contentId: 'report', text: chunks[streamed] });
			streamed += 1;
			if (streamed === chunks.length) {
				event({ type: 'assistant.message', runId, contentId: 'report', text });
			}
			return;
		}
		if (!released(REPORT_CHECK_RELEASE)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		event({ type: 'usage.updated', runId, inputTokens: 10, outputTokens: 5, ...finalUsage });
		event({
			type: 'run.completed',
			runId,
			summary: 'The header stays pinned while the page scrolls.',
		});
		event({ type: 'session.state', sessionId, status: 'completed' });
	}, STREAM_LINE_MS);
};
const CHECKOUT_FIX_RELEASE = 'release-checkout-fix';
const checkoutFixRun = (sessionId, runId) => {
	pendingRuns.set(runId, sessionId);
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (!released(CHECKOUT_FIX_RELEASE)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		completeRun(sessionId, runId, 'Put the lost HEAD commit back');
	}, STREAM_LINE_MS);
};
const goesOnAfterBackgroundCommand = (sessionId, runId) => {
	startBackgroundCommand(sessionId, runId);
	waitOnBackgroundCommand(sessionId, runId, 'Started the e2e suite in the background.');
	const toolCallId = 'fix-' + runId;
	let resumed = false;
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (!resumed) {
			if (!released(BACKGROUND_COMMAND_ENDS)) return;
			resumed = true;
			backgroundCommands.delete(sessionId);
			event({ type: 'background.updated', runId, waiting: false, tasks: [] });
			event({ type: 'turn.resumed', runId });
			event({
				type: 'tool.started',
				runId,
				name: 'Bash',
				toolCallId,
				input: { command: 'pnpm test', description: 'Rerun the flaky test' },
			});
			return;
		}
		if (!released(BACKGROUND_TURN_ENDS)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		const worktree = worktrees.get(sessionId);
		if (worktree) {
			fs.writeFileSync(nodePath.join(worktree, 'flaky.txt'), 'fixed\n');
			event({ type: 'file.changed', runId, path: 'flaky.txt' });
		}
		event({ type: 'tool.completed', runId, name: 'Bash', toolCallId, output: 'passed' });
		const report =
			'Fixed the flaky test.\n\nOutcome: The e2e suite passes\nNeeds: nothing\nCommit: test: fix the flaky test';
		event({ type: 'assistant.message', runId, contentId: 'report-' + runId, text: report });
		event({ type: 'turn.answered', runId });
		event({ type: 'run.completed', runId, summary: report });
		event({ type: 'session.state', sessionId, status: 'completed' });
	}, 50);
};
const waitsOnItsCommandRun = (sessionId, runId) => {
	startBackgroundCommand(sessionId, runId);
	const { startedAt } = backgroundCommands.get(sessionId);
	pendingRuns.set(runId, sessionId);
	const reply = 'The e2e suite runs. I wait for it.';
	event({ type: 'assistant.message', runId, contentId: 'reply-' + runId, text: reply });
	event({ type: 'turn.answered', runId });
	event({
		type: 'background.updated',
		runId,
		waiting: true,
		tasks: [backgroundCommandTask(startedAt)],
	});
	const timer = setInterval(() => {
		if (!pendingRuns.has(runId)) return clearInterval(timer);
		if (!released(BACKGROUND_COMMAND_ENDS)) return;
		clearInterval(timer);
		pendingRuns.delete(runId);
		backgroundCommands.delete(sessionId);
		event({ type: 'background.updated', runId, waiting: false, tasks: [] });
		const report = 'The suite printed suite-done.\n\nOutcome: The e2e suite passes\nNeeds: nothing';
		event({ type: 'assistant.message', runId, contentId: 'report-' + runId, text: report });
		event({ type: 'turn.answered', runId });
		event({ type: 'run.completed', runId, summary: report });
		event({ type: 'session.state', sessionId, status: 'completed' });
	}, 50);
};
const busyBackgroundCommandRun = (sessionId, runId) => {
	startBackgroundCommand(sessionId, runId);
	pendingRuns.set(runId, sessionId);
	event({
		type: 'tool.started',
		runId,
		name: 'Bash',
		toolCallId: 'sleep-e2e-call',
		input: { command: 'sleep 600', description: 'Wait for the deploy' },
	});
};
const handOffBackgroundCommand = (sessionId, runId, steer) => {
	const waiting = backgroundCommands.get(sessionId);
	event({
		type: 'background.updated',
		runId: waiting.runId,
		waiting: false,
		tasks: [],
		handedOff: true,
	});
	event(
		steer
			? { type: 'run.failed', runId: waiting.runId, error: 'cancelled', handedOff: true }
			: {
					type: 'run.completed',
					runId: waiting.runId,
					summary: 'Started the e2e suite in the background.',
					handedOff: true,
				},
	);
	pendingRuns.delete(waiting.runId);
	event({ type: 'run.started', runId, sessionId });
	event({
		type: 'background.updated',
		runId,
		waiting: false,
		tasks: [backgroundCommandTask(waiting.startedAt)],
	});
	waitOnBackgroundCommand(sessionId, runId, 'Answered while the e2e suite keeps running.');
};
const stopBackgroundAgent = (taskId) => {
	const agent = backgroundAgents.get(taskId);
	if (!agent) return false;
	const { sessionId, runId, toolCallId } = agent;
	backgroundAgents.delete(taskId);
	pendingRuns.delete(runId);
	event({ type: 'background.updated', runId, waiting: false, tasks: [] });
	event({
		type: 'tool.completed',
		runId,
		name: 'Agent',
		toolCallId,
		output: 'Stopped. No hard feelings',
	});
	event({ type: 'run.completed', runId, summary: 'The Sleep probe agent was stopped.' });
	event({ type: 'session.state', sessionId, status: 'completed' });
	return true;
};
const stopBackgroundCommand = (sessionId) => {
	const waiting = backgroundCommands.get(sessionId);
	if (!waiting) return;
	backgroundCommands.delete(sessionId);
	pendingRuns.delete(waiting.runId);
	event({ type: 'background.updated', runId: waiting.runId, waiting: false, tasks: [] });
	event({ type: 'run.completed', runId: waiting.runId, summary: 'The e2e suite was stopped.' });
	event({ type: 'session.state', sessionId, status: 'completed' });
};
const HELD_RUNS = nodePath.join(env.HOME || '/tmp', 'hold-agent-runs');
const CHOICE_FILE = nodePath.join(env.HOME || '/tmp', 'malini-choice.txt');
const PRE_APPROVED_TOOLS = new Set([
	'automations_list',
	'events_list',
	'repositories_list',
	'workstreams_list',
	'workstreams_create',
	'workstreams_send',
	'files_open',
	'secrets_request',
	'widgets_save',
	'settings_set',
	'settings_list',
]);

function fakePick(prompt, choices) {
	let wanted = '';
	try {
		wanted = fs.readFileSync(CHOICE_FILE, 'utf8').trim();
	} catch {
		return 1;
	}
	if (wanted === 'FAIL') return null;
	if (/^\d+$/.test(wanted)) return Math.min(Math.max(Number(wanted), 1), choices);
	const lines = String(prompt).split('\n');
	const candidates = lines.slice(lines.lastIndexOf('Candidates:') + 1);
	const index = candidates.findIndex((line) => /^\d+\. /.test(line) && line.includes(wanted));
	return index === -1 ? 1 : Math.min(index + 1, choices);
}
const FIXTURE_SKILLS = [
	{
		name: 'animate',
		description: 'Design web animations that feel right',
		source: 'personal',
		tokens: 315,
	},
	{
		name: 'humanizer',
		description: 'Rewrite AI-sounding text so it reads naturally',
		source: 'personal',
		tokens: 102,
	},
	{
		name: 'landing-arch',
		description: 'An 8-section conversion landing page',
		source: 'personal',
		tokens: 193,
	},
	{
		name: 'adr',
		description: 'Record an architecture decision',
		source: 'repository',
		tokens: 128,
	},
	{
		name: 'test-malini-app',
		description: 'Verify a change in the real app',
		source: 'repository',
		tokens: 62,
	},
	{
		name: 'ponytail:ponytail',
		description: 'Forces the laziest solution that works',
		source: 'plugin',
		tokens: 282,
	},
	{
		name: 'dataviz',
		description: 'Charts that read as one system',
		source: 'claude-code',
		tokens: 482,
	},
];
const skillsOfRun = new Map();
const maliniCalls = new Map();
const startMaliniCall = (sessionId, runId, call, commit) => {
	const toolCallId = 'malini-call-' + runId;
	maliniCalls.set(runId, { sessionId, ...call, commit, toolCallId });
	event({
		type: 'tool.started',
		runId,
		name: 'mcp__malini__' + call.tool,
		input: call.input,
		toolCallId,
	});
};
const themeOfRun = new Map();
const windowOfRun = new Map();
const steRuns = new Set();
const rawOutputRuns = new Set();
const variantsOfRun = new Map();
const autopilotOfRun = new Map();

const lineageOfRun = new Map();
const toolCalls = new Map();
const callNextTool = (sessionId, runId) => {
	const planned = toolCalls.get(runId);
	const call = planned?.calls[planned.next];
	if (!planned || !call) return;
	event({
		type: 'tool.started',
		runId,
		name: 'mcp__malini__' + call.tool,
		input: call.input,
		toolCallId: 'tool-call-' + runId + '-' + planned.next,
		ts: Date.now(),
	});
	write({
		type: 'bridge.platform_request',
		protocolVersion: version,
		requestId: 'platform-' + runId,
		sessionId,
		runId,
		tool: call.tool,
		input: call.input,
	});
};
const stoppedSessions = new Set();
const recordSecrets = (entry) =>
	fs.appendFileSync(
		nodePath.join(env.HOME || '/tmp', 'malini-secrets.jsonl'),
		JSON.stringify(entry) + '\n',
	);
const recordEnvironment = (entry) =>
	fs.appendFileSync(
		nodePath.join(env.HOME || '/tmp', 'malini-environments.jsonl'),
		JSON.stringify(entry) + '\n',
	);
const recordPlugins = (entry) =>
	fs.appendFileSync(
		nodePath.join(env.HOME || '/tmp', 'malini-plugins.jsonl'),
		JSON.stringify(entry) + '\n',
	);
const recordSessionEnvironment = (entry) =>
	fs.appendFileSync(
		nodePath.join(env.HOME || '/tmp', 'malini-session-envs.jsonl'),
		JSON.stringify(entry) + '\n',
	);
const STOPS = {
	LIMIT_PAUSE: (seconds) => ({
		error: "You've hit your session limit · resets 3pm",
		failure: {
			kind: 'usage-limit',
			resetsAt: new Date(Date.now() + seconds * 1000).toISOString(),
			status: 429,
		},
	}),
	OVERLOADED_PAUSE: () => ({
		error: 'API Error: 529 Overloaded',
		failure: { kind: 'overloaded', status: 529 },
	}),
	SIGNIN_FAIL: () => ({
		error: 'Claude Code is not signed in. Run `claude auth login` in a terminal, then try again.',
		failure: { kind: 'sign-in', status: 401 },
	}),
};
const respond = async (sessionId, runId, prompt) => {
	const worktree = worktrees.get(sessionId);
	if (prompt.includes('WHICH_THEME')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'Theme: ' + (themeOfRun.get(runId) ?? 'none'),
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_WINDOW')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'Compacts at ' + (windowOfRun.get(runId) ?? 'none'),
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_STYLE')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: steRuns.has(runId) ? 'Replies in STE' : 'Replies as they come',
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_AUTOPILOT')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'Browser autopilot: ' + (autopilotOfRun.get(runId) ?? 'none'),
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('SETTINGS_LINK')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'How many takes you get on one question. Change it in [Settings → Agents → Variants](#/settings?setting=variant-count).',
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_VARIANTS')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'Offers ' + (variantsOfRun.get(runId) ?? 'none') + ' variants',
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_OUTPUT')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: rawOutputRuns.has(runId) ? 'Command output as printed' : 'Command output compact',
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('TOOL_CALLS')) {
		const planned = JSON.parse(fs.readFileSync(nodePath.join(env.HOME, 'tool-calls.json'), 'utf8'));
		pendingRuns.set(runId, sessionId);
		toolCalls.set(runId, { sessionId, calls: planned.calls, reply: planned.reply, next: 0 });
		return callNextTool(sessionId, runId);
	}
	if (prompt.includes('WHICH_LINEAGE')) {
		const lineage = lineageOfRun.get(runId);
		const lines = !lineage
			? ['Lineage: none']
			: [
					'Started by: ' + (lineage.startedBy ? lineage.startedBy.name : 'nobody'),
					'Siblings: ' +
						(lineage.siblings
							.map((s) => s.repository)
							.sort()
							.join(', ') || 'none'),
				];
		event({ type: 'assistant.message', runId, contentId: 'c1', text: lines.join('\n\n') });
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	if (prompt.includes('WHICH_SKILLS')) {
		const skills = skillsOfRun.get(runId);
		event({
			type: 'assistant.message',
			runId,
			contentId: 'c1',
			text: 'Skills: ' + (skills ? skills.join(', ') || 'none' : 'all'),
		});
		event({ type: 'run.completed', runId, summary: 'done' });
		event({ type: 'session.state', sessionId, status: 'completed' });
		return;
	}
	for (const edit of prompt.matchAll(/EDIT:([^\s]+)/g)) {
		if (!worktree) break;
		fs.mkdirSync(worktree, { recursive: true });
		fs.writeFileSync(nodePath.join(worktree, edit[1]), 'agent edit ' + runId + '\n');
		event({ type: 'file.changed', runId, path: edit[1] });
	}
	if (worktree && prompt.includes('Fix the failing checks')) {
		fs.writeFileSync(nodePath.join(worktree, 'checks-fixed.txt'), 'fixed by ' + runId + '\n');
		event({ type: 'file.changed', runId, path: 'checks-fixed.txt' });
	}
	if (
		worktree &&
		(prompt.includes('up to date with its base branch') ||
			prompt.includes('resolve every merge conflict'))
	) {
		for (const path of conflictedFiles(prompt)) {
			const file = nodePath.join(worktree, path);
			const kept = fs
				.readFileSync(file, 'utf8')
				.split('\n')
				.filter((line) => !/^(?:<{7}|={7}|>{7})(?: |$)/.test(line));
			fs.writeFileSync(file, kept.join('\n'));
			event({ type: 'file.changed', runId, path });
		}
	}
	const bulk = /BULK:(\d+)/.exec(prompt);
	if (bulk && worktree) {
		for (let index = 0; index < Number(bulk[1]); index += 1) {
			const directory = nodePath.join(worktree, 'bulk', String(Math.floor(index / 500)));
			if (index % 500 === 0) {
				await new Promise(setImmediate);
				fs.mkdirSync(directory, { recursive: true });
			}
			fs.writeFileSync(nodePath.join(directory, 'file-' + index + '.txt'), 'a\nb\nc\n');
		}
	}
	if (prompt.includes("Git cannot read this workstream's checkout")) {
		return checkoutFixRun(sessionId, runId);
	}
	if (prompt.includes('HANG')) {
		pendingRuns.set(runId, sessionId);
		repliedRuns.add(runId);
		return;
	}
	if (prompt.includes('AUTO_MODE_BLOCK')) {
		pendingRuns.set(runId, sessionId);
		blockedRuns.add(runId);
		event({
			type: 'tool.started',
			runId,
			name: BLOCKED_TOOL,
			toolCallId: 'blocked-1',
			input: BLOCKED_INPUT,
		});
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-blocked-1',
			reason: 'Blocked by auto mode: Permission Grant',
			toolName: BLOCKED_TOOL,
			input: BLOCKED_INPUT,
			permission: {
				capability: 'external-service',
				resources: [{ kind: 'service', value: 'ops', boundary: 'external' }],
			},
			autoModeRule: BLOCKED_TOOL,
		});
		return;
	}
	if (prompt.includes('AUTO_MODE_DOWN')) {
		pendingRuns.set(runId, sessionId);
		uncheckedRuns.add(runId);
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'unchecked-1',
			input: UNCHECKED_INPUT,
		});
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId: 'unchecked-1',
			error:
				'The server-side auto mode classifier gave no verdict (error), so auto mode cannot determine the safety of Bash.',
			autoModeReason: 'Classifier unavailable',
		});
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'unchecked-2',
			input: UNCHECKED_INPUT,
		});
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-unchecked-1',
			reason: "Auto mode couldn't check this call: Anthropic's safety check is down.",
			toolName: 'Bash',
			input: UNCHECKED_INPUT,
			permission: {
				capability: 'execute',
				resources: [{ kind: 'command', value: UNCHECKED_INPUT.command, boundary: 'unknown' }],
			},
			autoModeUnavailable: true,
		});
		return;
	}
	if (prompt.includes('MALINI_UNASKED_TOOL')) {
		const call = JSON.parse(fs.readFileSync(nodePath.join(env.HOME, 'malini-tool.json'), 'utf8'));
		pendingRuns.set(runId, sessionId);
		startMaliniCall(sessionId, runId, call, null);
		const request = () =>
			write({
				type: 'bridge.platform_request',
				protocolVersion: version,
				requestId: 'platform-' + runId,
				sessionId,
				runId,
				tool: call.tool,
				input: call.input,
			});
		const release = call.releasedBy ? nodePath.join(env.HOME, call.releasedBy) : null;
		if (!release) return request();
		const waiting = setInterval(() => {
			if (!fs.existsSync(release)) return;
			clearInterval(waiting);
			request();
		}, 50);
		return;
	}
	if (prompt.includes('MALINI_TOOL')) {
		const call = JSON.parse(fs.readFileSync(nodePath.join(env.HOME, 'malini-tool.json'), 'utf8'));
		const commitLine = /COMMIT=([^"\n]+?)(?:"|$)/.exec(prompt);
		pendingRuns.set(runId, sessionId);
		startMaliniCall(sessionId, runId, call, commitLine ? commitLine[1] : null);
		if (PRE_APPROVED_TOOLS.has(call.tool)) {
			write({
				type: 'bridge.platform_request',
				protocolVersion: version,
				requestId: 'platform-' + runId,
				sessionId,
				runId,
				tool: call.tool,
				input: call.input,
			});
			return;
		}
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-malini-call-' + runId,
			reason: 'Claude wants to use a Malini tool',
			toolName: 'mcp__malini__' + call.tool,
			input: call.input,
			permission: {
				capability: 'write',
				resources: [{ kind: 'tool', value: call.tool, boundary: 'workstream' }],
			},
		});
		return;
	}
	if (prompt.includes('SANDBOX_GRANT')) {
		pendingRuns.set(runId, sessionId);
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-grant-' + runId,
			reason: 'Everything else stays in the sandbox.',
			toolName: 'Bash',
			input: { command: 'pnpm test test/mcp/mcp.spec.ts', dangerouslyDisableSandbox: true },
			permission: {
				capability: 'sandbox',
				resources: [{ kind: 'socket', value: dockerSocket, boundary: 'external' }],
			},
		});
		return;
	}
	if (prompt.includes('TOOL_STATE')) {
		event({
			type: 'sandbox.granted',
			sessionId,
			runId,
			process: 'rtk',
			grant: {
				kind: 'path',
				path: nodePath.join(fs.realpathSync(require('node:os').homedir()), 'Library/Logs/rtk'),
			},
		});
		return completeRun(sessionId, runId, 'tool state');
	}
	if (prompt.includes('SANDBOX_KEPT')) {
		const command = 'echo "315 of 315 pass"';
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'inside-1',
			input: {
				command,
				description: 'Run the suite outside the sandbox',
				dangerouslyDisableSandbox: true,
			},
		});
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId: 'inside-1',
			error: 'Exit code 1\n314 of 315 pass',
			sandbox: 'inside',
		});
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'kept-1',
			input: { command, dangerouslyDisableSandbox: true },
		});
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId: 'kept-1',
			error: 'Malini kept this command in its sandbox.',
			sandbox: 'kept',
		});
		return completeRun(sessionId, runId, 'done', [], [], '\n\nOne test needs Core Audio.');
	}
	if (prompt.includes('SANDBOX_EXIT')) {
		const input = { command: 'pnpm test:e2e', dangerouslyDisableSandbox: true };
		pendingRuns.set(runId, sessionId);
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-outside-1',
			reason:
				"This command asks to run outside Malini's sandbox, where it can read and change anything on your Mac and reach any site.",
			toolName: 'Bash',
			input,
			permission: {
				capability: 'execute',
				resources: [{ kind: 'command', value: input.command, boundary: 'unknown' }],
			},
		});
		return;
	}
	if (prompt.includes('APPROVAL_WITHDRAWN')) {
		pendingRuns.set(runId, sessionId);
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-withdrawn-1',
			reason: 'read outside',
			toolName: 'read_file',
		});
		const release = nodePath.join(env.HOME, APPROVAL_RELEASE);
		const withdrawing = setInterval(() => {
			if (!fs.existsSync(release)) return;
			clearInterval(withdrawing);
			event({ type: 'approval.withdrawn', runId, approvalId: 'approval-withdrawn-1' });
			const finishing = setInterval(() => {
				if (fs.existsSync(release)) return;
				clearInterval(finishing);
				completeRun(sessionId, runId, 'withdrawn');
				pendingRuns.delete(runId);
			}, 50);
		}, 50);
		return;
	}
	if (prompt.includes('APPROVAL')) {
		pendingRuns.set(runId, sessionId);
		if (prompt.includes('APPROVAL_HOLD')) heldApprovals.add(runId);
		if (prompt.includes('APPROVAL_ENDS')) endingApprovals.add(runId);
		event({
			type: 'approval.requested',
			sessionId,
			runId,
			approvalId: 'approval-1',
			reason: 'read outside',
			toolName: 'read_file',
			permission: {
				capability: 'read',
				resources: [
					{
						kind: 'path',
						value: approvalPath,
						canonicalValue: approvalPath,
						boundary: 'external',
					},
				],
			},
		});
		return;
	}
	if (prompt.includes('QUESTION_HOLD')) {
		pendingRuns.set(runId, sessionId);
		heldQuestions.add(runId);
		askQuestion(sessionId, runId, 'question-1', 'ask-1', 'Which?', ['A', 'B']);
		return;
	}
	if (prompt.includes('QUESTION_PAIR')) {
		pendingRuns.set(runId, sessionId);
		askQuestion(sessionId, runId, 'question-1', 'ask-1', 'Which?', ['A', 'B']);
		askQuestion(sessionId, runId, 'question-2', 'ask-2', 'Where?', ['Here', 'There']);
		return;
	}
	if (prompt.includes('QUESTION')) {
		pendingRuns.set(runId, sessionId);
		askQuestion(sessionId, runId, 'question-1', 'ask-1', 'Which?', ['A', 'B']);
		return;
	}
	if (prompt.includes('BACKGROUND_COMMAND')) return backgroundCommandRun(sessionId, runId);
	if (prompt.includes('BACKGROUND_REPORT')) {
		return backgroundReportRun(sessionId, runId, /COMMIT=([^"\n]+)/.exec(prompt)?.[1]);
	}
	if (prompt.includes('REPORT_HELD')) return heldReportRun(sessionId, runId);
	if (prompt.includes('FOLLOW_UP_TURN')) {
		return followUpTurnRun(sessionId, runId, /COMMIT=([^"\n]+)/.exec(prompt)?.[1]);
	}
	if (prompt.includes('BACKGROUND_GOES_ON')) return goesOnAfterBackgroundCommand(sessionId, runId);
	if (prompt.includes('BACKGROUND_BUSY')) return busyBackgroundCommandRun(sessionId, runId);
	if (prompt.includes('BACKGROUND_WAIT')) return waitsOnItsCommandRun(sessionId, runId);
	if (prompt.includes('BACKGROUND_AGENT')) {
		return backgroundAgentRun(sessionId, runId, nodePath.join(env.HOME, BACKGROUND_RELEASE));
	}
	if (prompt.includes('SUBAGENTS')) {
		return subagentsRun(sessionId, runId, nodePath.join(env.HOME, SUBAGENT_RELEASE));
	}
	if (prompt === '/compact') {
		return compactionRun(sessionId, runId, nodePath.join(env.HOME, COMPACTION_RELEASE));
	}
	if (prompt.includes('AUTO_COMPACT')) {
		event({ type: 'tool.started', runId, name: 'Compact', toolCallId: 'auto-compact' });
		event({
			type: 'tool.completed',
			runId,
			name: 'Compact',
			toolCallId: 'auto-compact',
			output: { trigger: 'auto' },
		});
	}
	const bigOutput = /BIG_OUTPUT:(\d+)/.exec(prompt);
	if (bigOutput) {
		const toolCallId = 'big-' + runId;
		const lines = Array.from({ length: Number(bigOutput[1]) * 16 }, (_, line) =>
			('big output line ' + line + ' ').padEnd(63, '.'),
		);
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId,
			input: { command: 'cat big.log', description: 'Print the big log' },
		});
		event({
			type: 'tool.completed',
			runId,
			name: 'Bash',
			toolCallId,
			output: lines.join('\n') + '\nend of big output',
		});
		return completeRun(sessionId, runId, 'big output done');
	}
	const heavy = /HEAVY:(\d+)/.exec(prompt);
	if (heavy) return heavyRun(sessionId, runId, Number(heavy[1]));
	const bigBash = /BIG_BASH:(\d+)/.exec(prompt);
	if (bigBash) return bigBashRun(sessionId, runId, Number(bigBash[1]));
	if (prompt.includes('THINK')) {
		return thinkRun(sessionId, runId, nodePath.join(env.HOME, THOUGHT_RELEASE));
	}
	const foldUnderHover = /FOLD_UNDER_HOVER:([^\s]+)/.exec(prompt);
	if (foldUnderHover) {
		return foldUnderHoverRun(
			sessionId,
			runId,
			foldUnderHover[1],
			nodePath.join(env.HOME, FOLD_RELEASE),
		);
	}
	if (prompt.includes('EDIT_TOOL')) {
		const input = {
			file_path: 'notes.md',
			old_string: 'keep\nold line',
			new_string: 'keep\nnew one\nnew two',
		};
		event({ type: 'tool.started', runId, name: 'Edit', toolCallId: 'edit-notes', input });
		event({ type: 'tool.completed', runId, name: 'Edit', toolCallId: 'edit-notes', output: 'ok' });
	}
	if (prompt.includes('READ_TOOL')) {
		const input = { file_path: 'src/app.ts', offset: 10, limit: 3 };
		event({ type: 'tool.started', runId, name: 'Read', toolCallId: 'read-app', input });
		event({
			type: 'tool.completed',
			runId,
			name: 'Read',
			toolCallId: 'read-app',
			output: '10\texport function ready(): boolean {\n11\t\treturn true;\n12\t}',
		});
	}
	if (prompt.includes('BASH_FAIL')) {
		event({
			type: 'tool.started',
			runId,
			name: 'Bash',
			toolCallId: 'bash-fail',
			input: { command: 'pnpm lint', description: 'Lint the workspace' },
		});
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId: 'bash-fail',
			error: 'ESLint found 3 problems\n  src/a.ts  1:1  error',
		});
	}
	if (prompt.includes('BASH_BLOCKED')) {
		const toolCallId = 'bash-blocked-' + runId;
		const input = { command: 'sleep 45', description: 'Wait 45 seconds' };
		event({ type: 'tool.started', runId, name: 'Bash', toolCallId, input });
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId,
			error:
				'<tool_use_error>Blocked: standalone sleep 45. To wait for a condition, use Monitor with an until-loop (e.g. `until <check>; do sleep 2; done`). To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to get around this block.</tool_use_error>',
		});
	}
	if (prompt.includes('READ_MISSING')) {
		const toolCallId = 'read-missing-' + runId;
		const input = { file_path: 'src/missing.ts' };
		event({ type: 'tool.started', runId, name: 'Read', toolCallId, input });
		event({
			type: 'tool.failed',
			runId,
			name: 'Read',
			toolCallId,
			error:
				'<tool_use_error>File does not exist. Note: your current working directory is `/Users/dev/app`.</tool_use_error>',
		});
	}
	const stream = /STREAM:(\d+)/.exec(prompt);
	const toolStream = /TOOL_STREAM:(\d+)(?::(\d+))?/.exec(prompt);
	const narrated = /NARRATED(?::(\d+))?/.exec(prompt);
	if (toolStream) {
		return toolStreamRun(
			sessionId,
			runId,
			Number(toolStream[1]),
			Number(toolStream[2] ?? 0),
			prompt.includes('TRAY_COMMAND'),
			narrated ? Number(narrated[1] ?? 1) : 0,
		);
	}
	if (stream) {
		if (prompt.includes('LATE_CANCEL')) lateCancelRuns.add(runId);
		const report = prompt.includes('CHAT_TURN_REPORT') ? CHAT_TURN_REPORT : '';
		const reads = Number(/READS:(\d+)/.exec(prompt)?.[1] ?? 0);
		return streamRun(sessionId, runId, Number(stream[1]), report, reads);
	}
	const commitLine = /COMMIT=([^"\n]+?)(?: PR=([^"\n]+?))?(?:"|$)/.exec(prompt);
	const resolvedLines = [...prompt.matchAll(/RESOLVE:([\w-]+)/g)].map(
		(match) => '\nResolved: ' + match[1],
	);
	for (const [, path] of prompt.matchAll(/READ_IMAGE:([^\s]+)/g)) {
		const toolCallId = 'read-' + path;
		event({
			type: 'tool.started',
			runId,
			name: 'Read',
			toolCallId,
			input: { file_path: path },
		});
		event({
			type: 'tool.completed',
			runId,
			name: 'Read',
			toolCallId,
			output: '[image]',
		});
	}
	if (prompt.includes('IMPLEMENTABLE_PLAN') && !prompt.includes('Add the health route')) {
		event({
			type: 'plan.updated',
			runId,
			text: '1. Add the health route\n2. Cover it with a test',
		});
	}
	const stop = /(LIMIT_PAUSE|OVERLOADED_PAUSE|SIGNIN_FAIL)(?::(\d+))?/.exec(prompt);
	if (stop && !stoppedSessions.has(sessionId)) {
		stoppedSessions.add(sessionId);
		event({ type: 'run.failed', runId, ...STOPS[stop[1]](Number(stop[2] ?? 4)) });
		return;
	}
	if (prompt.includes('ROUTINE_RUN_FAIL')) {
		event({ type: 'run.failed', runId, error: 'the tests are still red' });
		event({ type: 'session.state', sessionId, status: 'failed' });
		return;
	}
	const browserOpen = /BROWSER_OPEN:([^\s]+)/.exec(prompt);
	if (browserOpen) {
		write({
			type: 'bridge.browser_request',
			protocolVersion: version,
			requestId: 'browser-' + runId,
			sessionId,
			action: 'open',
			url: browserOpen[1],
		});
	}
	const browserResize = /BROWSER_RESIZE:(\d+)/.exec(prompt);
	if (browserResize) {
		pendingRuns.set(runId, sessionId);
		write({
			type: 'bridge.browser_request',
			protocolVersion: version,
			requestId: 'browser-resize-' + runId,
			sessionId,
			action: 'resize',
			width: Number(browserResize[1]),
		});
		return;
	}
	const browserRequest = /BROWSER_REQUEST:([\w-]+)/.exec(prompt);
	if (browserRequest) {
		pendingRuns.set(runId, sessionId);
		write({
			type: 'bridge.browser_request',
			protocolVersion: version,
			requestId: 'browser-request-' + runId,
			sessionId,
			...JSON.parse(Buffer.from(browserRequest[1], 'base64url').toString()),
		});
		return;
	}
	if (prompt.includes('BROWSER_CLOSE')) {
		pendingRuns.set(runId, sessionId);
		write({
			type: 'bridge.browser_request',
			protocolVersion: version,
			requestId: 'browser-close-' + runId,
			sessionId,
			action: 'close',
		});
		return;
	}
	if (prompt.includes('CHAT_BASH_EXIT')) {
		const toolCallId = 'bash-exit-' + runId;
		const input = { command: 'pnpm test', description: 'Run the unit tests' };
		event({ type: 'tool.started', runId, name: 'Bash', toolCallId, input });
		event({
			type: 'tool.failed',
			runId,
			name: 'Bash',
			toolCallId,
			error: 'Exit code 1\n1 test failed',
		});
	}
	if (prompt.includes('CHAT_BASH_JQ')) {
		const toolCallId = 'bash-jq-' + runId;
		const input = { command: 'jq . data.json', description: 'Pretty-print data.json' };
		event({ type: 'tool.started', runId, name: 'Bash', toolCallId, input });
		event({ type: 'tool.completed', runId, name: 'Bash', toolCallId, output: JQ_CUT_OUTPUT });
	}
	if (prompt.includes('CHAT_HANDOFF')) {
		event({
			type: 'assistant.message',
			runId,
			contentId: 'malini.context-handoff:' + runId,
			text: 'Context handed off',
		});
	}
	if (prompt.includes('CHAT_PLAN')) {
		event({ type: 'plan.updated', runId, text: '# Add a health endpoint\n\n- Route it' });
	}
	if (prompt.includes('CHAT_STALL')) {
		fs.writeFileSync(CHAT_STALLED_BRIDGE, '');
		if (heartbeat) clearInterval(heartbeat);
		pendingRuns.set(runId, sessionId);
		return;
	}
	if (prompt.includes('ECHO_SHIPPING')) {
		const shipping = /<workstream_shipping>(.*)<\/workstream_shipping>/.exec(prompt);
		const note = shipping ? JSON.parse(shipping[1]) : null;
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			note ? '\n\nShipping note: ' + note.title + '. ' + note.reason : '\n\nNo shipping note',
		);
	}
	if (prompt.includes('SHELL_BLOCKS')) {
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			'\n\n```sh\nprintf \'Your name? \'; read name; echo "hi $name in $(basename "$PWD")"\n```' +
				'\n\n```sh\necho serving; sleep 300\n```',
		);
	}
	if (prompt.includes('PORT_BLOCK')) {
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			'\n\n```sh\necho "web on $MALINI_PORT_WEB in $MALINI_WORKSTREAM_ID"\n```',
		);
	}
	if (prompt.includes('ECHO_SHELL_RUNS')) {
		const block = /<user_shell_commands>(.*)<\/user_shell_commands>/.exec(prompt);
		const runs = block ? JSON.parse(block[1]) : [];
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			runs.length === 0
				? '\n\nNo shell runs'
				: runs
						.map(
							(run) => '\n\nYou ran: ' + run.state + ' ' + run.exitCode + ' ' + run.output.trim(),
						)
						.join(''),
		);
	}
	if (prompt.includes('ECHO_PICKS')) {
		const block = /<page_picks>\n([\s\S]*?)\n<\/page_picks>/.exec(prompt);
		const shots = block
			? [...block[1].matchAll(/^screenshot: "(.+)"$/gm)].map(([, path]) => {
					const file = worktree ? nodePath.join(worktree, path) : '';
					const png = file && fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
					const isPng = png.length > 24 && png.toString('latin1', 12, 16) === 'IHDR';
					return (
						'\n\nShot ' + (isPng ? png.readUInt32BE(16) + 'x' + png.readUInt32BE(20) : 'missing')
					);
				})
			: [];
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			block ? '\n\n```text\n' + block[1] + '\n```' + shots.join('') : '\n\nNo page picks',
		);
	}
	const replyFile = /REPLY_FILE:([^\s]+)/.exec(prompt);
	const replyPath = replyFile && worktree ? nodePath.join(worktree, replyFile[1]) : null;
	if (replyPath && fs.existsSync(replyPath)) {
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			'\n\n' + fs.readFileSync(replyPath, 'utf8'),
		);
	}
	const pick = /Go with variant ([A-Z\d]+)/.exec(prompt);
	if (pick) {
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[],
			'\n\n- Changed: built variant ' +
				pick[1] +
				'.\n\nOutcome: Variant ' +
				pick[1] +
				' is built.\nNeeds: nothing',
		);
	}
	const turnOutcome = /TURN_OUTCOME="([^"]+)"/.exec(prompt);
	if (turnOutcome) {
		const report =
			'Outcome: ' +
			turnOutcome[1] +
			'\nNeeds: ' +
			(/TURN_NEEDS="([^"]+)"/.exec(prompt)?.[1] ?? 'nothing');
		return completeRun(sessionId, runId, report, [], [], '\n\n' + report);
	}
	if (prompt.includes('CHAT_TURN_REPORT')) {
		return completeRun(
			sessionId,
			runId,
			'done',
			[],
			[...prompt.matchAll(/SHOW_IMAGE:([^\s]+)/g)].map((match) => match[1]),
			CHAT_TURN_REPORT,
		);
	}
	const mention = /MENTION:([^\s]+)/.exec(prompt);
	return completeRun(
		sessionId,
		runId,
		'done' +
			resolvedLines.join('') +
			(commitLine
				? '\nCommit: ' + commitLine[1] + (commitLine[2] ? '\nPull request: ' + commitLine[2] : '')
				: ''),
		mention ? mention[1].split(',') : [],
		[...prompt.matchAll(/SHOW_IMAGE:([^\s]+)/g)].map((match) => match[1]),
		prompt.includes('RICH_MARKDOWN')
			? RICH_MARKDOWN
			: prompt.includes('WIDE_CODE')
				? '\n\n```sh\n' + 'echo wide '.repeat(60) + '\n```'
				: prompt.includes('CODE')
					? '\n\n```sh\npnpm --filter malini test\n```'
					: '',
	);
};
let mcpServers = env.FAKE_BRIDGE_MCP_SERVERS
	? JSON.parse(env.FAKE_BRIDGE_MCP_SERVERS)
	: [{ name: 'fs', status: 'connected', source: 'user', toolCount: 3 }];
const deniedMcpServers = () => {
	try {
		const settings = JSON.parse(
			fs.readFileSync(nodePath.join(env.HOME, '.claude', 'settings.json'), 'utf8'),
		);
		return (settings.deniedMcpServers || []).map((entry) => entry.serverName);
	} catch {
		return [];
	}
};
const mcpOffInSessions = new Map();
const mcpOffIn = (sessionId) => {
	if (!mcpOffInSessions.has(sessionId)) mcpOffInSessions.set(sessionId, new Set());
	return mcpOffInSessions.get(sessionId);
};
const reportMcp = (sessionId) => {
	const runId = lastRuns.get(sessionId);
	const off = mcpOffIn(sessionId);
	if (runId) {
		event({
			type: 'mcp.status',
			runId,
			servers: mcpServers.map((server) =>
				off.has(server.name) ? { ...server, status: 'disabled' } : server,
			),
		});
	}
};
const mcpWatchers = new Set();
const listedMcpWatchers = new Set();
const mcpWatchDelayMs = Number(env.FAKE_BRIDGE_MCP_WATCH_DELAY_MS || 0);
const reportMcpListing = (cwd) => {
	listedMcpWatchers.add(cwd);
	const denied = deniedMcpServers();
	write({
		type: 'bridge.mcp_servers',
		protocolVersion: version,
		cwd,
		servers: mcpServers.filter((server) => !denied.includes(server.name)),
		settled: true,
	});
};
const stuckMcpServers = env.FAKE_BRIDGE_MCP_STUCK ? JSON.parse(env.FAKE_BRIDGE_MCP_STUCK) : [];
const lateMcpReconnectErrors = env.FAKE_BRIDGE_MCP_RECONNECT_ERRORS
	? JSON.parse(env.FAKE_BRIDGE_MCP_RECONNECT_ERRORS)
	: {};
const connectMcp = (serverName) => {
	const stuck = stuckMcpServers.includes(serverName);
	mcpServers = mcpServers.map((server) => {
		if (server.name !== serverName) return server;
		const { error: _error, ...rest } = server;
		return stuck
			? { ...rest, status: 'failed', error: 'Connection closed' }
			: { ...rest, status: 'connected', toolCount: 2 };
	});
	const changed = mcpServers.find((server) => server.name === serverName);
	for (const sessionId of lastRuns.keys()) reportMcp(sessionId);
	for (const cwd of mcpWatchers) reportMcpListing(cwd);
	if (changed) write({ type: 'bridge.mcp_server', protocolVersion: version, server: changed });
};
const mcpSignInDelayMs = Number(env.FAKE_BRIDGE_MCP_SIGN_IN_DELAY_MS || 300);
const mcpSignIns = new Map();
const handle = (command) => {
	switch (command.cmd) {
		case 'start_session':
			if (env.FAKE_BRIDGE_REJECT_START) return ack(command.id, env.FAKE_BRIDGE_REJECT_START);
			recordSessionEnvironment({
				sessionId: command.sessionId,
				model: command.model ?? null,
				env: command.env ?? {},
			});
			if (command.worktreePath) worktrees.set(command.sessionId, command.worktreePath);
			event({
				type: 'session.state',
				sessionId: command.sessionId,
				status: 'idle',
				providerSessionId: 'prov-' + command.sessionId,
			});
			return ack(command.id);
		case 'send_prompt': {
			if (env.FAKE_BRIDGE_REJECT_PROMPT) return ack(command.id, env.FAKE_BRIDGE_REJECT_PROMPT);
			if (command.prompt.includes('REFUSED_PROMPT'))
				return ack(command.id, 'the agent refused this');
			ack(command.id);
			const { sessionId, runId } = command;
			if (command.secrets)
				recordSecrets({ cmd: 'send_prompt', sessionId, runId, secrets: command.secrets });
			if (command.environment)
				recordEnvironment({ sessionId, runId, environment: command.environment });
			recordPlugins({ sessionId, runId, plugins: command.plugins ?? [] });
			const { prompt } = command;
			if (prompt.includes('CRASH')) process.exit(3);
			lastRuns.set(sessionId, runId);
			if (command.skills) skillsOfRun.set(runId, command.skills);
			if (command.theme) themeOfRun.set(runId, command.theme);
			if (command.compactWindow) windowOfRun.set(runId, command.compactWindow);
			if (command.steReplies) steRuns.add(runId);
			if (command.compactOutput === false) rawOutputRuns.add(runId);
			if (command.variants) variantsOfRun.set(runId, command.variants);
			if (command.browserAutopilot) autopilotOfRun.set(runId, command.browserAutopilot);
			if (command.lineage) lineageOfRun.set(runId, command.lineage);
			if (backgroundCommands.has(sessionId)) {
				return handOffBackgroundCommand(sessionId, runId, command.steer);
			}
			for (const [steered, owner] of pendingRuns) {
				if (!command.steer || owner !== sessionId) continue;
				pendingRuns.delete(steered);
				const cancel = () => {
					settleStreamedText(steered);
					event({ type: 'run.failed', runId: steered, error: 'cancelled' });
				};
				if (lateCancelRuns.delete(steered)) setTimeout(cancel, LATE_CANCEL_MS);
				else cancel();
			}
			const start = () => {
				event({ type: 'run.started', runId, sessionId });
				if (!fs.existsSync(HELD_RUNS)) return respond(sessionId, runId, prompt);
				pendingRuns.set(runId, sessionId);
				const held = setInterval(() => {
					if (!pendingRuns.has(runId)) return clearInterval(held);
					if (fs.existsSync(HELD_RUNS)) return;
					clearInterval(held);
					pendingRuns.delete(runId);
					respond(sessionId, runId, prompt);
				}, 50);
			};
			if (prompt.includes('DELAYED_START')) return void setTimeout(start, 1_500);
			return start();
		}
		case 'stop_task': {
			if (!stopBackgroundAgent(command.taskId)) stopBackgroundCommand(command.sessionId);
			return ack(command.id);
		}
		case 'cancel_run': {
			backgroundCommands.delete(command.sessionId);
			settleStreamedText(command.runId);
			event({
				type: 'run.failed',
				runId: command.runId,
				error: 'cancelled',
				...(repliedRuns.delete(command.runId) ? { providerCursor: 'cursor-' + command.runId } : {}),
			});
			pendingRuns.delete(command.runId);
			return ack(command.id);
		}
		case 'close_session':
			return ack(command.id);
		case 'approve': {
			if (endingApprovals.delete(command.runId)) {
				pendingRuns.delete(command.runId);
				event({ type: 'run.failed', runId: command.runId, error: 'cancelled' });
				return ack(
					command.id,
					'INTERACTION_RUN_NOT_ACTIVE: run ' +
						command.runId +
						' is not active in session ' +
						command.sessionId,
				);
			}
			ack(command.id);
			if (uncheckedRuns.delete(command.runId)) {
				event(
					command.decision === 'allow'
						? {
								type: 'tool.completed',
								runId: command.runId,
								name: 'Bash',
								toolCallId: 'unchecked-2',
								output: '42',
							}
						: {
								type: 'tool.failed',
								runId: command.runId,
								name: 'Bash',
								toolCallId: 'unchecked-2',
								error:
									'The user kept this call blocked. Carry on with the rest of the task without it.',
								autoModeReason: 'Classifier unavailable',
							},
				);
				completeRun(
					command.sessionId,
					command.runId,
					['unchecked', command.decision, command.scope].join(':'),
				);
				pendingRuns.delete(command.runId);
				return;
			}
			if (blockedRuns.delete(command.runId)) {
				event({
					type: 'tool.failed',
					runId: command.runId,
					name: BLOCKED_TOOL,
					toolCallId: 'blocked-1',
					error:
						'Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Permission Grant].',
					autoModeReason: 'Permission Grant',
				});
				if (command.decision === 'allow') {
					event({
						type: 'tool.started',
						runId: command.runId,
						name: BLOCKED_TOOL,
						toolCallId: 'retried-1',
						input: BLOCKED_INPUT,
					});
					event({
						type: 'tool.completed',
						runId: command.runId,
						name: BLOCKED_TOOL,
						toolCallId: 'retried-1',
						output: 'vendor-sync-bot is now owner of acme',
					});
				}
				completeRun(
					command.sessionId,
					command.runId,
					['blocked', command.decision, command.alwaysAllow ? 'always' : command.scope].join(':'),
				);
				pendingRuns.delete(command.runId);
				return;
			}
			const malini = maliniCalls.get(command.runId);
			if (malini) {
				if (command.decision === 'deny') {
					maliniCalls.delete(command.runId);
					pendingRuns.delete(command.runId);
					event({
						type: 'tool.failed',
						runId: command.runId,
						name: 'mcp__malini__' + malini.tool,
						toolCallId: malini.toolCallId,
						error: 'The user denied this action.',
					});
					return completeRun(command.sessionId, command.runId, 'malini:denied');
				}
				if (malini.tool === 'mcp_servers_add') {
					maliniCalls.delete(command.runId);
					pendingRuns.delete(command.runId);
					const text = malini.input.name + " is saved in Claude Code's user config.";
					event({
						type: 'tool.completed',
						runId: command.runId,
						name: 'mcp__malini__mcp_servers_add',
						output: text,
						toolCallId: malini.toolCallId,
					});
					return completeRun(command.sessionId, command.runId, 'malini:' + text);
				}
				write({
					type: 'bridge.platform_request',
					protocolVersion: version,
					requestId: 'platform-' + command.runId,
					sessionId: command.sessionId,
					runId: command.runId,
					tool: malini.tool,
					input: command.updatedInput ?? malini.input,
				});
				return;
			}
			event({
				type: 'tool.completed',
				runId: command.runId,
				name: 'read_file',
				output: { decision: command.decision, scope: command.scope },
			});
			const finish = () => {
				completeRun(
					command.sessionId,
					command.runId,
					'approved:' + command.decision + ':' + command.scope,
				);
				pendingRuns.delete(command.runId);
			};
			if (!heldApprovals.delete(command.runId)) return finish();
			const release = nodePath.join(env.HOME, APPROVAL_RELEASE);
			const holding = setInterval(() => {
				if (!fs.existsSync(release)) return;
				clearInterval(holding);
				finish();
			}, 50);
			return;
		}
		case 'answer_question': {
			ack(command.id);
			const asked = askedQuestions.get(command.runId);
			const question = asked?.questions.get(command.questionId);
			if (!asked || !question) return;
			asked.questions.delete(command.questionId);
			asked.answers.push(...command.answers);
			event({
				type: 'tool.completed',
				runId: command.runId,
				name: 'AskUserQuestion',
				toolCallId: question.toolCallId,
				output:
					'Your questions have been answered: ' +
					command.answers
						.map((answer) => '"' + question.prompt + '"="' + answer.values.join(', ') + '"')
						.join(', ') +
					'. You can now continue with these answers in mind.',
			});
			if (asked.questions.size > 0) return;
			askedQuestions.delete(command.runId);
			const answered = () => {
				completeRun(command.sessionId, command.runId, 'answered:' + JSON.stringify(asked.answers));
				pendingRuns.delete(command.runId);
			};
			if (!heldQuestions.delete(command.runId)) return answered();
			const released = nodePath.join(env.HOME, APPROVAL_RELEASE);
			const holdingAnswer = setInterval(() => {
				if (!fs.existsSync(released)) return;
				clearInterval(holdingAnswer);
				answered();
			}, 50);
			return;
		}
		case 'refresh_capabilities': {
			if (!env.FAKE_BRIDGE_SKIP_CAPABILITIES_FRAME) {
				write({
					type: 'bridge.capabilities',
					protocolVersion: version,
					capabilities: [makeCapability('fixture-2.0.0', 'Refreshed')],
				});
			}
			return ack(command.id);
		}
		case 'refresh_session_status': {
			const runId = lastRuns.get(command.sessionId);
			if (!runId) return ack(command.id);
			reportMcp(command.sessionId);
			if (env.FAKE_BRIDGE_REFRESHED_CONTEXT) {
				const context = JSON.parse(env.FAKE_BRIDGE_REFRESHED_CONTEXT);
				event({ type: 'usage.updated', runId, ...context, interim: true });
			}
			return ack(command.id);
		}
		case 'authorize_mcp_server': {
			write({
				type: 'bridge.mcp_authorization',
				protocolVersion: version,
				id: command.id,
				authUrl: 'https://auth.example.test/' + command.serverName,
			});
			ack(command.id);
			clearTimeout(mcpSignIns.get(command.serverName));
			mcpSignIns.set(
				command.serverName,
				setTimeout(() => connectMcp(command.serverName), mcpSignInDelayMs),
			);
			return;
		}
		case 'cancel_mcp_authorization': {
			clearTimeout(mcpSignIns.get(command.serverName));
			mcpSignIns.delete(command.serverName);
			return ack(command.id);
		}
		case 'reconnect_mcp_server': {
			connectMcp(command.serverName);
			const late = lateMcpReconnectErrors[command.serverName];
			return ack(command.id, late === undefined ? undefined : `MCP_SERVER_FAILED: ${late}`);
		}
		case 'watch_mcp_servers': {
			const watching = mcpWatchers.has(command.cwd) && !command.restart;
			mcpWatchers.add(command.cwd);
			if (!watching) listedMcpWatchers.delete(command.cwd);
			if (watching && listedMcpWatchers.has(command.cwd)) reportMcpListing(command.cwd);
			ack(command.id);
			if (!watching) setTimeout(() => reportMcpListing(command.cwd), mcpWatchDelayMs);
			return;
		}
		case 'switch_mcp_server': {
			const switched = [];
			for (const sessionId of lastRuns.keys()) {
				if (!mcpServers.some((server) => server.name === command.serverName)) continue;
				const off = mcpOffIn(sessionId);
				if (command.on) off.delete(command.serverName);
				else off.add(command.serverName);
				if (worktrees.has(sessionId)) switched.push(worktrees.get(sessionId));
				reportMcp(sessionId);
			}
			for (const cwd of mcpWatchers) reportMcpListing(cwd);
			write({
				type: 'bridge.mcp_switched',
				protocolVersion: version,
				id: command.id,
				folders: command.on ? command.folders : switched,
			});
			return ack(command.id);
		}
		case 'list_skills': {
			write({
				type: 'bridge.skills',
				protocolVersion: version,
				id: command.id,
				skills: FIXTURE_SKILLS,
			});
			return ack(command.id);
		}
		case 'suggest_title': {
			const titlesByModel = env.FAKE_BRIDGE_TITLES_BY_MODEL
				? JSON.parse(env.FAKE_BRIDGE_TITLES_BY_MODEL)
				: {};
			const task = command.prompt ?? '';
			const replied = task.includes('<reply>') ? /REPLY_TITLE="([^"]+)"/.exec(task) : null;
			const named = /(?<!REPLY_)TITLE="([^"]+)"/.exec(task);
			const message = /<message>\s*([^\n]*)/
				.exec(task)?.[1]
				?.replace(/\[[^\]]*\]\s*/g, '')
				.trim();
			const title =
				replied?.[1] ??
				named?.[1] ??
				titlesByModel[command.model] ??
				env.FAKE_BRIDGE_TITLE ??
				message;
			if (!title) return ack(command.id, 'TITLE_FAILED: no title');
			write({
				type: 'bridge.title',
				protocolVersion: version,
				id: command.id,
				title,
			});
			return ack(command.id);
		}
		case 'choose': {
			const pick = fakePick(command.prompt, command.choices);
			fs.appendFileSync(
				nodePath.join(env.HOME || '/tmp', 'malini-choices.jsonl'),
				JSON.stringify({ prompt: command.prompt, choices: command.choices, pick }) + '\n',
			);
			if (pick === null) return ack(command.id, 'CHOICE_FAILED: the model gave no answer');
			write({ type: 'bridge.choice', protocolVersion: version, id: command.id, pick });
			return ack(command.id);
		}
		case 'answer': {
			const answer = JSON.parse(env.FAKE_BRIDGE_ANSWER || '{}');
			write({ type: 'bridge.answer', protocolVersion: version, id: command.id, answer });
			return ack(command.id);
		}
		case 'browser_result': {
			ack(command.id);
			const [, kind, runId] = /^browser-(resize|close|request)-(.+)$/.exec(command.requestId) ?? [];
			if (!runId || !pendingRuns.has(runId)) return;
			pendingRuns.delete(runId);
			const result = command.ok ? command.text : command.error;
			const shown = kind === 'request' ? '\n\n```\n' + result + '\n```' : '\n\n' + result;
			return completeRun(command.sessionId, runId, 'browser:' + result, [], [], shown);
		}
		case 'set_secrets': {
			recordSecrets({ cmd: 'set_secrets', sessionId: command.sessionId, secrets: command.secrets });
			return ack(command.id);
		}
		case 'history_result': {
			ack(command.id);
			return putRecordBack(command);
		}
		case 'platform_result': {
			ack(command.id);
			const runId = command.requestId.replace(/^platform-/, '');
			const planned = toolCalls.get(runId);
			if (planned) {
				const call = planned.calls[planned.next];
				event({
					type: 'tool.completed',
					runId,
					name: 'mcp__malini__' + (call?.tool ?? 'unknown'),
					output: command.ok ? command.text : command.error,
					toolCallId: 'tool-call-' + runId + '-' + planned.next,
					ts: Date.now(),
				});
				planned.next += 1;
				if (planned.next < planned.calls.length) return callNextTool(planned.sessionId, runId);
				toolCalls.delete(runId);
				pendingRuns.delete(runId);
				event({ type: 'assistant.message', runId, contentId: 'c1', text: planned.reply });
				event({ type: 'run.completed', runId, summary: planned.reply });
				event({ type: 'session.state', sessionId: planned.sessionId, status: 'completed' });
				return;
			}
			const malini = maliniCalls.get(runId);
			if (!malini) return;
			maliniCalls.delete(runId);
			pendingRuns.delete(runId);
			const result = command.ok ? command.text : command.error;
			event({
				type: 'tool.completed',
				runId,
				name: 'mcp__malini__' + malini.tool,
				output: result,
				toolCallId: malini.toolCallId,
			});
			return completeRun(
				malini.sessionId,
				runId,
				'malini:' + result + (malini.commit ? '\nCommit: ' + malini.commit : ''),
			);
		}
		default:
			return ack(command.id, 'unknown command ' + command.cmd);
	}
};
const buffered = [];
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', (line) => {
	const command = JSON.parse(line);
	if (env.FAKE_BRIDGE_MCP_COMMAND_LOG && command.cmd.includes('mcp')) {
		fs.appendFileSync(env.FAKE_BRIDGE_MCP_COMMAND_LOG, JSON.stringify(command) + '\n');
	}
	if (reverse > 0) {
		buffered.push(command);
		if (buffered.length !== reverse) return;
		setTimeout(() => {
			for (const queued of buffered.splice(0).reverse()) ack(queued.id);
		}, 100);
		return;
	}
	handle(command);
});
input.on('close', () => {
	if (heartbeat) clearInterval(heartbeat);
	process.exit(0);
});
