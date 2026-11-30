import { expect, test } from 'vitest';
import {
	AUTOMATED_PULL_REQUEST_METADATA_LIMITS,
	automatedPullRequestMetadata,
	type PullRequestCredit,
} from '$shared/repositories/domain/pull-request-metadata';

test('never publishes an absolute path: workstream paths turn relative, others shrink to a name', () => {
	const workstreamPath = '/Users/someone/Library/Application Support/malini/workstreams/01ABC';
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/01ABC',
		baseBranch: 'main',
		workstreamPath,
		changedPaths: [`${workstreamPath}/src/a.ts`, 'src/b.ts'],
		context: {
			runSummaries: [
				`Saved the plan to /Users/someone/.claude/plans/plan.md and ${workstreamPath}/docs/x.md`,
			],
			events: [
				{
					kind: 'validation',
					status: 'passed',
					label: `cd "${workstreamPath}" && corepack pnpm check`,
				},
				{
					kind: 'validation',
					status: 'passed',
					label: `cd "${workstreamPath}/packages/agent-bridge" && npx vitest run`,
				},
				{
					kind: 'validation',
					status: 'passed',
					label: 'node /tmp/probe/build.mjs --check 2>/dev/null',
				},
			],
		},
	});

	const published = `${metadata.title}\n${metadata.commitMessage}\n${metadata.body}`;
	expect(published).not.toMatch(/\/Users|someone|Application Support|\/tmp/u);
	expect(metadata.body).toMatch(/Passed - Validation: corepack pnpm check$/mu);
	expect(metadata.body).toMatch(
		/Passed - Validation: cd "packages\/agent-bridge" && npx vitest run/u,
	);
	expect(metadata.body).toMatch(/Passed - Validation: node build\.mjs --check 2\\>\/dev\/null/u);
	expect(metadata.body).toMatch(/`src\/a\.ts`/u);
	expect(metadata.body).toMatch(/plan\.md and docs\/x\.md/u);
});

test('derives useful PR and commit metadata from session, repository, and validation context', () => {
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/automatic-pr-workflow',
		baseBranch: 'main',
		changedPaths: ['src/workflow.ts', 'README.md', 'src/workflow.ts'],
		context: {
			runSummaries: ['Create pull requests in one click and keep review status inside malini.'],
			events: [
				{ kind: 'validation', label: 'Repository unit tests', status: 'passed' },
				{
					kind: 'terminal',
					label: 'pnpm check',
					status: 'completed',
					detail: '0 errors',
				},
			],
		},
	});

	expect(metadata.title).toBe(
		'Create pull requests in one click and keep review status inside malini',
	);
	expect(metadata.commitMessage).toBe(metadata.title);
	expect(metadata.body).toMatch(/Create pull requests in one click/u);
	expect(metadata.body).toMatch(/`malini\/automatic-pr-workflow` against `main`/u);
	expect(metadata.body.indexOf('`README.md`')).toBeLessThan(
		metadata.body.indexOf('`src/workflow.ts`'),
	);
	expect(metadata.body.match(/src\/workflow\.ts/gu)?.length).toBe(1);
	expect(metadata.body).toMatch(/Passed - Validation: Repository unit tests/u);
	expect(metadata.body).toMatch(/Completed - Terminal: pnpm check - 0 errors/u);
});

