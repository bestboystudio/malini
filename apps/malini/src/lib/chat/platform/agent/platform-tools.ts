import {
	BROWSER_AUTOPILOT_SETTING,
	browserAutopilotOf,
	type AgentReasoningEffort,
} from '$contract/agent';
import { CONTRACT_REFERENCE } from '$contract/contract-reference.generated';
import type {
	AgentActionApproval,
	AutomationDefinitionRecord,
	AutomationRunsIn,
	AutomationTrigger,
	SaveAutomationDefinitionArgs,
} from '$contract/automations';
import type { MergedPullRequest, Workstream } from '$contract/repositories';
import { SETTINGS_CATALOG, settingLink, settingPath } from '$contract/settings-catalog';
import { isSkillNameList } from '$contract/skills';
import type { MainContext } from '$main/context';
import type { MaliniDatabase } from '$main/db/driver';
import type { CommandRegistry } from '$main/ipc/registry';
import { isRecord, jsonEqual } from '$main/db/rows';
import {
	describeError,
	MaliniError,
	SHARED_ERROR_VERDICTS,
	type ErrorVerdicts,
} from '$main/errors';
import {
	activeAutomationRunForSession,
	finishAgentAction,
	automationBoundaryForSession,
	recordAgentAction,
} from '$lib/automations/automations.platform';
import { openFileForUser } from '$lib/extensions/extensions.platform';
import type { SecretsPlatform } from '$lib/secrets/secrets.platform';
import type { WidgetsPlatform } from '$lib/widgets/widgets.platform';
import { DEFAULT_AGENT_MODEL, DEFAULT_PROVIDER_ID } from '$shared/providers/providers.platform';
import {
	clonePlannedRepository,
	createPlannedWorkstream,
	getWorkstream,
	listArchivedWorkstreams,
	listRepositoryCatalog,
	listWorkstreams,
	mergedPullRequestOf,
	planRepositoryWorkstream,
	prepareStartedWorkstream,
	workstreamRepositoryName,
	type CatalogRepository,
} from '$shared/repositories/repositories.platform';
import { latestWorkstreamTurn, workstreamHasWorkingRun } from '../events.repository';
import type { ChatDeliveries } from '../deliveries.service';
import { promptsSentInChain } from '../deliveries.repository';
import { answeredApprovalsInRun } from '../interactions.repository';
import { MALINI_TOOL_PREFIX } from '../permissions.service';
import { chatTurnChainId, storedRunProfile } from '../runs.repository';
import { latestSessionForWorkstream } from '../sessions.repository';
import { parseRunProfile, type PromptsInFlight } from './commands';
import { answeredApproval, automationsNamed } from './malini-approvals.service';
import type { BridgePlatformRequest, PlatformAnswer } from './protocol';
import { persistedBridgeSession, worktreePath, type PersistedBridgeSession } from './sessions';

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const satisfies AgentReasoningEffort[];
const RUNS_IN = ['workstream', 'new-workstream'] as const satisfies AutomationRunsIn[];
const CLONE_WAIT_MS = 40_000;
const GITHUB_FULL_NAME = /^[\w.-]+\/[\w.-]+$/u;
const CLONE_URL = /^(?:https:\/\/|ssh:\/\/|file:\/\/|git@[\w.-]+:)\S+$/u;

export type PlatformRequestDeps = Pick<
	MainContext,
	'db' | 'commands' | 'events' | 'checkoutsRoot'
> &
	Readonly<{
		sending: PromptsInFlight;
		deliveries: ChatDeliveries;
		secrets?: SecretsPlatform;
		widgets?: Pick<WidgetsPlatform, 'save'>;
		nameWorkstream?: (workstreamId: string, prompt: string) => Promise<void>;
		log: (line: string) => void;
	}>;

export const SENDS_PER_CHAIN = 6;

