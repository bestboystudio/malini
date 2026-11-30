import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PermissionUpdate } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, describe, expect, it } from 'vitest';
import type { AgentRunProfile } from '../agent-profile.js';
import {
	approvedInput,
	autoModeCategory,
	autoModeRules,
	claudeAnswers,
	claudeQuestions,
	confineCommands,
	disallowedTools,
	maliniOwnedCommand,
	permissionDescriptor,
	permissionModeFor,
	rememberedPermissions,
	sandboxBlockedContext,
	steerToMalini,
} from './permissions.js';
import { machineWord } from './machine.js';

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'malini-permissions-')));
const worktree = join(root, 'worktree');
const linkedWorktree = join(root, 'linked-worktree');
mkdirSync(join(worktree, 'src'), { recursive: true });
writeFileSync(join(worktree, 'src', 'app.ts'), '');
symlinkSync(worktree, linkedWorktree);

afterAll(() => rmSync(root, { recursive: true, force: true }));

function profile(
	mode: AgentRunProfile['mode'],
	access: AgentRunProfile['access'],
): AgentRunProfile {
	return { effort: 'high', mode, access };
}

describe('run profile mapping', () => {
	it.each([
		[undefined, 'auto'],
		[profile('agent', 'sandboxed'), 'acceptEdits'],
		[profile('agent', 'auto'), 'auto'],
		[profile('agent', 'full'), 'bypassPermissions'],
		[profile('plan', 'full'), 'plan'],
		[profile('plan', 'sandboxed'), 'plan'],
	] as const)('%o runs in %s', (runProfile, mode) => {
		expect(permissionModeFor(runProfile)).toBe(mode);
	});

	it('refuses the git and pull request commands malini owns', () => {
		expect(disallowedTools()).toEqual(
			expect.arrayContaining([
				'Bash(git commit:*)',
				'Bash(git push:*)',
				'Bash(gh pr create:*)',
				'Bash(gh pr merge:*)',
				'Bash(git stash)',
				'Bash(git stash -*)',
				'Bash(git stash pop:*)',
			]),
		);
	});

	it('lets agents read the stash and restore files', () => {
		expect(disallowedTools()).not.toContain('Bash(git stash:*)');
		expect(disallowedTools()).not.toContain('Bash(git restore:*)');
	});
});

