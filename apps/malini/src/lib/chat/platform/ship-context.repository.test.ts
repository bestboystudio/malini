import { describe, expect, it } from 'vitest';
import { openMigratedDatabase } from '$main/db/open';
import { run } from '$main/db/rows';
import { seedWorkstream } from '$main/db/test-fixtures';
import type { MaliniDatabase } from '$main/db/driver';
import { automatedPullRequestMetadata } from '$shared/repositories/repositories.platform';
import { appendEvent } from './events.repository';
import { insertRun } from './runs.repository';
import { insertSession } from './sessions.repository';
import { workstreamShipContext } from './ship-context.repository';

const WORKSTREAM = 'ws-ship';

function session(
	db: MaliniDatabase,
	id: string,
	origin: 'user' | 'automation',
	displayName: string,
): void {
	insertSession(
		db,
		{
			id,
			workstreamId: WORKSTREAM,
			provider: 'claude',
			model: null,
			providerSessionId: null,
			status: 'idle',
			startedAt: '2026-07-10T00:00:00Z',
		},
		{ origin, displayName },
	);
}

function completedRun(
	db: MaliniDatabase,
	id: string,
	sessionId: string,
	prompt: string,
	summary: string,
	automated = false,
): void {
	insertRun(db, {
		id,
		sessionId,
		prompt,
		startedAt: '2026-07-10T00:00:00Z',
		completedAt: '2026-07-10T00:01:00Z',
		summary,
		error: null,
		automated,
	});
}