test('titles the pull request after the whole branch and commits under the latest change', () => {
	const input = {
		branch: 'malini/workstream-1',
		baseBranch: 'main',
		changedPaths: ['src/clone.ts'],
		context: {
			runSummaries: ['fix(repositories): accept SSH clone URLs'],
			pullRequestTitle: 'feat(repositories): clone over SSH and HTTPS',
		},
	} as const;

	const metadata = automatedPullRequestMetadata(input);

	expect(metadata.title).toBe('feat(repositories): clone over SSH and HTTPS');
	expect(metadata.commitMessage).toBe('fix(repositories): accept SSH clone URLs');
	expect(metadata.body).toMatch(/## Summary\n\nfeat\(repositories\): clone over SSH and HTTPS\n/u);

	const withoutBranchTitle = automatedPullRequestMetadata({
		...input,
		context: { runSummaries: input.context.runSummaries },
	});
	expect(withoutBranchTitle.title).toBe('fix(repositories): accept SSH clone URLs');
	expect(withoutBranchTitle.body).toMatch(
		/## Summary\n\nfix\(repositories\): accept SSH clone URLs\n/u,
	);
});

test("commits under an automation's Commit: line, and titles after the user's work only", () => {
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/workstream-1',
		baseBranch: 'main',
		changedPaths: ['src/search.ts'],
		context: {
			runSummaries: ['feat(search): add search to the header'],
			commitLine: 'fix(search): keep the header query',
			latestRunId: 'run-fix',
		},
	});

	expect(metadata.commitMessage).toBe('fix(search): keep the header query');
	expect(metadata.commitRun).toEqual({
		id: 'run-fix',
		messageIfAlreadyCommitted: 'Update search.ts',
	});
	expect(metadata.title).toBe('feat(search): add search to the header');
	expect(metadata.body).toMatch(/## Summary\n\nfeat\(search\): add search to the header\n/u);
});

test('without authored lines, commits and titles under the changed files', () => {
	const input = {
		branch: 'malini/01J2D8F8AC634774504B54E93A',
		baseBranch: 'main',
		changedPaths: ['src/search.ts'],
		context: {},
	} as const;
	const metadata = automatedPullRequestMetadata(input);

	expect(metadata.commitMessage).toBe('Update search.ts');
	expect(metadata.title).toBe('Update search.ts');
	expect(metadata.body).toMatch(/## Summary\n\nUpdate search\.ts\n/u);
	expect(
		automatedPullRequestMetadata({
			...input,
			context: { ...input.context, pullRequestTitle: 'fix(chat): commit under the Commit line' },
		}).commitMessage,
	).toBe('fix(chat): commit under the Commit line');
});

test('falls back deterministically to the branch and changed paths', () => {
	const input = {
		branch: 'feature/keyboard-navigation',
		baseBranch: 'main',
		changedPaths: ['src/z.ts', 'src/a.ts'],
	} as const;
	const first = automatedPullRequestMetadata(input);
	const second = automatedPullRequestMetadata({
		...input,
		changedPaths: [...input.changedPaths].reverse(),
	});

	expect(first.title).toBe('Keyboard navigation');
	expect(first).toEqual(second);
	expect(first.body.indexOf('`src/a.ts`')).toBeLessThan(first.body.indexOf('`src/z.ts`'));
});

test('removes terminal controls, bidi overrides, markdown injection, credentials, and common tokens', () => {
	const metadata = automatedPullRequestMetadata({
		branch: 'feature/safe',
		baseBranch: 'main',
		changedPaths: ['src/`unsafe`.ts'],
		context: {
			pullRequestTitle: '# Ship\u001b[31m this\u202e now\nsecret=visible',
			runSummaries: [
				'Use **safe** output with Bearer private-token and https://user:pass@example.test/path',
			],
			events: [
				{
					kind: 'terminal',
					label: 'api_key=super-secret',
					detail: 'ghp_1234567890abcdef',
				},
			],
		},
	});

	expect(metadata.title).not.toMatch(/[\n\r\u001b\u202e]/u);
	expect(`${metadata.title}\n${metadata.commitMessage}\n${metadata.body}`).not.toMatch(
		/private-token|super-secret|user:pass|ghp_/u,
	);
	expect(metadata.commitMessage).toContain('Bearer [redacted]');
	expect(metadata.body).toContain('\\# Ship this now secret=\\[redacted\\]');
	expect(metadata.body).toContain('api_key=\\[redacted\\]');
});

test('bounds every field and limits untrusted context fan-out', () => {
	const metadata = automatedPullRequestMetadata({
		branch: `feature/${'b'.repeat(1_000)}`,
		baseBranch: 'm'.repeat(1_000),
		changedPaths: Array.from({ length: 80 }, (_, index) => `src/${index}-${'p'.repeat(500)}.ts`),
		context: {
			pullRequestTitle: '😀'.repeat(500),
			runSummaries: Array.from({ length: 50 }, (_, index) => `summary ${index} ${'x'.repeat(500)}`),
			events: Array.from({ length: 50 }, (_, index) => ({
				kind: 'validation' as const,
				label: `validation ${index} ${'y'.repeat(500)}`,
				status: 'passed' as const,
			})),
		},
	});

	expect(Array.from(metadata.title).length).toBeLessThanOrEqual(
		AUTOMATED_PULL_REQUEST_METADATA_LIMITS.title,
	);
	expect(Array.from(metadata.commitMessage).length).toBeLessThanOrEqual(
		AUTOMATED_PULL_REQUEST_METADATA_LIMITS.commitMessage,
	);
	expect(Array.from(metadata.body).length).toBeLessThanOrEqual(
		AUTOMATED_PULL_REQUEST_METADATA_LIMITS.body,
	);
	expect(metadata.body.match(/Passed - Validation:/gu)?.length).toBe(8);
	expect(metadata.body).toMatch(/68 more changed path\(s\)/u);
});

const PARITY_RUN = Object.freeze({
	summary:
		'Created `PARITY-CHECK.md` with the requested line and added `README.md` containing the requested marker, since no repository-root README previously existed.',
});

test('states what the run did, cut at a word', () => {
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/parity-e2e',
		baseBranch: 'main',
		changedPaths: ['PARITY-CHECK.md', 'README.md'],
		context: { runSummaries: [PARITY_RUN.summary] },
	});

	expect(metadata.title).toBe(
		'Created `PARITY-CHECK.md` with the requested line and added `README.md` containing the requested…',
	);
	expect(metadata.commitMessage).toBe(metadata.title);
	expect(metadata.title).not.toMatch(/\s\d+$/u);
	expect(metadata.commitMessage).not.toMatch(/\s\d+$/u);
});