const PLATFORM_TOOL_ERROR_VERDICTS = {
	...SHARED_ERROR_VERDICTS,
	refused: 'expected',
	'not-found': 'expected',
	busy: 'expected',
	unsupported: 'bug',
	'session-not-found': 'bug',
	'chat-start-failed': 'bug',
} as const satisfies ErrorVerdicts;

type PlatformToolErrorKind = keyof typeof PLATFORM_TOOL_ERROR_VERDICTS;

class PlatformToolError extends MaliniError<PlatformToolErrorKind> {
	constructor(kind: PlatformToolErrorKind, message: string, cause?: unknown) {
		super('PlatformToolError', PLATFORM_TOOL_ERROR_VERDICTS, kind, message, { cause });
	}
}

type Input = Readonly<Record<string, unknown>>;

export async function answerPlatformRequest(
	request: BridgePlatformRequest,
	deps: PlatformRequestDeps,
): Promise<PlatformAnswer> {
	const action = recordAgentAction(deps, {
		sessionId: request.sessionId,
		runId: request.runId,
		workstreamId: persistedBridgeSession(deps.db, request.sessionId)?.workstreamId ?? null,
		tool: request.tool,
		input: request.input,
		status: 'running',
		approval: approvalOf(deps, request),
		output: null,
	});
	try {
		const text = JSON.stringify(await runPlatformTool(request, deps));
		finishAgentAction(deps, action.id, 'succeeded', text);
		return { ok: true, text };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		finishAgentAction(deps, action.id, 'failed', message);
		return { ok: false, error: message };
	}
}

function approvalOf(
	{ db }: PlatformRequestDeps,
	request: BridgePlatformRequest,
): AgentActionApproval {
	const toolName = `${MALINI_TOOL_PREFIX}${request.tool}`;
	const answers = answeredApprovalsInRun(db, request.sessionId, request.runId).filter(
		({ requestPayload, response }) =>
			isRecord(requestPayload) &&
			requestPayload['toolName'] === toolName &&
			isRecord(response) &&
			response['decision'] === 'allow',
	);
	const exact = answers.filter(
		({ requestPayload, response }) =>
			(isRecord(requestPayload) && jsonEqual(requestPayload['input'], request.input)) ||
			(isRecord(response) && jsonEqual(response['updatedInput'], request.input)),
	);
	const response = (exact.at(-1) ?? answers.at(-1))?.response;
	return isRecord(response) ? answeredApproval(response) : 'not-needed';
}