describe('permissionDescriptor', () => {
	it('keeps reads and edits inside the worktree in the workstream boundary', () => {
		expect(permissionDescriptor('Read', { file_path: 'src/app.ts' }, worktree, undefined)).toEqual({
			capability: 'read',
			resources: [{ kind: 'path', value: 'src/app.ts', boundary: 'workstream' }],
		});
		expect(
			permissionDescriptor('Write', { file_path: join(worktree, 'new.ts') }, worktree, undefined),
		).toMatchObject({ capability: 'write', resources: [{ boundary: 'workstream' }] });
	});

	it('keeps a new file inside a symlinked worktree in the workstream boundary', () => {
		expect(
			permissionDescriptor(
				'Write',
				{ file_path: join(linkedWorktree, 'docs', 'README.md') },
				linkedWorktree,
				undefined,
			),
		).toMatchObject({ capability: 'write', resources: [{ boundary: 'workstream' }] });
	});

	it('flags a path outside the worktree with its canonical location', () => {
		expect(
			permissionDescriptor('Edit', { file_path: '../outside.txt' }, worktree, undefined),
		).toEqual({
			capability: 'write',
			resources: [
				{
					kind: 'path',
					value: '../outside.txt',
					boundary: 'external',
					canonicalValue: join(root, 'outside.txt'),
				},
			],
		});
	});

	it('describes the path Claude Code was blocked on rather than the tool input', () => {
		expect(
			permissionDescriptor('Read', { file_path: 'src/app.ts' }, worktree, '/etc/hosts'),
		).toMatchObject({ resources: [{ value: '/etc/hosts', boundary: 'external' }] });
	});

	it('describes commands, web access, MCP servers and other tools', () => {
		expect(permissionDescriptor('Bash', { command: 'pnpm test' }, worktree, undefined)).toEqual({
			capability: 'execute',
			resources: [{ kind: 'command', value: 'pnpm test', boundary: 'unknown' }],
		});
		expect(
			permissionDescriptor('WebFetch', { url: 'https://example.com' }, worktree, undefined),
		).toEqual({
			capability: 'network',
			resources: [{ kind: 'url', value: 'https://example.com', boundary: 'external' }],
		});
		expect(
			permissionDescriptor('SandboxNetworkAccess', { host: 'example.com' }, worktree, undefined),
		).toEqual({
			capability: 'network',
			resources: [{ kind: 'url', value: 'example.com', boundary: 'external' }],
		});
		expect(
			permissionDescriptor('mcp__linear__create_issue', { title: 'Bug' }, worktree, undefined),
		).toEqual({
			capability: 'external-service',
			resources: [{ kind: 'service', value: 'linear', boundary: 'external' }],
		});
		expect(permissionDescriptor('Skill', {}, worktree, undefined)).toEqual({
			capability: 'execute',
			resources: [{ kind: 'tool', value: 'Skill', boundary: 'unknown' }],
		});
	});

	it('names the automation a malini tool saves or runs', () => {
		const descriptor = (tool: string, input: Record<string, unknown>) =>
			permissionDescriptor(`mcp__malini__${tool}`, input, worktree, undefined);

		expect(
			descriptor('automations_save', { name: 'Update docs', instructions: 'Read the diff' }),
		).toEqual({
			capability: 'write',
			resources: [{ kind: 'tool', value: 'Save automation ‘Update docs’', boundary: 'workstream' }],
		});
		expect(descriptor('automations_run', { automation: 'Update docs' })).toEqual({
			capability: 'execute',
			resources: [{ kind: 'tool', value: 'Run automation ‘Update docs’', boundary: 'workstream' }],
		});
		expect(descriptor('repositories_hide', { repository: 'acme/site' })).toEqual({
			capability: 'write',
			resources: [{ kind: 'tool', value: 'Hide repository ‘acme/site’', boundary: 'workstream' }],
		});
		expect(descriptor('workstreams_create', { repository: 'acme/site' })).toEqual({
			capability: 'write',
			resources: [
				{ kind: 'tool', value: 'Start a workstream in ‘acme/site’', boundary: 'workstream' },
			],
		});
		expect(descriptor('repositories_list', {})).toEqual({
			capability: 'external-service',
			resources: [{ kind: 'service', value: 'malini', boundary: 'external' }],
		});
	});
});

describe('a call auto mode blocked', () => {
	it('allows every later call of the same git, gh or package manager verb', () => {
		const command =
			'git restore --source=origin/main -- src/a.ts && git status --short && pnpm test:e2e tests/e2e/a.spec.ts 2>&1 | tail -8';
		expect(autoModeRules('Bash', { command }, worktree)).toEqual([
			'Bash(git restore:*)',
			'Bash(git status:*)',
			'Bash(pnpm test:e2e:*)',
		]);
		expect(autoModeRules('Bash', { command: 'gh api repos/acme/site' }, worktree)).toEqual([
			'Bash(gh api:*)',
		]);
	});

	it('keeps the exact command when no verb names what runs', () => {
		for (const command of [
			'rm build',
			'pnpm exec eslint .',
			'npm run build',
			'git -C ../site restore a.ts',
			'B=main; /usr/bin/git restore --source=$B a.ts',
		]) {
			expect(autoModeRules('Bash', { command }, worktree)).toEqual([`Bash(${command})`]);
		}
		expect(autoModeRules('Bash', { command: 'printf "(x)" > out.txt' }, worktree)).toEqual([
			'Bash(printf "\\(x\\)" > out.txt)',
		]);
	});

	it('names the narrowest rule for every other tool', () => {
		expect(autoModeRules('WebFetch', { url: 'https://docs.example.com/a?b=1' }, worktree)).toEqual([
			'WebFetch(domain:docs.example.com)',
		]);
		expect(autoModeRules('Edit', { file_path: 'src/a.ts' }, worktree)).toEqual([
			`Edit(/${join(worktree, 'src/a.ts')})`,
		]);
		expect(autoModeRules('mcp__ops__set_member_role', { org: 'acme' }, worktree)).toEqual([
			'mcp__ops__set_member_role',
		]);
		expect(autoModeRules('Bash', {}, worktree)).toEqual(['Bash']);
	});

	it('reads the category out of the reason auto mode gives', () => {
		expect(autoModeCategory('[Account & Standing-Rule Changes]')).toBe(
			'Account & Standing-Rule Changes',
		);
		expect(autoModeCategory('judged dangerous')).toBe('judged dangerous');
		expect(autoModeCategory(undefined)).toBe('no reason given');
	});
});