test('gives two commits in one chat session subjects that describe their own work', () => {
	const branch = { branch: 'malini/parity-e2e', baseBranch: 'main' } as const;
	const firstSummary = 'Created PARITY-CHECK.md and appended the marker line to README.md.';
	const first = automatedPullRequestMetadata({
		...branch,
		changedPaths: ['PARITY-CHECK.md', 'README.md'],
		context: { runSummaries: [firstSummary] },
	});
	const second = automatedPullRequestMetadata({
		...branch,
		changedPaths: ['PARITY-CHECK.md'],
		context: {
			runSummaries: [
				firstSummary,
				'Appended a second line reading second pass to PARITY-CHECK.md.',
			],
		},
	});

	expect(first.commitMessage).toBe(
		'Created PARITY-CHECK.md and appended the marker line to README.md',
	);
	expect(second.commitMessage).toBe(
		'Appended a second line reading second pass to PARITY-CHECK.md',
	);
	expect(second.commitMessage).not.toBe(first.commitMessage);
});

test('finishes a phrase a title cut left dangling', () => {
	expect(
		automatedPullRequestMetadata({
			branch: 'main',
			baseBranch: 'main',
			changedPaths: [],
			context: { pullRequestTitle: 'Create a new file PARITY-CHECK.md at the' },
		}).title,
	).toBe('Create a new file PARITY-CHECK.md');
});

test('keeps a conventional commit subject from the agent as written', () => {
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/ws-1',
		baseBranch: 'main',
		changedPaths: ['apps/malini/src/lib/app/presentation/pages/RepositoriesPage.svelte'],
		context: { runSummaries: ['fix(repositories): accept SSH clone URLs'] },
	});
	expect(metadata.title).toBe('fix(repositories): accept SSH clone URLs');
	expect(metadata.commitMessage).toBe('fix(repositories): accept SSH clone URLs');
});