async function runPlatformTool(
	request: BridgePlatformRequest,
	deps: PlatformRequestDeps,
): Promise<unknown> {
	const { db, commands } = deps;
	const { input } = request;
	const internetOff = automationBoundaryForSession(db, request.sessionId)?.internet === false;
	switch (request.tool) {
		case 'automations_list':
			return (await automations(commands)).map(automationSummary);
		case 'automations_save': {
			const args = automationDefinition(input, await automations(commands));
			return reviewed(
				db,
				request,
				automationSummary(await commands.call('automations.save-definition', args)),
			);
		}
		case 'automations_run': {
			const session = requestSession(db, request);
			const automation = findAutomation(
				await automations(commands),
				requiredText(input, 'automation'),
			);
			if (internetOff && automation.boundary.internet) {
				throw refusesInternet(`Running “${automation.name}” reaches`);
			}
			const context = text(input, 'context');
			if (context !== undefined && automation.boundary.chats === 'none') {
				throw new PlatformToolError(
					'refused',
					`${automation.name} does not see your chats, so it takes no \`context\` from one. Run it without \`context\`, or ask the user to let it see the chat that started it on its page in Automations.`,
				);
			}
			const parent = activeAutomationRunForSession(db, request.sessionId);
			const workstream = text(input, 'workstream');
			const run = await commands.call('automations.run', {
				definitionId: automation.id,
				workstreamId:
					workstream === undefined
						? session.workstreamId
						: findWorkstream(listWorkstreams(db), workstream).id,
				...(context === undefined ? {} : { context }),
				...(parent ? { parentRunId: parent.id } : {}),
				chatSessionId: request.sessionId,
				chatAfterRunId: request.runId,
			});
			return {
				id: run.id,
				automation: run.title,
				status: run.status,
				workstreamId: run.workstreamId,
			};
		}
		case 'events_list':
			return CONTRACT_REFERENCE.events;
		case 'repositories_list':
			return (await listRepositoryCatalog(db)).map(repositorySummary);
		case 'repositories_clone':
			if (internetOff) throw refusesInternet('Cloning a repository reaches');
			return cloneRepository(deps, requiredText(input, 'repository'));
		case 'repositories_hide': {
			const repository = findRepository(
				await listRepositoryCatalog(db),
				requiredText(input, 'repository'),
			);
			await commands.call('repositories.set-hidden', { repoId: repository.id, hidden: true });
			return { ...repositorySummary(repository), hidden: true };
		}
		case 'workstreams_list': {
			const { workstreamId } = requestSession(db, request);
			const seesChats =
				(automationBoundaryForSession(db, request.sessionId)?.chats ?? 'all') === 'all';
			const catalog = await listRepositoryCatalog(db);
			const reference = text(input, 'repository');
			const only = reference === undefined ? null : findRepository(catalog, reference);
			const listed = (workstream: Workstream): boolean =>
				only === null || only.projectIds.includes(workstream.projectId);
			const open = listWorkstreams(db)
				.filter(listed)
				.map((workstream) => ({
					...workstreamSummary(workstream, catalog),
					current: workstream.id === workstreamId,
					...workstreamStanding(db, workstream.id, seesChats),
				}));
			const finished = listArchivedWorkstreams(db)
				.filter((workstream) => workstream.startedBy === workstreamId && listed(workstream))
				.map((workstream) => ({
					...workstreamSummary(workstream, catalog),
					archived: true,
					merged: workstream.mergedPullRequest,
				}));
			return [...open, ...finished];
		}
		case 'workstreams_create':
			if (internetOff) throw refusesInternet('Starting a workstream and its chat reaches');
			return createWorkstream(deps, request);
		case 'workstreams_send':
			if (internetOff) throw refusesInternet('Sending a prompt to another chat reaches');
			return sendToWorkstream(deps, request);
		case 'workstreams_archive': {
			const { workstreamId } = requestSession(db, request);
			const workstream = findWorkstream(listWorkstreams(db), requiredText(input, 'workstream'));
			if (workstream.id === workstreamId) {
				throw new PlatformToolError(
					'refused',
					'This chat runs in that workstream, so you cannot archive it. The user archives it from the sidebar.',
				);
			}
			const { savedWork } = await commands.call('repositories.archive-workstream', {
				workstreamId: workstream.id,
			});
			return { id: workstream.id, name: workstream.name, archived: true, savedWork };
		}
		case 'files_open': {
			const { workstreamId } = requestSession(db, request);
			return openFileForUser(deps, {
				workstreamId,
				worktree: worktreePath(deps.checkoutsRoot, workstreamId),
				path: requiredText(input, 'path'),
				line: lineNumber(input, 'line'),
			});
		}
		case 'secrets_request': {
			const { secrets } = deps;
			if (!secrets)
				throw new PlatformToolError('unsupported', 'Malini cannot keep secrets in this build.');
			const { workstreamId } = requestSession(db, request);
			return secrets.request({
				sessionId: request.sessionId,
				repository: await workstreamRepositoryName(db, workstreamId),
				names: input['names'],
				why: input['why'],
			});
		}
		case 'settings_set': {
			requestSession(db, request);
			const value = requiredText(input, 'value');
			if (input['setting'] !== 'browser-autopilot' || browserAutopilotOf(value) !== value) {
				throw new PlatformToolError(
					'refused',
					'settings_set changes only browser-autopilot, to always, ask or never.',
				);
			}
			await commands.call('app.set-setting', { key: BROWSER_AUTOPILOT_SETTING, value });
			return { setting: 'browser-autopilot', value };
		}
		case 'settings_list': {
			requestSession(db, request);
			const stored = await commands.call('app.list-settings', undefined);
			return SETTINGS_CATALOG.map((entry) => ({
				id: entry.id,
				path: settingPath(entry),
				line: entry.line,
				terms: entry.terms,
				value: entry.key === undefined ? undefined : (stored[entry.key] ?? entry.default),
				link: settingLink(entry),
			}));
		}
		case 'widgets_save':
			if (internetOff && isRecord(input['source'])) {
				throw refusesInternet('Reading a widget source reaches');
			}
			return saveWidget(deps, request);
	}
}