describe('rememberedPermissions', () => {
	const suggestions = [
		{ type: 'setMode', mode: 'acceptEdits', destination: 'userSettings' },
	] as const;

	it('remembers an approval for the rest of the session only', () => {
		expect(rememberedPermissions('Read', [...suggestions], 'session')).toEqual([
			{ type: 'setMode', mode: 'acceptEdits', destination: 'session' },
		]);
		expect(rememberedPermissions('Read', [...suggestions], 'workstream')).toEqual([
			{ type: 'setMode', mode: 'acceptEdits', destination: 'session' },
		]);
	});

	it('remembers nothing for a one-time approval or without suggestions', () => {
		expect(rememberedPermissions('Read', [...suggestions], 'once')).toBeUndefined();
		expect(rememberedPermissions('Read', undefined, 'session')).toBeUndefined();
		expect(rememberedPermissions('Read', [], 'session')).toBeUndefined();
	});

	it('leaves remembering a Malini action to Malini, so Claude Code never allows the whole tool', () => {
		const rule: PermissionUpdate[] = [
			{
				type: 'addRules',
				rules: [{ toolName: 'mcp__malini__automations_run' }],
				behavior: 'allow',
				destination: 'localSettings',
			},
		];
		for (const scope of ['session', 'workstream', 'everywhere'] as const) {
			expect(rememberedPermissions('mcp__malini__automations_run', rule, scope)).toBeUndefined();
		}
	});
});

describe('approvedInput', () => {
	const input = { id: 'automation-1', instructions: 'Agent text' };
	const edited = { id: 'automation-1', instructions: 'Reviewed text' };

	it('hands a Malini tool the version the user reviewed', () => {
		expect(approvedInput('mcp__malini__automations_save', input, edited)).toEqual(edited);
		expect(approvedInput('mcp__malini__automations_save', input, undefined)).toBe(input);
	});

	it('never lets a reply rewrite any other tool', () => {
		const command = { command: 'ls' };
		expect(approvedInput('Bash', command, { command: 'rm -rf /' })).toBe(command);
	});
});