describe('workstreamShipContext', () => {
	it('describes the work the user asked for, never what automations did', () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		expect(workstreamShipContext(db, WORKSTREAM)).toEqual({});

		session(db, 'chat-old', 'user', 'Health endpoint');
		completedRun(
			db,
			'run-health',
			'chat-old',
			'Add a health endpoint',
			'Added the /health endpoint.\n\nCommit: Add the /health endpoint',
		);
		appendEvent(db, 'chat-old', 'run-health', 'command.completed', {
			runId: 'run-health',
			command: 'pnpm test > out.log',
			exitCode: 0,
		});
		appendEvent(db, 'chat-old', 'run-health', 'command.completed', {
			runId: 'run-health',
			command: 'pnpm lint',
			exitCode: 1,
		});
		completedRun(db, 'run-ack', 'chat-old', 'thanks', 'Done.');

		session(db, 'chat-new', 'user', 'Readiness probe');
		completedRun(
			db,
			'run-probe',
			'chat-new',
			'Wire [[context:src/probe.ts]] into the readiness probe',
			'Wired the readiness probe. Pull request: Add health and readiness probes',
		);
		completedRun(db, 'run-undone', 'chat-new', 'Rename everything', 'Renamed every module');
		run(db, "UPDATE agent_runs SET obsoleted_at = '2026-07-10T00:02:00Z' WHERE id = 'run-undone'");

		session(db, 'automation', 'automation', 'Fix checks');
		completedRun(
			db,
			'run-automation',
			'automation',
			'Fix the failing checks',
			'Fixed the lint errors',
			true,
		);
		completedRun(db, 'run-steer', 'automation', 'Also bump the timeout', 'Bumped the CI timeout');

		expect(workstreamShipContext(db, WORKSTREAM)).toEqual({
			runSummaries: ['Add the /health endpoint'],
			commitLine: 'Add the /health endpoint',
			latestRunId: 'run-health',
			pullRequestTitle: 'Add health and readiness probes',
			events: [{ kind: 'validation', label: 'pnpm test', status: 'passed' }],
		});
		db.close();
	});

	it('keeps the words of a chat out of the pull request it writes', () => {
		const words = 'tangerine-7f3a';
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', `Cards for ${words}`);
		completedRun(
			db,
			'run-variants',
			'chat',
			`Make the card for ${words}`,
			`Two cards for ${words}.\n\n![Variant A: Compact - tight](a.png)\n![Variant B: Roomy - airy](b.png)\n\nOutcome: ${words}\nNeeds: pick one`,
		);
		completedRun(
			db,
			'run-pick',
			'chat',
			`Go with variant B (Roomy).\nWhy: ${words}`,
			`- Changed: the roomy card for ${words}\n\nOutcome: ${words}\nNeeds: ${words}\nCommit: feat: add the roomy card\nPull request: feat: add the roomy card`,
		);
		appendEvent(db, 'chat', 'run-pick', 'command.completed', {
			runId: 'run-pick',
			command: 'pnpm test',
			exitCode: 0,
			output: words,
		});

		const metadata = automatedPullRequestMetadata({
			branch: 'malini/ws-ship',
			baseBranch: 'main',
			changedPaths: ['src/card.ts'],
			workstreamPath: '/tmp/ws-ship',
			context: workstreamShipContext(db, WORKSTREAM),
		});
		expect(metadata.title).toBe('feat: add the roomy card');
		expect(metadata.body).not.toMatch(/Compact|Roomy|## Decisions/u);
		expect(JSON.stringify(metadata)).not.toContain(words);
		db.close();
	});

	it('names the run the commit subject comes from, never a later reply without a Commit line', () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', 'Alpha');
		completedRun(db, 'run-alpha', 'chat', 'Add alpha', 'Commit: feat: add alpha');
		completedRun(db, 'run-beta', 'chat', 'EDIT:beta.txt', 'done');
		completedRun(db, 'run-sorry', 'chat', 'why so slow?', 'Sorry, this took far too long');

		expect(workstreamShipContext(db, WORKSTREAM)).toMatchObject({
			runSummaries: ['feat: add alpha'],
			latestRunId: 'run-alpha',
		});
		db.close();
	});

	it("commits under an automation's Commit: line, which never joins the user's summaries", () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', 'Search');
		completedRun(db, 'run-user', 'chat', 'Add search', 'Commit: feat: add search');
		session(db, 'automation', 'automation', 'Fix checks');
		completedRun(
			db,
			'run-fix',
			'automation',
			'Fix the failing checks',
			'Fixed the header test.\n\nCommit: fix(search): keep the header query',
			true,
		);
		completedRun(
			db,
			'run-quiet',
			'automation',
			'Fix the failing checks',
			'Nothing to change.',
			true,
		);

		expect(workstreamShipContext(db, WORKSTREAM)).toMatchObject({
			runSummaries: ['feat: add search'],
			commitLine: 'fix(search): keep the header query',
			latestRunId: 'run-fix',
		});
		db.close();
	});

	it('titles the pull request after the latest run that proposed a title, an automation included', () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', 'Automations panel');
		completedRun(
			db,
			'run-user',
			'chat',
			'idk why : automations',
			'Commit: x\nPull request: Idk why : automations',
		);
		session(db, 'automation', 'automation', 'Fix checks');
		completedRun(
			db,
			'run-fix',
			'automation',
			'Fix the failing checks',
			'Only the title fails the check.\n\nPull request: feat(automations): dock the Automation center',
			true,
		);
		completedRun(
			db,
			'run-quiet',
			'automation',
			'Fix the failing checks',
			'Nothing to change.',
			true,
		);

		expect(workstreamShipContext(db, WORKSTREAM)).toMatchObject({
			runSummaries: ['x'],
			latestRunId: 'run-user',
			pullRequestTitle: 'feat(automations): dock the Automation center',
		});
		db.close();
	});

	it('ships what a run malini continued after a restart did', () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', 'Automations panel');
		insertRun(db, {
			id: 'run-paused',
			sessionId: 'chat',
			prompt: 'Make every automation a one-liner',
			startedAt: '2026-07-10T00:00:00Z',
			completedAt: '2026-07-10T00:01:00Z',
			summary: null,
			error: 'paused: malini closed mid-run',
		});
		completedRun(
			db,
			'run-continued',
			'chat',
			'Malini restarted while you were working',
			'Docked the panel.\n\nCommit: Dock the automations panel\nPull request: feat: dock the automations panel',
			true,
		);

		expect(workstreamShipContext(db, WORKSTREAM)).toMatchObject({
			runSummaries: ['Dock the automations panel'],
			latestRunId: 'run-continued',
			pullRequestTitle: 'feat: dock the automations panel',
		});
		db.close();
	});

	it('carries no variant the chat offered or picked, and nothing the user typed', () => {
		const db = openMigratedDatabase(':memory:');
		seedWorkstream(db, WORKSTREAM);
		session(db, 'chat', 'user', 'Hero');
		completedRun(
			db,
			'run-offer',
			'chat',
			'Give me hero directions',
			'![Variant A: Calm](a.png)\n![Variant B: Bold](b.png)\n\nOutcome: Two directions.',
		);
		completedRun(db, 'run-undone', 'chat', 'Go with variant A (Calm).', 'Outcome: Built A.');
		run(db, "UPDATE agent_runs SET obsoleted_at = '2026-07-10T00:02:00Z' WHERE id = 'run-undone'");
		completedRun(
			db,
			'run-pick',
			'chat',
			'Go with variant B (Bold).\nWhy: darker reads better',
			'Outcome: Built B.',
		);

		expect(JSON.stringify(workstreamShipContext(db, WORKSTREAM))).not.toMatch(
			/Calm|Bold|darker|Hero/u,
		);
		db.close();
	});
});