async function saveWidget(
	{ db, widgets }: PlatformRequestDeps,
	request: BridgePlatformRequest,
): Promise<unknown> {
	if (!widgets)
		throw new PlatformToolError('unsupported', 'Malini cannot save widgets in this build.');
	const { workstreamId } = requestSession(db, request);
	return widgets.save(workstreamId, request.input);
}

async function cloneRepository(
	{ db, commands }: PlatformRequestDeps,
	reference: string,
): Promise<unknown> {
	const { repository } = await commands.call('repositories.connect', {
		source: { kind: 'clone-url', url: cloneUrl(reference) },
	});
	const plan = await planRepositoryWorkstream(db, repository.id);
	if (!plan)
		throw new PlatformToolError('not-found', `${repository.fullName} is no longer in Malini.`);
	const cloned = await settledWithin(clonePlannedRepository(commands, plan), CLONE_WAIT_MS);
	return {
		id: repository.id,
		name: repository.fullName,
		defaultBranch: repository.defaultBranch,
		cloned: cloned !== null,
		hidden: false,
	};
}

async function createWorkstream(
	deps: PlatformRequestDeps,
	request: BridgePlatformRequest,
): Promise<unknown> {
	const { db, commands, sending, deliveries, log } = deps;
	const { input } = request;
	const prompt = requiredText(input, 'prompt');
	const base = text(input, 'base') ?? null;
	const wake = flag(input, 'wake');
	const source = requestSession(db, request);
	const repository = findRepository(
		await listRepositoryCatalog(db),
		requiredText(input, 'repository'),
	);
	const plan = await planRepositoryWorkstream(db, repository.id);
	if (!plan)
		throw new PlatformToolError('not-found', `${repository.fullName} is no longer in Malini.`);
	const projectRepoPath = await settledWithin(
		clonePlannedRepository(commands, plan),
		CLONE_WAIT_MS,
	);
	if (projectRepoPath === null) {
		throw new PlatformToolError(
			'busy',
			`Malini is still cloning ${repository.fullName}. Call repositories_clone to wait for it, then workstreams_create again.`,
		);
	}
	const baseBranch = await createPlannedWorkstream(
		commands,
		plan,
		projectRepoPath,
		base,
		source.workstreamId,
	);
	const { workstreamId } = plan;
	const naming = deps.nameWorkstream?.(workstreamId, prompt).catch((error: unknown) => {
		log(`agent: could not name \`${workstreamId}\`: ${describeError(error)}`);
	});
	const settingUp = prepareStartedWorkstream(deps, workstreamId, (line) => log(`agent: ${line}`));
	let chat: string;
	try {
		chat = await commands.call('chat.start-session', {
			workstreamId,
			origin: 'user',
			provider: source.provider,
			...(source.model === null ? {} : { model: source.model }),
		});
	} catch (error) {
		throw new PlatformToolError(
			'chat-start-failed',
			`Malini started the workstream “${plan.name}” (\`${workstreamId}\`) but could not start its chat, so it did not send the prompt: ${describeError(error)}. Do not start it again.`,
			error,
		);
	}
	const sessionId = chat;
	deliveries.hold(sessionId);
	await deliveries.deliver({
		sessionId,
		kind: 'prompt',
		prompt,
		fromSessionId: request.sessionId,
		fromWorkstreamId: source.workstreamId,
		profile: parseRunProfile(storedRunProfile(db, request.runId)),
		chainId: chatTurnChainId(db, request.runId),
		wake,
	});
	void sending.during(workstreamId, async () => {
		await settingUp;
		try {
			await deliveries.release(sessionId);
		} catch (error) {
			log(`agent: could not send the first prompt in \`${workstreamId}\`: ${describeError(error)}`);
		}
	});
	await naming;
	return {
		id: workstreamId,
		name: getWorkstream(db, workstreamId)?.name ?? plan.name,
		repository: repository.fullName,
		branch: plan.branch,
		baseBranch,
		...(base === null ? {} : { base }),
		chat,
	};
}