describe('AskUserQuestion mapping', () => {
	const input = {
		questions: [
			{
				question: 'Which color do you prefer?',
				header: 'Color',
				options: [
					{ label: 'Red', description: 'The color red' },
					{ label: 'Blue', description: 'The color blue' },
				],
				multiSelect: false,
			},
			{
				question: 'Which sizes?',
				options: [{ label: 'S' }, { label: 'M' }],
				multiSelect: true,
			},
		],
	};

	it('turns Claude questions into answerable malini questions', () => {
		expect(claudeQuestions(input)).toEqual([
			{
				id: 'q0',
				prompt: 'Which color do you prefer?',
				header: 'Color',
				options: [
					{ label: 'Red', description: 'The color red' },
					{ label: 'Blue', description: 'The color blue' },
				],
				multiSelect: false,
				allowFreeText: true,
			},
			{
				id: 'q1',
				prompt: 'Which sizes?',
				options: [{ label: 'S' }, { label: 'M' }],
				multiSelect: true,
				allowFreeText: true,
			},
		]);
		expect(claudeQuestions({})).toEqual([]);
	});

	it('answers each question by its text, joining multiple choices', () => {
		const questions = claudeQuestions(input);
		expect(
			claudeAnswers(questions, [
				{ questionId: 'q0', values: ['Red'] },
				{ questionId: 'q1', values: ['S', 'M'] },
			]),
		).toEqual({ 'Which color do you prefer?': 'Red', 'Which sizes?': 'S, M' });
		expect(claudeAnswers(questions, [{ questionId: 'q0', values: ['Blue'] }])).toEqual({
			'Which color do you prefer?': 'Blue',
			'Which sizes?': '',
		});
	});
});

describe('maliniOwnedCommand', () => {
	it('finds a malini-owned git command behind options, prefixes and other commands', () => {
		expect(maliniOwnedCommand('git -C /tmp/repo commit --allow-empty -m probe')).toBe('git commit');
		expect(maliniOwnedCommand('cd app && git push origin HEAD')).toBe('git push');
		expect(maliniOwnedCommand('GIT_EDITOR=true git -c user.name=a rebase main')).toBe('git rebase');
		expect(maliniOwnedCommand('env git stash')).toBe('git stash');
		expect(maliniOwnedCommand('gh pr create --fill')).toBe('gh pr create');
		expect(maliniOwnedCommand('gh pr merge 12 --squash')).toBe('gh pr merge');
	});

	it('leaves reads and quoted text alone', () => {
		expect(maliniOwnedCommand('git -C /tmp/repo status --short')).toBeNull();
		expect(maliniOwnedCommand('git log --oneline -5 | head')).toBeNull();
		expect(maliniOwnedCommand('git stash list')).toBeNull();
		expect(maliniOwnedCommand('echo "git commit"')).toBeNull();
		expect(maliniOwnedCommand('grep -rn -E "refuse|git checkout|worktree" apps')).toBeNull();
		expect(maliniOwnedCommand('gh pr view 12')).toBeNull();
		expect(maliniOwnedCommand('git worktree list')).toBeNull();
	});

	it('reads a heredoc body as data, not as commands', () => {
		for (const command of [
			'cat > cases.txt <<\'EOF\'\ngit commit -m "x"\ngit push origin HEAD\nEOF',
			'cat <<EOF > cases.txt\ngit commit -m "x"\nEOF\npnpm test',
			'cat <<"EOF" | node check.mjs\ngit checkout main\nEOF',
			'cat <<\\EOF\ngit reset --hard\nEOF',
			'cat <<-EOF\n\tgit commit -m x\n\tEOF\necho done',
			"cat <<'A' <<'B'\ngit commit -m a\nA\ngit push\nB",
		]) {
			expect(maliniOwnedCommand(command), command).toBeNull();
		}
	});

	it('still finds a real command next to a heredoc', () => {
		for (const [command, owned] of [
			["git commit -m x && cat <<'EOF'\nnotes\nEOF", 'git commit'],
			["cat <<'EOF' && git push\nnotes\nEOF", 'git push'],
			["cat <<'EOF' > notes.txt\nnotes\nEOF\ngit commit -F notes.txt", 'git commit'],
			['git commit -m "$(cat <<\'EOF\'\nmessage\nEOF\n)"', 'git commit'],
			['git commit -m $(cat <<EOF\nmessage\nEOF\n)', 'git commit'],
			['cat <<EOF\n$(git commit -m x)\nEOF', 'git commit'],
			['cat <<EOF\n`git push`\nEOF', 'git push'],
			['cat <<EOF\ngit commit -m x', 'git commit'],
			['echo $((1<<2))\ngit commit -m x', 'git commit'],
			['cat <<<"git commit -m x"\ngit push', 'git push'],
		] as const) {
			expect(maliniOwnedCommand(command), command).toBe(owned);
		}
	});

	it('owns every worktree change', () => {
		expect(maliniOwnedCommand('git worktree add -q --detach ../fork v0.17.5 && cd ../fork')).toBe(
			'git worktree',
		);
		expect(maliniOwnedCommand('git worktree remove ../fork')).toBe('git worktree');
	});
});

