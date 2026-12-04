import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import type {
	BrowserRequest,
	BrowserResult,
	PlatformResult,
	PlatformToolCall,
} from '../protocol.js';
import { maliniTools } from './browser-tools.js';
import type { AddedMcpServer } from './mcp-servers.js';

type Transport = Parameters<McpSdkServerConfigWithInstance['instance']['connect']>[0];
type JsonRpcMessage = Parameters<Transport['send']>[0];

const scratch: string[] = [];

afterEach(() => {
	for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function connect(
	answer: (request: BrowserRequest) => Promise<BrowserResult>,
	answerPlatform: (call: PlatformToolCall) => Promise<PlatformResult> = async () => ({ ok: true }),
): Promise<{
	readonly requests: BrowserRequest[];
	readonly platformCalls: PlatformToolCall[];
	readonly addedMcpServers: [string, AddedMcpServer][];
	readonly call: (method: string, params: Record<string, unknown>) => Promise<JsonRpcMessage>;
}> {
	const requests: BrowserRequest[] = [];
	const platformCalls: PlatformToolCall[] = [];
	const addedMcpServers: [string, AddedMcpServer][] = [];
	const { mcpServers } = maliniTools(
		async (request) => {
			requests.push(request);
			return answer(request);
		},
		async (call) => {
			platformCalls.push(call);
			return answerPlatform(call);
		},
		async (name, config) => {
			addedMcpServers.push([name, config]);
			return `${name} is saved.`;
		},
	);
	const server = mcpServers['malini'];
	if (server?.type !== 'sdk') throw new Error('malini is not an in-process MCP server');
	const waiting = new Map<number, (message: JsonRpcMessage) => void>();
	const transport: Transport = {
		async start() {},
		async close() {},
		async send(message) {
			if ('id' in message && typeof message.id === 'number') waiting.get(message.id)?.(message);
		},
	};
	await server.instance.connect(transport);
	let nextId = 0;
	return {
		requests,
		platformCalls,
		addedMcpServers,
		call: (method, params) =>
			new Promise((resolve) => {
				nextId += 1;
				waiting.set(nextId, resolve);
				transport.onmessage?.({ jsonrpc: '2.0', id: nextId, method, params });
			}),
	};
}

describe('malini MCP server', () => {
	it('lists the browser tools with their input schemas', async () => {
		const { call } = await connect(async () => ({ ok: true }));

		const listed = await call('tools/list', {});

		expect(listed).toMatchObject({
			result: {
				tools: [
					{
						name: 'browser_open',
						inputSchema: {
							type: 'object',
							properties: { url: { type: 'string' } },
							required: ['url'],
						},
					},
					{ name: 'browser_snapshot', inputSchema: { type: 'object', properties: {} } },
					{
						name: 'browser_screenshot',
						inputSchema: {
							type: 'object',
							properties: {
								selector: { type: 'string' },
								fullPage: { type: 'boolean', default: false },
							},
						},
					},
					{
						name: 'browser_click',
						inputSchema: {
							type: 'object',
							properties: { selector: { type: 'string' } },
							required: ['selector'],
						},
					},
					{
						name: 'browser_hover',
						inputSchema: {
							type: 'object',
							properties: { selector: { type: 'string' } },
							required: ['selector'],
						},
					},
					{
						name: 'browser_type',
						inputSchema: {
							type: 'object',
							properties: {
								selector: { type: 'string' },
								text: { type: 'string' },
								submit: { type: 'boolean', default: false },
							},
							required: ['selector', 'text'],
						},
					},
					{
						name: 'browser_press',
						inputSchema: {
							type: 'object',
							properties: {
								key: { type: 'string' },
								holdSeconds: { type: 'number', minimum: 0, maximum: 30, default: 0 },
							},
							required: ['key'],
						},
					},
					{
						name: 'browser_scroll',
						inputSchema: {
							type: 'object',
							properties: {
								y: { type: 'integer', default: 0 },
								x: { type: 'integer', default: 0 },
								selector: { type: 'string' },
							},
						},
					},
					{
						name: 'browser_wait',
						inputSchema: {
							type: 'object',
							properties: {
								text: { type: 'string' },
								selector: { type: 'string' },
								gone: { type: 'boolean', default: false },
								seconds: { type: 'number', default: 10, maximum: 30 },
							},
						},
					},
					{
						name: 'browser_evaluate',
						inputSchema: {
							type: 'object',
							properties: { script: { type: 'string' } },
							required: ['script'],
						},
					},
					{ name: 'browser_console', inputSchema: { type: 'object', properties: {} } },
					{ name: 'browser_back', inputSchema: { type: 'object', properties: {} } },
					{ name: 'browser_forward', inputSchema: { type: 'object', properties: {} } },
					{ name: 'browser_reload', inputSchema: { type: 'object', properties: {} } },
					{
						name: 'browser_resize',
						inputSchema: {
							type: 'object',
							properties: { width: { type: 'integer' }, height: { type: 'integer' } },
							required: ['width'],
						},
					},
					{
						name: 'browser_upload',
						inputSchema: {
							type: 'object',
							properties: {
								selector: { type: 'string' },
								paths: { type: 'array', items: { type: 'string' }, minItems: 1 },
							},
							required: ['selector', 'paths'],
						},
					},
					{
						name: 'browser_dialog',
						inputSchema: {
							type: 'object',
							properties: { accept: { type: 'boolean' } },
							required: ['accept'],
						},
					},
					{
						name: 'browser_keep_secret',
						inputSchema: {
							type: 'object',
							properties: {
								selector: { type: 'string' },
								name: { type: 'string', pattern: '^[A-Za-z_][A-Za-z0-9_]*$' },
							},
							required: ['selector', 'name'],
						},
					},
					{ name: 'browser_close', inputSchema: { type: 'object', properties: {} } },
					{ name: 'automations_list' },
					{ name: 'automations_save' },
					{ name: 'automations_run' },
					{ name: 'events_list' },
					{ name: 'repositories_list' },
					{ name: 'repositories_clone' },
					{ name: 'repositories_hide' },
					{ name: 'workstreams_list' },
					{ name: 'workstreams_create' },
					{ name: 'workstreams_send' },
					{ name: 'workstreams_archive' },
					{ name: 'files_open' },
					{ name: 'secrets_request' },
					{ name: 'widgets_save' },
					{ name: 'mcp_servers_add' },
				],
			},
		});
	});

	it('loads the browser tools a chat uses on most pages up front and leaves the rest to tool search', async () => {
		const { call } = await connect(async () => ({ ok: true }));

		const listed = await call('tools/list', {});
		const tools =
			'result' in listed && Array.isArray(listed.result['tools']) ? listed.result['tools'] : [];
		const alwaysLoaded = tools
			.filter((listedTool) => listedTool?._meta?.['anthropic/alwaysLoad'] === true)
			.map(({ name }) => name);

		expect(alwaysLoaded).toEqual([
			'browser_open',
			'browser_snapshot',
			'browser_screenshot',
			'browser_click',
			'browser_type',
			'browser_press',
			'browser_wait',
			'browser_evaluate',
			'browser_console',
			'browser_reload',
			'browser_resize',
			'browser_close',
		]);
		expect(tools.length).toBeGreaterThan(alwaysLoaded.length);
	});

	it('types into a field, submitting only when asked, steps through history, resizes the tab and closes it', async () => {
		const { call, requests } = await connect(async () => ({ ok: true }));

		await call('tools/call', {
			name: 'browser_type',
			arguments: { selector: 'input[name=q]', text: 'malini' },
		});
		await call('tools/call', {
			name: 'browser_type',
			arguments: { selector: 'input[name=q]', text: '', submit: true },
		});
		await call('tools/call', { name: 'browser_back', arguments: {} });
		await call('tools/call', { name: 'browser_forward', arguments: {} });
		await call('tools/call', { name: 'browser_reload', arguments: {} });
		await call('tools/call', { name: 'browser_resize', arguments: { width: 1280 } });
		await call('tools/call', { name: 'browser_resize', arguments: { width: 390, height: 844 } });
		await call('tools/call', { name: 'browser_close', arguments: {} });

		expect(requests).toEqual([
			{ action: 'type', selector: 'input[name=q]', text: 'malini', submit: false },
			{ action: 'type', selector: 'input[name=q]', text: '', submit: true },
			{ action: 'back' },
			{ action: 'forward' },
			{ action: 'reload' },
			{ action: 'resize', width: 1280 },
			{ action: 'resize', width: 390, height: 844 },
			{ action: 'close' },
		]);
	});

	it('picks files and answers dialogs, refusing an upload without a file', async () => {
		const { call, requests } = await connect(async () => ({ ok: true }));

		await call('tools/call', {
			name: 'browser_upload',
			arguments: { selector: '@f1e2', paths: ['./a.png', '.context/b.pdf'] },
		});
		const noFile = await call('tools/call', {
			name: 'browser_upload',
			arguments: { selector: '#avatar', paths: [] },
		});
		await call('tools/call', { name: 'browser_dialog', arguments: { accept: false } });
		await call('tools/call', { name: 'browser_dialog', arguments: { accept: true } });

		expect(requests).toEqual([
			{ action: 'upload', selector: '@f1e2', paths: ['./a.png', '.context/b.pdf'] },
			{ action: 'dialog', accept: false },
			{ action: 'dialog', accept: true },
		]);
		expect(noFile).toMatchObject({ result: { isError: true } });
	});

	it('keeps a secret a page shows under a name, refusing a name a shell cannot read', async () => {
		const { call, requests } = await connect(async () => ({ ok: true }));

		await call('tools/call', {
			name: 'browser_keep_secret',
			arguments: { selector: '@e7', name: 'STRIPE_SECRET_KEY' },
		});
		const badName = await call('tools/call', {
			name: 'browser_keep_secret',
			arguments: { selector: '@e7', name: 'stripe-key' },
		});

		expect(requests).toEqual([
			{ action: 'keep-secret', selector: '@e7', name: 'STRIPE_SECRET_KEY' },
		]);
		expect(badName).toMatchObject({ result: { isError: true } });
	});

	it('reads, inspects and drives the page with the defaults filled in', async () => {
		const { call, requests } = await connect(async () => ({ ok: true }));

		await call('tools/call', { name: 'browser_snapshot', arguments: {} });
		await call('tools/call', { name: 'browser_hover', arguments: { selector: '@e3' } });
		await call('tools/call', { name: 'browser_press', arguments: { key: 'Shift+Tab' } });
		await call('tools/call', { name: 'browser_press', arguments: { key: 'w', holdSeconds: 2 } });
		await call('tools/call', { name: 'browser_scroll', arguments: { y: 600 } });
		await call('tools/call', { name: 'browser_scroll', arguments: { selector: '#footer' } });
		await call('tools/call', { name: 'browser_wait', arguments: { text: 'Saved' } });
		await call('tools/call', {
			name: 'browser_wait',
			arguments: { selector: '.spinner', gone: true, seconds: 30 },
		});
		await call('tools/call', { name: 'browser_wait', arguments: { seconds: 0.5 } });
		await call('tools/call', { name: 'browser_evaluate', arguments: { script: 'document.title' } });
		await call('tools/call', { name: 'browser_console', arguments: {} });
		await call('tools/call', { name: 'browser_screenshot', arguments: { fullPage: true } });
		await call('tools/call', { name: 'browser_screenshot', arguments: { selector: '@e7' } });
		const tooLong = await call('tools/call', {
			name: 'browser_wait',
			arguments: { text: 'Saved', seconds: 31 },
		});

		expect(requests).toEqual([
			{ action: 'snapshot' },
			{ action: 'hover', selector: '@e3' },
			{ action: 'press', key: 'Shift+Tab', holdSeconds: 0 },
			{ action: 'press', key: 'w', holdSeconds: 2 },
			{ action: 'scroll', x: 0, y: 600 },
			{ action: 'scroll', x: 0, y: 0, selector: '#footer' },
			{ action: 'wait', seconds: 10, gone: false, text: 'Saved' },
			{ action: 'wait', seconds: 30, gone: true, selector: '.spinner' },
			{ action: 'wait', seconds: 0.5, gone: false },
			{ action: 'evaluate', script: 'document.title' },
			{ action: 'console' },
			{ action: 'screenshot', fullPage: true },
			{ action: 'screenshot', fullPage: false, selector: '@e7' },
		]);
		expect(tooLong).toMatchObject({ result: { isError: true } });
	});

	it('opens a page through malini and returns what the browser answered', async () => {
		const { call, requests } = await connect(async () => ({
			ok: true,
			text: 'Opened Vite App at http://localhost:5173/',
		}));

		const opened = await call('tools/call', {
			name: 'browser_open',
			arguments: { url: 'http://localhost:5173' },
		});

		expect(requests).toEqual([{ action: 'open', url: 'http://localhost:5173' }]);
		expect(opened).toMatchObject({
			result: { content: [{ type: 'text', text: 'Opened Vite App at http://localhost:5173/' }] },
		});
		expect(opened).not.toHaveProperty('result.isError');
	});

	it('hands the screenshot preview back as an image beside the path to embed', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'malini-browser-tools-'));
		scratch.push(dir);
		const imagePath = join(dir, 'preview.jpg');
		writeFileSync(imagePath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
		const text =
			'Screenshot saved to .malini/sandbox/screenshots/x.png. Embed it in your report as ![what it shows](.malini/sandbox/screenshots/x.png).';
		const { call, requests } = await connect(async () => ({ ok: true, text, imagePath }));

		const captured = await call('tools/call', { name: 'browser_screenshot', arguments: {} });

		expect(requests).toEqual([{ action: 'screenshot', fullPage: false }]);
		expect(captured).toMatchObject({
			result: {
				content: [
					{ type: 'text', text },
					{ type: 'image', data: '/9j/2Q==', mimeType: 'image/jpeg' },
				],
			},
		});
	});

	it('reports a refused click or a broken browser as a tool error instead of throwing', async () => {
		const { call, requests } = await connect(async (request) => {
			if (request.action === 'click' && request.selector === '#gone') {
				return { ok: false, error: 'Nothing matches #gone.' };
			}
			throw new Error('the bridge lost malini');
		});

		const refused = await call('tools/call', {
			name: 'browser_click',
			arguments: { selector: '#gone' },
		});
		const broken = await call('tools/call', {
			name: 'browser_click',
			arguments: { selector: 'button' },
		});

		expect(requests).toEqual([
			{ action: 'click', selector: '#gone' },
			{ action: 'click', selector: 'button' },
		]);
		expect(refused).toMatchObject({
			result: { isError: true, content: [{ type: 'text', text: 'Nothing matches #gone.' }] },
		});
		expect(broken).toMatchObject({
			result: { isError: true, content: [{ type: 'text', text: 'the bridge lost malini' }] },
		});
	});

	it('pre-approves the browser, the read tools, the work a chat starts in its own tree, opening a file, asking for secrets and saving a widget, never another tool that changes Malini', () => {
		const { allowedTools } = maliniTools(
			async () => ({ ok: true }),
			async () => ({ ok: true }),
			async () => 'Saved.',
		);

		expect(allowedTools.filter((name) => !name.startsWith('mcp__malini__browser_'))).toEqual([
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
	});

	it('adds a stdio or a remote MCP server and refuses a mix of both', async () => {
		const { call, addedMcpServers } = await connect(async () => ({ ok: true }));
		const add = (args: Record<string, unknown>) =>
			call('tools/call', { name: 'mcp_servers_add', arguments: { name: 'grip', ...args } });

		const stdio = await add({ command: '/Applications/Grip.app/Contents/Resources/grip-mcp' });
		await add({
			url: 'https://mcp.linear.app/sse',
			transport: 'sse',
			headers: { 'X-Team': 'web' },
		});
		const mixed = await add({ command: 'npx', url: 'https://mcp.linear.app/mcp' });

		expect(stdio).toMatchObject({
			result: { content: [{ type: 'text', text: 'grip is saved.' }] },
		});
		expect(mixed).toMatchObject({ result: { isError: true } });
		expect(addedMcpServers).toEqual([
			[
				'grip',
				{ type: 'stdio', command: '/Applications/Grip.app/Contents/Resources/grip-mcp', args: [] },
			],
			['grip', { type: 'sse', url: 'https://mcp.linear.app/sse', headers: { 'X-Team': 'web' } }],
		]);
	});

	it('describes every field of the automation tools to the agent', async () => {
		const { call } = await connect(async () => ({ ok: true }));

		const listed = await call('tools/list', {});
		const tools =
			'result' in listed && Array.isArray(listed.result['tools']) ? listed.result['tools'] : [];
		const schemaOf = (name: string): unknown =>
			tools.find((tool: { name?: unknown }) => tool.name === name)?.inputSchema;

		expect(schemaOf('automations_save')).toMatchObject({
			type: 'object',
			properties: {
				id: { type: 'string', description: expect.any(String) },
				name: { type: 'string', description: expect.any(String) },
				instructions: { type: 'string', description: expect.any(String) },
				model: { enum: ['opus', 'fable', 'sonnet', 'haiku'], description: expect.any(String) },
				effort: {
					enum: ['low', 'medium', 'high', 'xhigh', 'max'],
					description: expect.any(String),
				},
				runsIn: { enum: ['workstream', 'new-workstream'], description: expect.any(String) },
				when: { description: expect.any(String) },
				then: { description: expect.any(String) },
			},
		});
		expect(schemaOf('automations_save')).not.toHaveProperty('properties.output');
		expect(schemaOf('automations_save')).not.toHaveProperty('required');
		expect(schemaOf('automations_run')).toMatchObject({
			properties: {
				automation: { type: 'string', description: expect.any(String) },
				context: { type: 'string', description: expect.any(String) },
				workstream: { type: 'string', description: expect.any(String) },
			},
			required: ['automation'],
		});
		const wake = { type: 'boolean', description: expect.stringContaining("this turn's result") };
		expect(schemaOf('workstreams_create')).toMatchObject({
			properties: {
				repository: { type: 'string', description: expect.any(String) },
				prompt: { type: 'string', description: expect.any(String) },
				wake,
			},
			required: ['repository', 'prompt'],
		});
		expect(schemaOf('workstreams_send')).toMatchObject({
			properties: {
				workstream: { type: 'string', description: expect.any(String) },
				prompt: { type: 'string', description: expect.any(String) },
				wake,
			},
			required: ['workstream', 'prompt'],
		});
		expect(schemaOf('workstreams_archive')).toMatchObject({ required: ['workstream'] });
		expect(schemaOf('repositories_clone')).toMatchObject({ required: ['repository'] });
		expect(schemaOf('repositories_hide')).toMatchObject({ required: ['repository'] });
		expect(schemaOf('files_open')).toMatchObject({
			properties: {
				path: { type: 'string', description: expect.any(String) },
				line: { type: 'integer', exclusiveMinimum: 0, description: expect.any(String) },
			},
			required: ['path'],
		});
		expect(schemaOf('files_open')).not.toHaveProperty('properties.keys');
		expect(schemaOf('secrets_request')).toMatchObject({
			properties: {
				names: {
					type: 'array',
					items: { type: 'string', maxLength: 100, pattern: '^[A-Za-z_][A-Za-z0-9_]*$' },
					minItems: 1,
					maxItems: 10,
					description: expect.any(String),
				},
				why: { type: 'string', minLength: 1, maxLength: 120, description: expect.any(String) },
			},
			required: ['names', 'why'],
		});
		expect(schemaOf('widgets_save')).toMatchObject({
			properties: {
				id: {
					type: 'string',
					pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
					description: expect.any(String),
				},
				title: { type: 'string', description: expect.any(String) },
				scope: { enum: ['shared', 'own'], description: expect.any(String) },
				source: {
					anyOf: [
						{
							required: ['http'],
							properties: {
								http: {
									required: ['url'],
									properties: { method: { enum: ['GET', 'POST'] } },
								},
							},
						},
						{ required: ['github'] },
					],
				},
				refresh: {
					properties: { every: { type: 'integer', minimum: 15 }, on: { type: 'array' } },
				},
			},
			required: ['title', 'source'],
		});
		const automationsSave = tools.find(
			(tool: { name?: unknown }) => tool.name === 'automations_save',
		)?.inputSchema?.properties?.when?.description;
		expect(automationsSave).toContain('`on <channel>`');
		expect(automationsSave).toContain('null for an automation that runs only when asked');
	});

	it('sends each automation tool call to malini and returns its answer as text', async () => {
		const { call, platformCalls } = await connect(
			async () => ({ ok: true }),
			async ({ tool }) =>
				tool === 'automations_run'
					? { ok: false, error: 'No automation is named "Ship it".' }
					: { ok: true, text: `[${tool}]` },
		);

		const listed = await call('tools/call', { name: 'automations_list', arguments: {} });
		const saved = await call('tools/call', {
			name: 'automations_save',
			arguments: {
				id: 'automation-1',
				when: 'on pull-requests:ship-changed where merged is set',
				then: null,
			},
		});
		const refused = await call('tools/call', {
			name: 'automations_run',
			arguments: { automation: 'Ship it' },
		});
		const hidden = await call('tools/call', {
			name: 'repositories_hide',
			arguments: { repository: 'acme/site' },
		});
		const invalid = await call('tools/call', {
			name: 'automations_save',
			arguments: { effort: 'huge' },
		});

		expect(platformCalls).toEqual([
			{ tool: 'automations_list', input: {} },
			{
				tool: 'automations_save',
				input: {
					id: 'automation-1',
					when: 'on pull-requests:ship-changed where merged is set',
					then: null,
				},
			},
			{ tool: 'automations_run', input: { automation: 'Ship it' } },
			{ tool: 'repositories_hide', input: { repository: 'acme/site' } },
		]);
		expect(hidden).toMatchObject({
			result: { content: [{ type: 'text', text: '[repositories_hide]' }] },
		});
		expect(listed).toMatchObject({
			result: { content: [{ type: 'text', text: '[automations_list]' }] },
		});
		expect(saved).toMatchObject({
			result: { content: [{ type: 'text', text: '[automations_save]' }] },
		});
		expect(refused).toMatchObject({
			result: {
				isError: true,
				content: [{ type: 'text', text: 'No automation is named "Ship it".' }],
			},
		});
		expect(invalid).toMatchObject({ result: { isError: true } });
	});

	it('sends a widget with an http or a github source to malini and refuses a script, an mcp tool or a mix', async () => {
		const { call, platformCalls } = await connect(
			async () => ({ ok: true }),
			async () => ({ ok: true, text: '{"widget":{"id":"deploys"}}' }),
		);
		const save = (args: Record<string, unknown>) =>
			call('tools/call', { name: 'widgets_save', arguments: { title: 'Deploys', ...args } });
		const github = {
			github: 'repos/{owner}/{repo}/actions/runs?per_page=12',
			select: '{value: .total_count}',
		};
		const http = {
			http: {
				url: 'https://eu.posthog.com/api/projects/1234/query/',
				method: 'POST',
				body: { query: { kind: 'HogQLQuery', query: 'select count() from events' } },
				oauth: { scopes: ['query:read'] },
			},
			select: '{value: .results[0][0]}',
		};

		const saved = await save({ source: github, refresh: { every: 120 } });
		await save({ id: 'events', source: http });
		const script = await save({ source: { command: 'node .malini/widgets/rooms.mjs' } });
		const tool = await save({
			source: { mcp: { server: 'posthog', tool: 'trend', arguments: {} } },
		});
		const fileUrl = await save({ source: { http: { url: 'file:///etc/passwd' } } });
		const mixed = await save({ source: { ...github, http: http.http } });
		const tooOften = await save({ source: github, refresh: { every: 5 } });

		expect(saved).toMatchObject({
			result: { content: [{ type: 'text', text: '{"widget":{"id":"deploys"}}' }] },
		});
		expect(script).toMatchObject({ result: { isError: true } });
		expect(tool).toMatchObject({ result: { isError: true } });
		expect(fileUrl).toMatchObject({ result: { isError: true } });
		expect(mixed).toMatchObject({ result: { isError: true } });
		expect(tooOften).toMatchObject({ result: { isError: true } });
		expect(platformCalls).toEqual([
			{
				tool: 'widgets_save',
				input: { title: 'Deploys', source: github, refresh: { every: 120 } },
			},
			{
				tool: 'widgets_save',
				input: { id: 'events', title: 'Deploys', source: http },
			},
		]);
	});
});
