import {
	commitLine,
	pullRequestTitleLine,
	takeLastUnique,
	validationLabel,
} from '$lib/chat/domain/run-evidence';
import type { MaliniDatabase } from '$main/db/driver';
import { all, get, isRecord } from '$main/db/rows';
import type {
	PullRequestAutomationContext,
	PullRequestAutomationEvent,
} from '$shared/repositories/repositories.platform';
import { decodeEvent } from './events.repository';

const RUN_SUMMARY_LIMIT = 6;
const VALIDATION_EVENT_LIMIT = 12;

const WORKSTREAM_RUNS = `agent_runs r JOIN agent_sessions s ON s.id = r.session_id
	WHERE s.workstream_id = ? AND r.obsoleted_at IS NULL`;
const REPLIED = 'r.error IS NULL AND r.summary IS NOT NULL';

export function workstreamAgentCount(db: MaliniDatabase, workstreamId: string): number {
	const count = get<{ agents: number }>(
		db,
		`SELECT COUNT(DISTINCT s.id) + COALESCE(SUM(
				(SELECT SUM(t.calls) FROM agent_run_tool_calls t WHERE t.run_id = r.id AND t.tool = 'Agent')
			), 0) AS agents
		 FROM ${WORKSTREAM_RUNS}`,
		workstreamId,
	);
	return count?.agents ?? 0;
}

export function workstreamShipContext(
	db: MaliniDatabase,
	workstreamId: string,
): PullRequestAutomationContext {
	const replied = all<{ id: string; summary: string }>(
		db,
		`SELECT r.id, r.summary FROM ${WORKSTREAM_RUNS} AND s.origin = 'user' AND ${REPLIED}
		 ORDER BY r.rowid ASC`,
		workstreamId,
	);
	const runSummaries = takeLastUnique(
		replied.map(({ summary }) => commitLine(summary)),
		RUN_SUMMARY_LIMIT,
	);
	const committing = all<{ id: string; summary: string }>(
		db,
		`SELECT r.id, r.summary FROM ${WORKSTREAM_RUNS} AND s.origin IN ('user', 'automation') AND ${REPLIED}
		 ORDER BY r.rowid ASC`,
		workstreamId,
	)
		.map(({ id, summary }) => ({ id, line: commitLine(summary) }))
		.filter(({ line }) => line)
		.at(-1);
	const pullRequestTitle = all<{ summary: string }>(
		db,
		`SELECT r.summary FROM ${WORKSTREAM_RUNS} AND ${REPLIED} ORDER BY r.rowid ASC`,
		workstreamId,
	)
		.map(({ summary }) => pullRequestTitleLine(summary))
		.filter(Boolean)
		.at(-1);
	const events = validationEvents(
		db,
		replied.slice(-RUN_SUMMARY_LIMIT).map(({ id }) => id),
	);
	return {
		...(runSummaries.length > 0 ? { runSummaries } : {}),
		...(committing ? { commitLine: committing.line, latestRunId: committing.id } : {}),
		...(pullRequestTitle ? { pullRequestTitle } : {}),
		...(events.length > 0 ? { events } : {}),
	};
}

function validationEvents(
	db: MaliniDatabase,
	runIds: readonly string[],
): readonly PullRequestAutomationEvent[] {
	if (runIds.length === 0) return [];
	const labels = all<{ event: string }>(
		db,
		`SELECT event FROM agent_events
		 WHERE run_id IN (SELECT value FROM json_each(?)) AND event LIKE 'command.completed' || char(10) || '%'
		 ORDER BY seq ASC`,
		JSON.stringify(runIds),
	).map(({ event }) => passedCommandLabel(decodeEvent(event).payloadJson));
	return takeLastUnique(labels, VALIDATION_EVENT_LIMIT).map((label) => ({
		kind: 'validation',
		label,
		status: 'passed',
	}));
}

function passedCommandLabel(payloadJson: string): string {
	let payload: unknown;
	try {
		payload = JSON.parse(payloadJson);
	} catch {
		return '';
	}
	if (!isRecord(payload) || payload['exitCode'] !== 0 || typeof payload['command'] !== 'string') {
		return '';
	}
	return validationLabel(payload['command']);
}