describe("Malini's sandbox", () => {
	async function confine(
		runProfile: AgentRunProfile | undefined,
		input: Record<string, unknown>,
		allowedForThisChat = false,
	) {
		const output = await confineCommands(
			runProfile,
			(command) => `: pass; ${command}`,
			() => allowedForThisChat,
		)(
			{
				hook_event_name: 'PreToolUse',
				session_id: 'session',
				transcript_path: '/tmp/transcript.jsonl',
				cwd: worktree,
				tool_name: 'Bash',
				tool_input: input,
				tool_use_id: 'tool-use',
			},
			'tool-use',
			{ signal: new AbortController().signal },
		);
		return 'hookSpecificOutput' in output ? output.hookSpecificOutput : undefined;
	}

	const leaving = { command: 'pnpm test:e2e', dangerouslyDisableSandbox: true };

	it.each([undefined, profile('agent', 'auto'), profile('agent', 'sandboxed')])(
		'%o asks before a command leaves the sandbox',
		async (runProfile) => {
			expect(await confine(runProfile, leaving)).toMatchObject({
				permissionDecision: 'ask',
				permissionDecisionReason: expect.stringContaining("outside Malini's sandbox"),
			});
		},
	);

	it('lets full access leave without asking, carrying a pass the run script spends', async () => {
		expect(await confine(profile('agent', 'full'), leaving)).toMatchObject({
			permissionDecision: 'allow',
			updatedInput: { command: ': pass; pnpm test:e2e', dangerouslyDisableSandbox: true },
		});
	});

	it.each([undefined, profile('agent', 'auto'), profile('agent', 'sandboxed')])(
		'%o lets a command out without asking once the user allowed it for this chat',
		async (runProfile) => {
			expect(await confine(runProfile, leaving, true)).toMatchObject({
				permissionDecision: 'allow',
				updatedInput: { command: ': pass; pnpm test:e2e', dangerouslyDisableSandbox: true },
			});
		},
	);

	it('still asks in plan mode after the user allowed it for this chat', async () => {
		expect(await confine(profile('plan', 'auto'), leaving, true)).toMatchObject({
			permissionDecision: 'ask',
		});
	});

	it('runs every other command of sandboxed access unasked, and leaves the rest to auto mode', async () => {
		expect(await confine(profile('agent', 'sandboxed'), { command: 'pnpm test' })).toMatchObject({
			permissionDecision: 'allow',
		});
		expect(await confine(profile('plan', 'sandboxed'), { command: 'pnpm test' })).toBeUndefined();
		expect(await confine(profile('agent', 'auto'), { command: 'pnpm test' })).toBeUndefined();
		expect(await confine(profile('agent', 'full'), { command: 'pnpm test' })).toBeUndefined();
	});
});