test('cuts an over-long title between words and marks the cut', () => {
	const summary =
		'Replaced the polling loop in the workstream watcher with a filesystem subscription so a rename lands immediately';
	const { title } = automatedPullRequestMetadata({
		branch: 'malini/watcher',
		baseBranch: 'main',
		changedPaths: ['src/watcher.ts'],
		context: { runSummaries: [summary] },
	});

	expect(Array.from(title).length).toBeLessThanOrEqual(
		AUTOMATED_PULL_REQUEST_METADATA_LIMITS.title,
	);
	expect(title).toMatch(/…$/u);
	const kept = title.slice(0, -1);
	expect(summary.startsWith(kept), `${kept} is not a whole prefix of the summary`).toBe(true);
	expect(summary.charAt(kept.length), `${kept} stopped inside a word`).toBe(' ');
});

test('lets an agent summary render as prose while refusing injected structure', () => {
	const summary =
		'Created `PARITY-CHECK.md` with **one** line, since no repository-root README existed.';
	const metadata = automatedPullRequestMetadata({
		branch: 'malini/markdown',
		baseBranch: 'main',
		changedPaths: ['PARITY-CHECK.md'],
		context: {
			runSummaries: [summary],
			events: [
				{
					kind: 'validation',
					label: '## Injected heading',
					status: 'passed',
					detail: '- [Approve](https://evil.test) for @maintainer about #40 <img src=x>',
				},
			],
		},
	});

	expect(metadata.body).toContain(summary);
	expect(metadata.body).toContain('\\#\\# Injected heading');
	expect(metadata.body).toContain('\\- \\[Approve\\](https://evil.test)');
	expect(metadata.body).toContain('\\@maintainer');
	expect(metadata.body).toContain('\\#40');
	expect(metadata.body).toContain('\\<img src=x\\>');
});

test('ends a signed body with who cooked it, how many agents and who did the dishes, whatever the length, and an unsigned one with nothing', () => {
	const input = {
		branch: 'malini/hero',
		baseBranch: 'main',
		changedPaths: Array.from({ length: 40 }, (_, index) => `src/${'deep/'.repeat(20)}${index}.ts`),
		context: { runSummaries: ['Built the bold hero'] },
	} as const;
	const footer = (rows: string) =>
		`\n\n<details>\n<summary>🧑‍🍳 <sub>Cooked with <a href="https://bestboy.dev/malini">Malini</a></sub></summary>\n<table>\n${rows}<tr><td>Dishes</td><td>Agents did em</td></tr>\n</table>\n</details>`;
	const ending = (credit: PullRequestCredit, rows: string) => {
		const body = automatedPullRequestMetadata({ ...input, credit }).body;
		expect(body.length).toBeLessThanOrEqual(AUTOMATED_PULL_REQUEST_METADATA_LIMITS.body);
		return [body.slice(-footer(rows).length), footer(rows)];
	};

	const chef = '<tr><td>Chef</td><td><a href="https://bestboy.dev/@szymeo">@szymeo</a></td></tr>\n';
	const [cooked, expected] = ending(
		{ chef: { handle: 'szymeo', url: 'https://bestboy.dev/@szymeo' }, agents: 5 },
		`${chef}<tr><td>Kitchen</td><td>5 agents</td></tr>\n`,
	);
	expect(cooked).toBe(expected);
	const [unlinked, plain] = ending(
		{ chef: { handle: 'szymeo', url: 'javascript:alert(1)' }, agents: 1 },
		'<tr><td>Chef</td><td>@szymeo</td></tr>\n<tr><td>Kitchen</td><td>1 agent</td></tr>\n',
	);
	expect(unlinked).toBe(plain);
	const [nameless, bare] = ending(
		{ chef: { handle: 'bad"><script>', url: 'https://github.com/x' }, agents: 0 },
		'',
	);
	expect(nameless).toBe(bare);
	const unsigned = automatedPullRequestMetadata(input).body;
	expect(unsigned).not.toContain('<details>');
	expect(unsigned.length).toBeLessThanOrEqual(AUTOMATED_PULL_REQUEST_METADATA_LIMITS.body);
});
