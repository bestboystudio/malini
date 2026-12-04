import { tool, type SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { AGENT_REASONING_EFFORTS } from '../agent-profile.js';
import { BRIDGE_MODELS } from '../generated/protocol-contract.js';
import {
	SECRET_NAME,
	type PlatformResult,
	type PlatformTool,
	type PlatformToolCall,
} from '../protocol.js';
import type { AddedMcpServer, McpServerAdder } from './mcp-servers.js';

type ToolResult = Awaited<ReturnType<SdkMcpToolDefinition['handler']>>;

export type PlatformToolRequester = (call: PlatformToolCall) => Promise<PlatformResult>;

export const PRE_APPROVED_PLATFORM_TOOLS = [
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
] as const satisfies readonly PlatformTool[];

const SHIP_ONLY_WHEN_ASKED =
	'Open draft and Merge ship work: open the first draft or merge only when the user explicitly asked in this chat to open a pull request or to merge, never on your own.';

const ASKS = 'The user approves it in the chat unless they always allow it.';

const WAKE = z
	.boolean()
	.optional()
	.describe(
		"Set true only when your next step needs this turn's result: Malini sends this chat that chat's report once the turn this prompt starts ends. Leave it out to let the work run on its own.",
	);

const AUTOMATION_TRIGGER_GRAMMAR =
	"An event trigger: `on <channel>` for any Malini event from events_list, optionally narrowed with `where <path> is <value>` or `where <path> is set`, several joined with `and`, for example `on pull-requests:ship-changed where merged is set`. Or a schedule on this Mac's clock: `every day`, `every weekday` or `every <day of the week>` `at <HH:MM>`, then `in <owner>/<repository>` for a repository, and every schedule names one, for example `every weekday at 09:00 in bestboyhq/malini`. A scheduled automation keeps its own workstream in the repository, merges the base branch into that workstream before each run, skips a time while its last run is unfinished, and runs a time it missed while the Mac slept or Malini was closed once when it is back.";

const WIDGET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function platformTools(request: PlatformToolRequester, addMcpServer: McpServerAdder) {
	const call = (tool: PlatformTool, input: Record<string, unknown>): Promise<ToolResult> =>
		platformToolResult(request, { tool, input });
	return [
		tool(
			'automations_list',
			"List the automations saved in Malini. An automation is an agent task (instructions, a model, effort and skills) or a built-in step such as Open draft or Merge. Returns JSON with each automation's id, name, its full instructions (so an edit can keep every line it does not change), runsIn (`workstream`: the workstream it is started from; `new-workstream`: a fresh workstream of the same repository), model, effort, skills, builtin, when (its event trigger or schedule, or null when it runs only when asked), mode (`off`: the trigger never starts it; `ask`: each run waits for the user; `auto`: it runs on its own; null without a trigger), then (the id of the automation that runs next after it succeeds, or null), sees (what the user lets it see: `event`, `facts` or `full`; `automationBefore`, the report of the automation before it; `chats`, `none`, `starter` or `all`; `attachments`) and internet (whether its commands reach any site, or only Anthropic).",
			{},
			() => call('automations_list', {}),
		),
		tool(
			'automations_save',
			`Create an automation in Malini, or change one by id. To create, leave out id and pass name and instructions; the other fields have defaults. To change, pass id and only the fields that change. Opening a draft pull request and merging are automations too, Open draft and Merge: to ship what an automation did, set its \`then\` to one of them. ${SHIP_ONLY_WHEN_ASKED} A trigger you add starts Off and never runs until the user turns it on in the Automations page, so say so. What an automation sees and reaches stays with the user, on its page in Automations: no tool changes it, and a new automation sees no chat. The user approves every save in the chat. Returns the saved automation as JSON.`,
			{
				id: z
					.string()
					.min(1)
					.optional()
					.describe(
						'Id of the automation to change, from automations_list. Leave out to create an automation.',
					),
				name: z
					.string()
					.min(1)
					.optional()
					.describe('Short name the user sees, for example "Update the docs". Required to create.'),
				instructions: z
					.string()
					.min(1)
					.optional()
					.describe(
						'What the agent does when the automation runs, written as a prompt to that agent. Required to create.',
					),
				model: z
					.enum(BRIDGE_MODELS)
					.optional()
					.describe('Model that runs the automation. Defaults to opus.'),
				effort: z
					.enum(AGENT_REASONING_EFFORTS)
					.optional()
					.describe('Reasoning effort of the run. Defaults to high.'),
				runsIn: z
					.enum(['workstream', 'new-workstream'])
					.optional()
					.describe(
						'`workstream` runs in the workstream it is started from; `new-workstream` creates a fresh workstream of the same repository. Defaults to workstream.',
					),
				skills: z
					.array(z.string().min(1))
					.max(500)
					.optional()
					.describe(
						'Skills the automation\'s agent loads, by name, for example ["adr"]. An empty list loads every skill that is on. Leave out to keep them.',
					),
				when: z
					.string()
					.min(1)
					.nullable()
					.optional()
					.describe(
						`When the automation starts on its own. ${AUTOMATION_TRIGGER_GRAMMAR} null for an automation that runs only when asked. Leave out to keep it.`,
					),
				then: z
					.string()
					.min(1)
					.nullable()
					.optional()
					.describe(
						'The automation that runs next, in the same workstream, once this one succeeds, with its result as context: an id or exact name from automations_list, for example "Open draft" or "Merge". null for none. Leave out to keep it.',
					),
			},
			(input) => call('automations_save', input),
		),
		tool(
			'automations_run',
			`Start an automation now. A \`workstream\` automation runs in this chat's workstream, or in \`workstream\` when you pass one, such as a workstream you started; a \`new-workstream\` automation gets a fresh workstream of that workstream's repository. It starts once that workstream's chat is idle, so Merge right after workstreams_create merges what its first turn makes, as the Merge button in its top bar does. The run shows in this chat. Automations are processes with steps, such as Merge, which waits for checks, fixes them and resolves conflicts before it merges. ${SHIP_ONLY_WHEN_ASKED} Once a workstream has an open draft, run Open draft there again after each round of follow-up work, without waiting for the user: Malini pushes it to that draft. In this chat's workstream or one it started, an automation runs without asking unless it is Merge, Open draft with no open draft to push to, or one whose Then leads to Open draft or Merge; the user approves those, and every automation elsewhere, in the chat unless they always allow it. Returns the queued run as JSON.`,
			{
				automation: z
					.string()
					.min(1)
					.describe('Id or exact name of the automation, from automations_list'),
				context: z
					.string()
					.min(1)
					.optional()
					.describe(
						'Extra context the automation gets after its instructions, for example the issue to fix. Only an automation whose sees.chats is `starter` or `all` takes it; leave it out for any other automation.',
					),
				workstream: z
					.string()
					.min(1)
					.optional()
					.describe(
						"Id or exact name of the workstream to run it in, from workstreams_list or the id workstreams_create returned. Leave out for this chat's workstream.",
					),
			},
			(input) => call('automations_run', input),
		),
		tool(
			'events_list',
			"List every event Malini emits: its channel, what it means and the TypeScript declaration of its payload. Use a channel in an automation's `when` trigger, `on <channel>`, and a payload field path in its `where` clause.",
			{},
			() => call('events_list', {}),
		),
		tool(
			'repositories_list',
			"List the repositories in Malini. Returns JSON with each repository's id, name (owner/name), default branch, clone (`cloned`, `cloning` or `not cloned`: whether Malini has it on this machine) and hidden (whether the sidebar hides it).",
			{},
			() => call('repositories_list', {}),
		),
		tool(
			'repositories_clone',
			`Add a repository to Malini and clone it on this machine, or show a hidden one again. Use it instead of git clone or gh repo clone for a repository whose code you will change, then start a workstream in it with workstreams_create. Malini clones in the background: the result's clone is \`cloned\`, or \`cloning\` when it takes longer, and repositories_list shows when it is done. ${ASKS} Returns the repository as JSON.`,
			{
				repository: z
					.string()
					.min(1)
					.describe(
						'owner/name of a GitHub repository, or a git URL (https://, ssh://, file:// or git@) to clone',
					),
			},
			(input) => call('repositories_clone', input),
		),
		tool(
			'repositories_hide',
			`Hide a repository from Malini's sidebar. Its clone and workstreams stay on disk, and repositories_clone shows it again. No tool removes a repository: that stays with the user. ${ASKS}`,
			{
				repository: z
					.string()
					.min(1)
					.describe('Id or owner/name of the repository, from repositories_list'),
			},
			(input) => call('repositories_hide', input),
		),
		tool(
			'workstreams_list',
			"List the workstreams in Malini. Returns JSON with each one's id, name, repository (owner/name), branch, base branch, startedBy (the id of the workstream whose chat started it with workstreams_create, or null), current (whether it is this chat's workstream), working (whether a chat in it is on a turn now), outcome and needs (the `Outcome:` and `Needs:` lines its last finished turn ended with, or null, and always null in an automation that does not see every chat), and merged (the pull request it merged, or null), so you see where the work you started stands without reading its code. The ones this chat's workstream started and that were archived since come last, with archived.",
			{
				repository: z
					.string()
					.min(1)
					.optional()
					.describe('Id or owner/name of a repository, to list only its workstreams'),
			},
			(input) => call('workstreams_list', input),
		),
		tool(
			'workstreams_create',
			`Start a workstream of a repository, with a chat in it that the user lands on there: its own git worktree on a fresh branch from the default branch, or from \`base\`: a tag, branch or commit such as a release. Malini clones the repository first when it has not yet, then updates the branch and installs dependencies while the sidebar shows it setting up, and sends \`prompt\` as that chat's first message once it is set up. Malini names the workstream and the chat from that prompt, records that this chat's workstream started it, and tells its chat about the other workstreams this chat started. Use it instead of git worktree, git checkout or a branch of your own to change code in another repository, such as a fork, or apart from this chat's branch. Returns the workstream as JSON with its id, name, repository, branch, base branch, base and chat, the id of that chat. When the user asked for that work shipped, run Open draft or Merge there yourself with automations_run and this id in \`workstream\`, rather than asking its chat to. A clone that takes longer fails the call: wait for it with repositories_clone, then call this again. Its chat alerts the user itself, and its turns reach this chat only when you pass \`wake\`; workstreams_list shows where it stands. It needs no approval: what a chat starts stays in its own tree.`,
			{
				repository: z
					.string()
					.min(1)
					.describe('Id or owner/name of the repository, from repositories_list'),
				prompt: z
					.string()
					.min(1)
					.describe(
						'The first message of the new chat, written as a prompt to the agent there. That agent does not see this chat, so give it the task and everything it needs.',
					),
				base: z
					.string()
					.min(1)
					.optional()
					.describe(
						"A tag, branch or full commit hash on the repository's origin to start from instead of the default branch, for example v0.17.5. Its pull request still targets the default branch.",
					),
				wake: WAKE,
			},
			(input) => call('workstreams_create', input),
		),
		tool(
			'workstreams_send',
			"Send a prompt to the chat of a workstream this chat started with workstreams_create, such as the answer to what it needs or a follow-up task. It arrives in that chat as a prompt from this chat, and that chat keeps everything it already knows. Malini delivers it at once when that chat is idle, or as soon as its turn ends, even after a restart, and prompts waiting for the same turn arrive as one. That chat's turns reach this chat only when you pass `wake`. It needs no approval. Returns the workstream, its chat and the delivery as JSON, with the delivery's status: `delivered`, or `waiting` for that chat's turn to end.",
			{
				workstream: z
					.string()
					.min(1)
					.describe(
						'Id or exact name of a workstream this chat started, from workstreams_list or the id workstreams_create returned',
					),
				prompt: z
					.string()
					.min(1)
					.describe(
						'The prompt, written to the agent there. It does not see this chat, so give it everything it needs.',
					),
				wake: WAKE,
			},
			(input) => call('workstreams_send', input),
		),
		tool(
			'workstreams_archive',
			`Archive a workstream: Malini saves its uncommitted work and branch, removes its worktree, and lists it under Archived in the sidebar, where the user can restore it. You cannot archive this chat's own workstream, and no tool deletes one. A workstream this chat started, or one those started, archives without asking; the user approves any other in the chat unless they always allow it.`,
			{
				workstream: z
					.string()
					.min(1)
					.describe('Id or exact name of the workstream, from workstreams_list'),
			},
			(input) => call('workstreams_archive', input),
		),
		tool(
			'files_open',
			"Open a file in a tab beside this chat, where the user reads and edits it. Use it when the user has to write a file you must not read or write yourself, and say in your report what goes in it; a secret never goes in a file, ask for it with secrets_request instead. Malini creates the file empty when it does not exist yet, private to the user when it is outside the worktree. Returns the path it opened and whether it created the file, never the file's contents.",
			{
				path: z
					.string()
					.min(1)
					.describe(
						'The file to open: an absolute path, a path under ~/, or a path relative to the worktree, for example ~/.config/gh/hosts.yml',
					),
				line: z
					.number()
					.int()
					.positive()
					.optional()
					.describe('The line to show and put the cursor on'),
			},
			(input) => call('files_open', input),
		),
		tool(
			'secrets_request',
			'Ask the user for secrets by name, such as an API key a command needs. Malini shows a field for each name on a card in this chat, where the user pastes the value, which Malini keeps for this repository, or for every repository when this chat has none; you never see it. It returns at once: carry on with what does not need them, ask for every name you need in one call, and when nothing else is left, end your turn with the names in `Needs:`. Once the user saves them, Malini tells you in a message, and `$NAME` is set in every command you run from then on, with its value masked as [secret] in every output. Returns the request as JSON.',
			{
				names: z
					.array(z.string().max(100).regex(SECRET_NAME))
					.min(1)
					.max(10)
					.describe(
						'The names your commands read from the environment, for example ["STRIPE_SECRET_KEY"]',
					),
				why: z
					.string()
					.min(1)
					.max(120)
					.describe(
						'The title of the card the user reads: what you need them for, in a few words, for example "To sign and notarize the release build"',
					),
			},
			(input) => call('secrets_request', input),
		),
		tool(
			'settings_set',
			"Keep what the user just answered about one Malini setting. `browser-autopilot` is who runs errands on web sites, such as making an account or getting an API key, in Malini's browser: `always` you do, `ask` you ask first each time, `never` the user does. Call it only with the answer the user gave in an AskUserQuestion, never on your own, and go on with the errand or without it in the same turn. Settings → Agents shows the new value, where the user changes it. It needs no approval. Returns the setting and its value as JSON.",
			{
				setting: z.enum(['browser-autopilot']).describe('The setting: browser-autopilot'),
				value: z
					.enum(['always', 'ask', 'never'])
					.describe('What the user picked: always, ask or never'),
			},
			(input) => call('settings_set', input),
		),
		tool(
			'settings_list',
			'List every setting Malini has: its id, its path such as Settings → Agents → Variants, one line on what it does, the words people use for it, its value where Malini keeps one, and the link that opens it. Call it when the user asks where a setting is, how to make Malini behave differently, or whether something can be turned off or changed, and whenever a setting would solve what they ask, even in sloppy words: match their words against the titles, lines and terms, since what a setting is called rarely matches what the user calls it. Point them to it with its path, its line and its link as a markdown link, `[Settings → Agents → Variants](#/settings?setting=variant-count)`, which opens Settings on that row when they click it in the chat; a setting on its own page links to that page. Never change a setting for them: only browser-autopilot has `settings_set`, for an answer they gave. It needs no approval. Returns JSON: an array of { id, path, line, terms, value, link }.',
			{},
			() => call('settings_list', {}),
		),
		tool(
			'widgets_save',
			'Save a widget: a tile on the user\'s widget board that keeps numbers in view, such as deploys, open pull requests or test coverage. Use it whenever the user asks for a widget or for numbers to keep an eye on, never an HTML page: a widget names where its data comes from, and Malini draws it. Malini keeps it in the user\'s own widgets, not in this worktree, puts it first on their board at two columns by one row and reads it at once; the user drags and resizes it there. Its source gives WidgetData JSON, and Malini picks the drawing from its fields: `value` with `unit`, `caption` and `delta` is a big number, `percent` a ring, `state` and `history` a status mark and a run strip, `rows` bars or a list, and `chart` a line or bar chart, `{"kind": "line" or "bar", "labels": [...], "series": [{"label": ..., "values": [...]}]}` with at most 3 series of 120 points. A trend gets a `chart` with the latest `value` beside it; a number that only matters now gets `value` alone. An `http` source is one request to a service\'s own API, such as PostHog\'s query API, with a fixed `method`, `headers` and JSON `body`, and its optional jq `select` turns the answer into WidgetData. An API that needs a sign-in gets `oauth` with the read-only `scopes` the request needs, such as `query:read`: each person who sees the tile presses Connect on it once and approves Malini in their browser, and Malini sends their token only to that URL\'s site. You cannot send that signed-in request yourself, so learn the answer\'s shape from the service\'s API docs or its MCP server first. Never put a key or a token in `headers`, and never ask the user for one: Malini refuses an `Authorization` or `Cookie` header, and an API whose site has no OAuth sign-in Malini can use cannot back a widget. When the first reading has `need.connect`, tell the user to press Connect on the tile. A `github` source is a `gh api` GET path with an optional jq `select`. Widgets run no scripts and call no MCP tools. An id the repository shares from its default branch is refused: change that file in this checkout and open a pull request instead. The user makes a widget a default for the repository from its menu. It needs no approval. Returns the saved widget and its first reading.',
			{
				id: z
					.string()
					.regex(WIDGET_ID)
					.max(64)
					.optional()
					.describe(
						'The file name, in kebab case, for example deploys. Leave out to make one from title. Saving the id of a widget again replaces it.',
					),
				title: z.string().min(1).max(80).describe('The name on the tile, for example "Deploys"'),
				icon: z
					.string()
					.min(1)
					.optional()
					.describe(
						"An icon from Malini's pack for the tile's header, for example workflow, pr-open, bug, trend-up, users or clock",
					),
				scope: z
					.enum(['shared', 'own'])
					.optional()
					.describe(
						'`shared`: everyone sees the same numbers, such as the deploys of main. `own`: Malini reads the source as each person, so each sees their own, such as the pull requests waiting for their review. Defaults to shared.',
					),
				source: z
					.union([
						z.strictObject({
							http: z
								.strictObject({
									url: z
										.url({ protocol: /^https?$/u })
										.describe('The API address, https, or http only on localhost'),
									method: z.enum(['GET', 'POST']).optional().describe('GET, the default, or POST'),
									headers: z
										.record(z.string(), z.string())
										.optional()
										.describe('Request headers that carry no sign-in, such as Accept'),
									body: z
										.record(z.string(), z.unknown())
										.optional()
										.describe('The JSON object a POST sends'),
									oauth: z
										.strictObject({
											scopes: z
												.array(z.string().min(1))
												.max(20)
												.optional()
												.describe(
													'The read-only OAuth scopes the request needs, for example ["query:read"]',
												),
										})
										.optional()
										.describe(
											"Sign in to the URL's site with OAuth as whoever sees the tile. Leave it out for an API that needs no sign-in",
										),
								})
								.describe('The request that gives the data'),
							select: z
								.string()
								.min(1)
								.optional()
								.describe(
									'A jq expression, as `jq -c` takes it, that turns the answer into WidgetData',
								),
						}),
						z.strictObject({
							github: z
								.string()
								.min(1)
								.describe(
									"A `gh api` GET path, where {owner} and {repo} stand for this checkout's repository, for example repos/{owner}/{repo}/actions/runs?per_page=12",
								),
							select: z
								.string()
								.min(1)
								.optional()
								.describe(
									'A jq expression, as `gh api --jq` takes it, that turns the response into WidgetData',
								),
						}),
					])
					.describe(
						'Where the data comes from: an `http` request or a `github` path, each with `select`',
					),
				refresh: z
					.object({
						every: z
							.number()
							.int()
							.min(15)
							.max(86_400)
							.optional()
							.describe('Seconds between reads, from 15 to a day. Defaults to 300.'),
						on: z
							.array(z.string().min(1))
							.optional()
							.describe(
								'Malini event channels from events_list that read it again at once, for example ["pull-requests:ship-changed"]',
							),
					})
					.optional()
					.describe('When Malini reads the source again'),
				url: z
					.url()
					.optional()
					.describe(
						"The page a click on the tile opens, for example the repository's Actions page",
					),
			},
			(input) => call('widgets_save', input),
		),
		tool(
			'mcp_servers_add',
			`Add an MCP server to Claude Code's user config, as \`claude mcp add --scope user\` does, which the sandbox refuses. Use it instead of that command or an edit of ~/.claude.json. Malini connects it in this chat first, so its tools work in this turn, and saves it only once it connects or waits for a sign-in; every other chat loads it on its next prompt, and so does claude in a terminal. A server that needs a sign-in, such as OAuth, opens its sign-in page in the user's browser, and the call waits up to 5 minutes until the user finishes it. A saved server of the same name is replaced. env and headers are saved as plain text, so put no secret in them. ${ASKS} Returns whether it connected and how many tools it has.`,
			{
				name: z
					.string()
					.regex(MCP_SERVER_NAME)
					.max(64)
					.describe('The server name: letters, digits, - and _, for example grip'),
				command: z
					.string()
					.min(1)
					.optional()
					.describe(
						'The program a stdio server runs, for example /Applications/Grip.app/Contents/Resources/grip-mcp or npx. Leave out for a remote server.',
					),
				args: z.array(z.string()).optional().describe('The arguments of command'),
				env: z
					.record(z.string(), z.string())
					.optional()
					.describe('Environment variables command gets'),
				url: z
					.url()
					.optional()
					.describe('The URL of a remote server. Leave out for a stdio server.'),
				transport: z
					.enum(['http', 'sse'])
					.optional()
					.describe('How the remote server at url talks: http, the default, or sse'),
				headers: z
					.record(z.string(), z.string())
					.optional()
					.describe('HTTP headers sent to the remote server at url'),
			},
			async (input) => {
				const config = mcpServerConfig(input);
				if (typeof config === 'string') return failure(config);
				try {
					return { content: [{ type: 'text', text: await addMcpServer(input.name, config) }] };
				} catch (error) {
					return failure(error instanceof Error ? error.message : String(error));
				}
			},
		),
	];
}

const MCP_SERVER_NAME = /^[\w-]+$/u;

function mcpServerConfig({
	command,
	args,
	env,
	url,
	transport,
	headers,
}: {
	readonly command?: string | undefined;
	readonly args?: string[] | undefined;
	readonly env?: Record<string, string> | undefined;
	readonly url?: string | undefined;
	readonly transport?: 'http' | 'sse' | undefined;
	readonly headers?: Record<string, string> | undefined;
}): AddedMcpServer | string {
	if (command !== undefined && url === undefined && transport === undefined && !headers) {
		return { type: 'stdio', command, args: args ?? [], ...(env ? { env } : {}) };
	}
	if (url !== undefined && command === undefined && !args && !env) {
		return { type: transport ?? 'http', url, ...(headers ? { headers } : {}) };
	}
	return 'Pass command, with args and env, for a stdio server, or url, with transport and headers, for a remote one.';
}

async function platformToolResult(
	request: PlatformToolRequester,
	call: PlatformToolCall,
): Promise<ToolResult> {
	try {
		const result = await request(call);
		if (result.ok) return { content: [{ type: 'text', text: result.text ?? 'Done.' }] };
		return failure(result.error ?? 'Malini could not do that.');
	} catch (error) {
		return failure(error instanceof Error ? error.message : String(error));
	}
}

function failure(text: string): ToolResult {
	return { content: [{ type: 'text', text }], isError: true };
}