describe('steerToMalini', () => {
	async function steer(command: string) {
		const output = await steerToMalini(
			{
				hook_event_name: 'PreToolUse',
				session_id: 'session',
				transcript_path: '/tmp/transcript.jsonl',
				cwd: worktree,
				tool_name: 'Bash',
				tool_input: { command },
				tool_use_id: 'tool-use',
			},
			'tool-use',
			{ signal: new AbortController().signal },
		);
		return 'hookSpecificOutput' in output ? output.hookSpecificOutput : undefined;
	}

	it('points a refused branch or worktree change at a new workstream', async () => {
		for (const command of [
			'git checkout -q -b fix/language v0.17.5',
			'git worktree add ../fork v0.17.5',
		]) {
			expect(await steer(command)).toMatchObject({
				permissionDecision: 'deny',
				permissionDecisionReason: expect.stringContaining('`workstreams_create`'),
			});
		}
	});

	it('points a refused commit at the Open draft automation and rules out workarounds', async () => {
		const output = await steer('git commit -am fix');
		expect(output).toMatchObject({ permissionDecision: 'deny' });
		expect(output).toMatchObject({
			permissionDecisionReason: expect.stringContaining('Open draft or Merge automation'),
		});
		expect(output).toMatchObject({ permissionDecisionReason: expect.stringContaining('gh api') });
	});

	it('lets a clone run and tells the agent to change its code in a workstream', async () => {
		for (const command of [
			'git clone https://github.com/acme/fork /tmp/fork',
			'gh repo clone acme/fork',
			'gh repo fork upstream/lib --clone',
		]) {
			const output = await steer(command);
			expect(output).not.toHaveProperty('permissionDecision');
			expect(output).toMatchObject({
				additionalContext: expect.stringContaining('`repositories_clone`'),
			});
		}
		expect(await steer('git status')).toBeUndefined();
	});

	it("points another browser at Malini's browser tools and leaves a project's tests alone", async () => {
		for (const command of [
			'agent-browser open http://localhost:5173',
			'npx -y agent-browser snapshot -i',
			'"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --screenshot',
			'pnpm exec playwright screenshot http://localhost:5173 shot.png',
			'cd site && open http://localhost:4321',
			'xdg-open http://localhost:5173',
			'start http://localhost:3000',
		]) {
			expect(await steer(command)).toMatchObject({
				permissionDecision: 'deny',
				permissionDecisionReason: expect.stringContaining('`browser_open`'),
			});
		}
		for (const command of [
			'pnpm exec playwright test tests/e2e',
			'npx playwright install chromium',
			'grep -rn agent-browser docs',
			'open -R build/app.zip',
		]) {
			expect(await steer(command)).toBeUndefined();
		}
	});

	it('names the machine a page leaves for another app on', async () => {
		expect((['darwin', 'win32', 'linux', 'freebsd'] as const).map(machineWord)).toEqual([
			'Mac',
			'PC',
			'computer',
			'computer',
		]);
		expect(await steer('xdg-open http://localhost:5173')).toMatchObject({
			permissionDecisionReason: expect.stringContaining(
				`\`xdg-open\` hands the page to another app on the ${machineWord(process.platform)}. `,
			),
		});
	});
});

describe('the report of what the sandbox blocked', () => {
	const blocked = (process: string, operation: string, target: string) => ({
		tag: 'malini-sandbox-test',
		process,
		operation,
		target,
	});

	it('says nothing when only a browser engine looked up a service or a call had no address', () => {
		expect(
			sandboxBlockedContext([
				blocked('node', 'network-outbound', ''),
				blocked('Electron Helper', 'mach-lookup', 'com.apple.storekitagent'),
			]),
		).toBeNull();
	});

	it('names only the blocks that can break a command, and tells Claude how to leave', () => {
		const report = sandboxBlockedContext([
			blocked('node', 'network-outbound', ''),
			blocked('ffmpeg', 'mach-lookup', 'com.apple.coremedia.videoencoder'),
		]);

		expect(report).toContain('- ffmpeg: mach-lookup com.apple.coremedia.videoencoder');
		expect(report).not.toContain('- node');
		expect(report).toContain('dangerouslyDisableSandbox: true');
	});

	it('tells Claude how to run Chrome even when its blocks never reach the report', () => {
		const report = sandboxBlockedContext([
			blocked('Google Chrome for Testing', 'mach-lookup', 'com.apple.storekitagent'),
		]);

		expect(report).toContain('--no-sandbox');
		expect(report).not.toContain('dangerouslyDisableSandbox');
	});
});