async function sendToWorkstream(
	{ db, deliveries }: PlatformRequestDeps,
	request: BridgePlatformRequest,
): Promise<unknown> {
	const { input } = request;
	const prompt = requiredText(input, 'prompt');
	const wake = flag(input, 'wake');
	const source = requestSession(db, request);
	const workstream = findWorkstream(listWorkstreams(db), requiredText(input, 'workstream'));
	if (workstream.startedBy !== source.workstreamId) {
		throw new PlatformToolError(
			'refused',
			`This chat did not start “${workstream.name}”, so it sends no prompt there. Send prompts only to the workstreams this chat started, as workstreams_list shows in startedBy.`,
		);
	}
	const chat = latestSessionForWorkstream(db, workstream.id);
	if (!chat)
		throw new PlatformToolError(
			'not-found',
			`“${workstream.name}” has no chat to send the prompt to.`,
		);
	const chainId = chatTurnChainId(db, request.runId);
	if (
		chainId !== null &&
		promptsSentInChain(db, request.sessionId, chat.id, chainId) >= SENDS_PER_CHAIN
	) {
		throw new PlatformToolError(
			'refused',
			`You already sent “${workstream.name}” ${SENDS_PER_CHAIN} prompts since the user last wrote, so Malini did not send this one. Put it in your Needs line to ask the user whether to keep going.`,
		);
	}
	const delivery = await deliveries.deliver({
		sessionId: chat.id,
		kind: 'prompt',
		prompt,
		fromSessionId: request.sessionId,
		fromWorkstreamId: source.workstreamId,
		chainId,
		wake,
	});
	return {
		id: workstream.id,
		name: workstream.name,
		chat: chat.id,
		delivery: {
			id: delivery.id,
			status: delivery.status,
			...(delivery.detail ? { detail: delivery.detail } : {}),
		},
	};
}

function workstreamStanding(
	db: MaliniDatabase,
	workstreamId: string,
	seesChats: boolean,
): Readonly<{
	working: boolean;
	outcome: string | null;
	needs: string | null;
	merged: MergedPullRequest | null;
}> {
	const turn = seesChats ? latestWorkstreamTurn(db, workstreamId) : null;
	return {
		working: workstreamHasWorkingRun(db, workstreamId),
		outcome: turn?.outcome ?? null,
		needs: turn?.need ?? null,
		merged: mergedPullRequestOf(db, workstreamId),
	};
}

function cloneUrl(reference: string): string {
	if (GITHUB_FULL_NAME.test(reference)) return `https://github.com/${reference}.git`;
	if (CLONE_URL.test(reference)) return reference;
	throw new PlatformToolError(
		'invalid-argument',
		'`repository` must be owner/name, or a git URL that starts with https://, ssh://, file:// or git@.',
	);
}

async function settledWithin<T>(work: Promise<T>, ms: number): Promise<T | null> {
	work.catch(() => undefined);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), ms);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

function repositorySummary(repository: CatalogRepository): Readonly<Record<string, unknown>> {
	return {
		id: repository.id,
		name: repository.fullName,
		defaultBranch: repository.defaultBranch,
		cloned: repository.projectIds.length > 0,
		hidden: repository.hidden,
	};
}

function workstreamSummary(
	workstream: Workstream,
	catalog: readonly CatalogRepository[],
): Readonly<Record<string, unknown>> {
	return {
		id: workstream.id,
		name: workstream.name,
		repository:
			catalog.find((repository) => repository.projectIds.includes(workstream.projectId))
				?.fullName ?? null,
		branch: workstream.branch,
		baseBranch: workstream.baseBranch,
		startedBy: workstream.startedBy,
	};
}

function findRepository(
	catalog: readonly CatalogRepository[],
	reference: string,
): CatalogRepository {
	const wanted = reference.trim().toLocaleLowerCase();
	const found = catalog.find(
		(repository) =>
			repository.id === reference || repository.fullName.toLocaleLowerCase() === wanted,
	);
	if (found) return found;
	throw new PlatformToolError(
		'not-found',
		`No repository in Malini is \`${reference}\`. Call repositories_list for them, or repositories_clone to add it.`,
	);
}

function refusesInternet(reaches: string): PlatformToolError {
	return new PlatformToolError(
		'refused',
		`${reaches} the internet, and this automation runs with its internet off. Ask the user to turn it on for this automation on its page in Automations.`,
	);
}

export function findWorkstream(workstreams: readonly Workstream[], reference: string): Workstream {
	const byId = workstreams.find((workstream) => workstream.id === reference);
	if (byId) return byId;
	const wanted = reference.trim().toLocaleLowerCase();
	const named = workstreams.filter((workstream) => workstream.name.toLocaleLowerCase() === wanted);
	const [only] = named;
	if (only && named.length === 1) return only;
	throw new PlatformToolError(
		'not-found',
		named.length > 1
			? `Several workstreams are named “${reference}”. Pass the id from workstreams_list instead.`
			: `No workstream is named or has the id “${reference}”. Call workstreams_list for them.`,
	);
}

const REVIEWED =
	'The user reviewed your change and saved the version above. Where it differs from what you sent, the user rejected or rewrote that part: keep it as saved, and do not propose it again unless they ask.';

function reviewed(
	db: MaliniDatabase,
	request: BridgePlatformRequest,
	saved: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
	const toolName = `mcp__malini__${request.tool}`;
	const byUser = answeredApprovalsInRun(db, request.sessionId, request.runId).some(
		({ requestPayload, response }) =>
			isRecord(requestPayload) &&
			requestPayload['toolName'] === toolName &&
			isRecord(response) &&
			response['decision'] === 'allow' &&
			isRecord(response['updatedInput']) &&
			jsonEqual(response['updatedInput'], request.input),
	);
	return byUser ? { ...saved, reviewedByUser: REVIEWED } : saved;
}

function requestSession(
	db: MaliniDatabase,
	request: BridgePlatformRequest,
): PersistedBridgeSession {
	const session = persistedBridgeSession(db, request.sessionId);
	if (!session)
		throw new PlatformToolError(
			'session-not-found',
			`Agent session \`${request.sessionId}\` is unknown.`,
		);
	return session;
}

function automations(commands: CommandRegistry): Promise<AutomationDefinitionRecord[]> {
	return commands.call('automations.list-definitions', undefined);
}

function automationSummary(
	automation: AutomationDefinitionRecord,
): Readonly<Record<string, unknown>> {
	const {
		id,
		name,
		instructions,
		runsIn,
		model,
		effort,
		skills,
		builtin,
		trigger,
		thenAutomationId,
		boundary,
	} = automation;
	return {
		id,
		name,
		instructions,
		runsIn,
		model,
		effort,
		skills,
		builtin,
		when: trigger?.when ?? null,
		mode: trigger?.mode ?? null,
		then: thenAutomationId,
		sees: {
			event: boundary.event,
			automationBefore: boundary.before,
			chats: boundary.chats,
			attachments: boundary.attachments,
		},
		internet: boundary.internet,
	};
}

function automationDefinition(
	input: Input,
	definitions: readonly AutomationDefinitionRecord[],
): SaveAutomationDefinitionArgs {
	const id = text(input, 'id');
	const name = text(input, 'name');
	const instructions = text(input, 'instructions');
	const model = text(input, 'model');
	const effort = oneOf(input, 'effort', EFFORTS);
	const runsIn = oneOf(input, 'runsIn', RUNS_IN);
	const when = nullableText(input, 'when');
	const then = nullableText(input, 'then');
	const skills = input['skills'];
	if (skills !== undefined && !isSkillNameList(skills)) {
		throw new PlatformToolError('invalid-argument', '`skills` must be a list of skill names.');
	}
	const existing =
		id === undefined ? undefined : definitions.find((definition) => definition.id === id);
	if (id !== undefined && !existing) {
		throw new PlatformToolError(
			'not-found',
			`No automation has the id \`${id}\`. Call automations_list for the ids.`,
		);
	}
	const links = {
		...(skills === undefined ? {} : { skills }),
		...(when === undefined ? {} : { trigger: trigger(when, existing?.trigger ?? null) }),
		...(then === undefined
			? {}
			: { thenAutomationId: then && findAutomation(definitions, then).id }),
	};
	if (!existing) {
		if (name === undefined || instructions === undefined) {
			throw new PlatformToolError(
				'invalid-argument',
				'To create an automation, pass its name and instructions.',
			);
		}
		return {
			name,
			instructions,
			provider: DEFAULT_PROVIDER_ID,
			model: model ?? DEFAULT_AGENT_MODEL,
			effort: effort ?? 'high',
			runsIn: runsIn ?? 'workstream',
			...links,
		};
	}
	return {
		id: existing.id,
		name: name ?? existing.name,
		instructions: instructions ?? existing.instructions,
		provider: existing.provider,
		model: model ?? existing.model,
		effort: effort ?? existing.effort,
		runsIn: runsIn ?? existing.runsIn,
		...links,
	};
}

function trigger(when: string | null, current: AutomationTrigger | null): AutomationTrigger | null {
	return when === null ? null : { when, mode: current?.mode ?? 'off' };
}

function findAutomation(
	definitions: readonly AutomationDefinitionRecord[],
	reference: string,
): AutomationDefinitionRecord {
	const named = automationsNamed(definitions, reference);
	const [only] = named;
	if (only && named.length === 1) return only;
	throw new PlatformToolError(
		'not-found',
		named.length > 1
			? `Several automations are named “${reference}”. Pass the id from automations_list instead.`
			: `No automation is named or has the id “${reference}”. Call automations_list for the automations.`,
	);
}

function text(input: Input, key: string): string | undefined {
	const value = input[key];
	if (value === undefined) return undefined;
	if (typeof value !== 'string')
		throw new PlatformToolError('invalid-argument', `\`${key}\` must be a string.`);
	return value;
}

function nullableText(input: Input, key: string): string | null | undefined {
	return input[key] === null ? null : text(input, key);
}

function requiredText(input: Input, key: string): string {
	const value = text(input, key);
	if (value === undefined)
		throw new PlatformToolError('invalid-argument', `\`${key}\` is required.`);
	return value;
}

function flag(input: Input, key: string): boolean {
	const value = input[key] ?? false;
	if (typeof value !== 'boolean')
		throw new PlatformToolError('invalid-argument', `\`${key}\` must be true or false.`);
	return value;
}

function lineNumber(input: Input, key: string): number | null {
	const value = input[key];
	if (value === undefined) return null;
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
		throw new PlatformToolError('invalid-argument', `\`${key}\` must be a line number from 1.`);
	}
	return value;
}

function oneOf<T extends string>(input: Input, key: string, values: readonly T[]): T | undefined {
	const value = input[key];
	if (value === undefined) return undefined;
	const match = values.find((candidate) => candidate === value);
	if (match === undefined)
		throw new PlatformToolError(
			'invalid-argument',
			`\`${key}\` must be one of ${values.join(', ')}.`,
		);
	return match;
}
