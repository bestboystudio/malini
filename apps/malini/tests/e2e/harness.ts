import { execFile, execFileSync } from 'node:child_process';
import {
	accessSync,
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import {
	_electron as electron,
	expect,
	type ElectronApplication,
	type Locator,
	type Page,
	test,
} from '@playwright/test';
import type { DiagnosticEntry } from '../../src/contract/diagnostics';
import {
	BRIDGE_CONTRACT_NAME,
	BRIDGE_HEARTBEAT_INTERVAL_MS,
	BRIDGE_PROTOCOL_VERSION,
} from '../../src/contract/protocol-contract.generated';
import {
	diagnosticEntryFrom,
	diagnosticsLogFiles,
	readDiagnostics,
} from '../../src/main/diagnostics/diagnostics-files';

const execFileAsync = promisify(execFile);

export interface RuntimeInfo {
	app: string;
	electron: string;
	node: string;
	chrome: string;
	sqlite: string;
	dataDirectory: string;
}

interface MaliniBridge {
	invoke(name: string, input: unknown): Promise<unknown>;
	on(channel: string, callback: (payload: unknown) => void): () => void;
}

declare global {
	var malini: MaliniBridge;
	var location: { hash: string };
}

export const APP_ROOT = resolve(__dirname, '../..');
export const E2E_ROOT = resolve(APP_ROOT, 'tests/e2e');
export const CONTEXT_ROOT = resolve(
	process.env['MALINI_E2E_CAPTURES'] ?? join(APP_ROOT, '../..', '.context'),
);
const FIXTURE_BRIDGE = join(E2E_ROOT, 'fixtures/fake-bridge.cjs');

export const PULL_REQUEST_FIXTURE = '.e2e-pull-request.json';
export const GITHUB_REPOSITORIES_FIXTURE = '.e2e-github-repositories.json';
export const CREATED_GITHUB_REPOSITORY_FIXTURE = '.e2e-created-github-repository.json';
export const DOCKER_CONTAINERS_FIXTURE = '.e2e-docker-containers';

const GH_CALLS_FIXTURE = '.e2e-gh-calls';

export function ghCalls(home: string): string[] {
	const log = join(home, GH_CALLS_FIXTURE);
	return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
}

export const GITHUB_DEVICE_APPROVED = 'github-device-approved';

export const KEYCHAIN_FIXTURE = '.e2e-keychain';

export const ISSUE_CREATE_FIXTURE = '.e2e-issue-create';

export function waitWhile(condition: string, seconds = 0.1): string {
	return `while ${condition}; do kill -0 "$PPID" 2>&1 | grep -q 'No such process' && exit 1; sleep ${seconds}; done`;
}

export function holdCheckouts(app: LaunchedApp): string {
	const git = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
	const held = join(app.root, 'checkouts-held');
	const stub = join(app.bin, 'git');
	writeFileSync(
		stub,
		[
			'#!/bin/sh',
			'case "$*" in *"worktree add "*)',
			`\t${waitWhile(`[ -e '${held}' ]`, 0.05)} ;;`,
			'esac',
			`exec '${git}' "$@"`,
			'',
		].join('\n'),
	);
	chmodSync(stub, 0o755);
	writeFileSync(held, '');
	return held;
}

const GH_STUB = `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/${GH_CALLS_FIXTURE}"
PULL_REQUEST="$HOME/${PULL_REQUEST_FIXTURE}"
GITHUB_REPOSITORIES="$HOME/${GITHUB_REPOSITORIES_FIXTURE}"
CREATED_GITHUB_REPOSITORY="$HOME/${CREATED_GITHUB_REPOSITORY_FIXTURE}"
APPROVED="$HOME/${GITHUB_DEVICE_APPROVED}"
if [ "$1 $2" = "auth login" ]; then
  echo "! First copy your one-time code: E2E0-C0DE" 1>&2
  echo "Open this URL to continue in your web browser: https://github.com/login/device" 1>&2
  ${waitWhile('[ ! -f "$APPROVED" ]')}
  exit 0
fi
if [ -n "$E2E_GITHUB_SIGNED_OUT" ] && [ ! -f "$APPROVED" ]; then
  if [ "$1 $2" = "auth status" ]; then echo "You are not logged into any GitHub hosts. To log in, run: gh auth login" 1>&2; exit 1; fi
  echo "To get started with GitHub CLI, please run:  gh auth login" 1>&2; exit 4
fi
case "$1 $2" in
  "api user/repos"*) if [ -f "$GITHUB_REPOSITORIES" ]; then cat "$GITHUB_REPOSITORIES"; else echo "[]"; fi; exit 0 ;;
  "api user/orgs"*) echo '[{"login":"e2e-org"}]'; exit 0 ;;
  "api --method") if [ -f "$CREATED_GITHUB_REPOSITORY" ]; then cat "$CREATED_GITHUB_REPOSITORY"; exit 0; fi; echo '{"message":"Repository creation failed.","errors":[{"message":"name already exists on this account"}]}'; echo "gh: Repository creation failed. (HTTP 422)" 1>&2; exit 1 ;;
  "auth status") echo "github.com"; echo "  Logged in to github.com account e2e-user (keyring)"; exit 0 ;;
  "api user") echo "e2e-user"; exit 0 ;;
esac
case "$1 $2 $3" in
  "repo view") echo "main"; exit 0 ;;
esac
case "$1 $2" in
  "repo list") echo "[]"; exit 0 ;;
  "pr list") if [ -f "$PULL_REQUEST" ]; then printf '['; cat "$PULL_REQUEST"; echo ']'; else echo "[]"; fi; exit 0 ;;
  "pr view") if [ -f "$PULL_REQUEST" ]; then cat "$PULL_REQUEST"; exit 0; fi; echo "no pull requests found for branch" 1>&2; exit 1 ;;
  "issue create") printf '%s\\0' "$@" > "$HOME/${ISSUE_CREATE_FIXTURE}"; echo "https://github.com/bestboyhq/malini/issues/214"; exit 0 ;;
esac
exit 0
`;

const DOCKER_STUB = `#!/bin/sh
CONTAINERS="$HOME/${DOCKER_CONTAINERS_FIXTURE}"
case "$*" in
  "ps -q --no-trunc") if [ -d "$CONTAINERS" ]; then ls "$CONTAINERS"; fi; exit 0 ;;
esac
case "$1" in
  inspect)
    shift; printf '['; separator=''
    for id in "$@"; do
      if [ -f "$CONTAINERS/$id" ]; then printf '%s' "$separator"; cat "$CONTAINERS/$id"; separator=','; fi
    done
    echo ']'; exit 0 ;;
  stop) rm -f "$CONTAINERS/$2"; echo "$2"; exit 0 ;;
esac
exit 0
`;

const SECURITY_STUB = `#!/bin/sh
command="$1"
service=''
while [ $# -gt 0 ]; do
  [ "$1" = -s ] && service="$2"
  shift
done
item="$HOME/${KEYCHAIN_FIXTURE}/$service"
if [ -z "$service" ] || [ ! -f "$item" ]; then
  echo "security: The specified item could not be found in the keychain." 1>&2
  exit 44
fi
case "$command" in
  find-generic-password) cat "$item" ;;
  delete-generic-password) rm -f "$item" ;;
  *) exit 1 ;;
esac
`;

export interface MaliniEvent {
	seq: number;
	sessionId: string;
	runId: string;
	event: { type: string } & Record<string, unknown>;
}

export interface ProjectRow {
	id: string;
	name: string;
	repoPath: string;
	defaultBranch: string;
	createdAt: string;
	remoteUrl: string | null;
}

export interface WorkstreamRow {
	id: string;
	projectId: string;
	name: string;
	path: string;
	branch: string;
	baseBranch: string;
	status: string;
	createdAt: string;
}

export interface SessionRow {
	id: string;
	workstreamId: string;
	displayName: string;
	provider: string;
	model: string | null;
	status: string;
	startedAt: string;
}

export interface LaunchOptions {
	readonly allowedDiagnostics?: readonly RegExp[];
	readonly profile?: string;
	readonly env?: Readonly<Record<string, string>>;
	readonly shellProfile?: string;
	readonly soundsNote?: boolean;
	readonly hosts?: readonly string[];
}

export interface PreparedProfile {
	readonly root: string;
	readonly home: string;
	readonly bin: string;
	readonly userDataDir: string;
	readonly bridgeScript: string;
	readonly env: Record<string, string>;
	readonly args: readonly string[];
}

export interface LaunchedApp {
	readonly electronApp: ElectronApplication;
	readonly page: Page;
	readonly root: string;
	readonly home: string;
	readonly bin: string;
	readonly userDataDir: string;
	readonly bridgeScript: string;
	readonly consoleErrors: string[];
	readonly pageErrors: string[];
	readonly allowedDiagnostics: readonly RegExp[];
	quit(): Promise<void>;
	close(): Promise<void>;
}

function stringEnv(base: NodeJS.ProcessEnv): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [key, value] of Object.entries(base)) {
		if (value !== undefined) out[key] = value;
	}
	return out;
}

const KEEP_ROOTS = process.env['MALINI_E2E_KEEP'] === '1';
const temporaryRoots = new Set<string>();
process.once('exit', () => {
	for (const root of temporaryRoots) rmSync(root, { recursive: true, force: true });
});

export function installExecutable(path: string, script: string): void {
	const staged = `${path}.staged`;
	writeFileSync(staged, script);
	chmodSync(staged, 0o755);
	renameSync(staged, path);
}

export function temporaryRoot(prefix = 'malini-e2e-'): string {
	const root = mkdtempSync(join(tmpdir(), prefix));
	if (!KEEP_ROOTS) temporaryRoots.add(root);
	return root;
}

function userColorScheme(): 'light' | 'dark' | null {
	const theme = process.env['MALINI_THEME'];
	return theme === 'light' || theme === 'dark' ? theme : null;
}

export function prepareProfile(options: LaunchOptions = {}): PreparedProfile {
	const root = options.profile ?? temporaryRoot();
	const home = join(root, 'home');
	const bin = join(root, 'bin');
	const userDataDir = join(root, 'user-data');
	const ghDir = join(home, '.local/bin');
	for (const dir of [home, bin, userDataDir, ghDir]) mkdirSync(dir, { recursive: true });

	for (const dir of [bin, ghDir]) {
		for (const [name, script] of [
			['gh', GH_STUB],
			['docker', DOCKER_STUB],
			['security', SECURITY_STUB],
		] as const) {
			const stub = join(dir, name);
			writeFileSync(stub, script);
			chmodSync(stub, 0o755);
		}
	}

	writeFileSync(
		join(home, '.profile'),
		`PATH="${bin}:$PATH"\nexport PATH\n${options.shellProfile ?? ''}`,
	);

	const bridgeSource = readFileSync(FIXTURE_BRIDGE, 'utf8')
		.replaceAll('__VERSION__', String(BRIDGE_PROTOCOL_VERSION))
		.replaceAll('__CONTRACT__', BRIDGE_CONTRACT_NAME)
		.replaceAll('__HEARTBEAT_INTERVAL__', String(BRIDGE_HEARTBEAT_INTERVAL_MS));
	const bridgeScript = join(root, 'fake-bridge.cjs');
	writeFileSync(bridgeScript, bridgeSource);

	const env = stringEnv(process.env);
	for (const name of Object.keys(env)) {
		if (
			name.startsWith('ANTHROPIC_') ||
			name === 'CLAUDE_CODE_SUBAGENT_MODEL' ||
			name === 'CLAUDE_CODE_EFFORT_LEVEL'
		) {
			delete env[name];
		}
	}
	env['SHELL'] = '/bin/sh';
	env['HOME'] = home;
	env['PATH'] = `${bin}:${env['PATH'] ?? '/usr/bin:/bin'}`;
	env['MALINI_BRIDGE_SCRIPT'] = bridgeScript;
	env['FAKE_BRIDGE_REVERSE_ACKS'] = '0';
	env['MALINI_USAGE_DATA'] = 'off';
	env['MALINI_CLAUDE_UPDATES'] = 'off';
	env['MALINI_SCRATCH_ROOT'] = join(root, 'scratch');
	delete env['DO_NOT_TRACK'];
	env['MALINI_BACKGROUND_WINDOW'] = '1';
	env['MALINI_SHIP_DELAY_SCALE'] = '0.1';
	env['MALINI_STREAMING_APP_ROOT'] = root;
	Object.assign(env, options.env);

	const args = [
		'.',
		`--user-data-dir=${userDataDir}`,
		`--host-resolver-rules=${(options.hosts ?? []).map((host) => `MAP ${host} 127.0.0.1, `).join('')}MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
		'--use-mock-keychain',
		'--use-fake-device-for-media-stream',
	];
	return { root, home, bin, userDataDir, bridgeScript, env, args };
}

export async function launchMalini(options: LaunchOptions = {}): Promise<LaunchedApp> {
	const { root, home, bin, userDataDir, bridgeScript, env, args } = prepareProfile(options);
	const electronApp = await electron.launch({
		args: [...args],
		cwd: APP_ROOT,
		env,
		colorScheme: userColorScheme(),
	});
	const output: string[] = [];
	const keepOutput = (chunk: Buffer): void => {
		output.push(chunk.toString('utf8'));
		if (output.length > 200) output.shift();
	};
	electronApp.process().stdout?.on('data', keepOutput);
	electronApp.process().stderr?.on('data', keepOutput);
	electronApp.context().on('dialog', leaveDialogsToMalini);
	await keepTheClipboardInMemory(electronApp);
	const page = await electronApp.firstWindow();
	if (!options.soundsNote) await markSoundsNoted(page);

	const consoleErrors: string[] = [];
	const pageErrors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') consoleErrors.push(message.text());
	});
	page.on('pageerror', (error) => pageErrors.push(error.message));

	let quitting: Promise<void> | null = null;
	const handle: LaunchedApp = {
		electronApp,
		page,
		root,
		home,
		bin,
		userDataDir,
		bridgeScript,
		consoleErrors,
		pageErrors,
		allowedDiagnostics: options.allowedDiagnostics ?? [],
		quit() {
			quitting ??= (async () => {
				await waitForQuietDiagnostics(userDataDir);
				const started = processTree(await processTable(), electronApp.process().pid ?? -1);
				await closeOrExplain(electronApp, userDataDir, output);
				expect
					.soft(
						(await outlived(started)).map((entry) => entry.line.trim()),
						'processes the app started kept running after it quit; make each one end with the app',
					)
					.toEqual([]);
				const unexpected = unexpectedDiagnostics(userDataDir, handle.allowedDiagnostics);
				expect
					.soft(
						unexpected.map(diagnosticText),
						`error diagnostics or error toasts appeared during this test; fix them, or allow the intentional ones with launchMalini({ allowedDiagnostics })${diagnosticStacks(userDataDir, unexpected)}`,
					)
					.toEqual([]);
			})();
			return quitting;
		},
		async close() {
			try {
				await handle.quit();
			} finally {
				if (KEEP_ROOTS) {
					console.error(`malini-e2e kept profile at ${root}`);
				} else {
					rmSync(root, { recursive: true, force: true });
				}
			}
		},
	};
	return handle;
}

async function markSoundsNoted(page: Page): Promise<void> {
	await page.waitForFunction(() => 'malini' in globalThis);
	await invoke(page, 'app.set-setting', { key: 'sounds.noted', value: 'e2e' });
}

const QUIT_BUDGET_MS = 15_000;

async function closeOrExplain(
	electronApp: ElectronApplication,
	userDataDir: string,
	output: readonly string[],
): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const stalled = new Promise<'stalled'>((resolve) => {
		timer = setTimeout(() => resolve('stalled'), QUIT_BUDGET_MS);
	});
	const closed = async (): Promise<'closed'> => {
		await electronApp.close();
		return 'closed';
	};
	const outcome = await Promise.race([closed(), stalled]);
	clearTimeout(timer);
	if (outcome === 'closed') return;
	const child = electronApp.process();
	const tree = processTree(await processTable(), child.pid ?? -1);
	const pids = tree.map((entry) => entry.pid);
	const [{ mainThread, everyThread }, helperSamples] = await Promise.all([
		sampleThreads(child.pid ?? -1),
		sampleHelpers(pids.filter((pid) => pid !== child.pid)),
	]);
	for (const pid of pids) {
		try {
			process.kill(pid, 'SIGKILL');
		} catch {}
	}
	const diagnostics = diagnosticsLogFiles(userDataDir)
		.filter(fileExists)
		.flatMap((path) => readFileSync(path, 'utf8').split('\n'))
		.filter((line) => line.includes('"level":"error"'))
		.slice(-10)
		.map((line) => line.slice(0, 4_000));
	throw new Error(
		[
			`the app did not quit within ${QUIT_BUDGET_MS} ms (exit code ${String(child.exitCode)}, signal ${String(child.signalCode)})`,
			'process tree:',
			...tree.map((entry) => entry.line),
			`main thread (every thread, with addresses to symbolicate: ${everyThread}):`,
			...mainThread,
			...(helperSamples.length > 0 ? ['helper processes sampled to:', ...helperSamples] : []),
			'last output:',
			output.join('').split('\n').slice(-60).join('\n'),
			'last diagnostics:',
			...diagnostics,
		].join('\n'),
	);
}

async function sampleHelpers(pids: readonly number[]): Promise<string[]> {
	mkdirSync(test.info().outputPath(), { recursive: true });
	return Promise.all(
		pids.map(async (pid) => {
			const path = test.info().outputPath(`quit-stall-sample-${pid}.txt`);
			try {
				await execFileAsync('sample', [String(pid), '1', '-file', path]);
				return path;
			} catch (error) {
				return `${pid}: ${String(error)}`;
			}
		}),
	);
}

export interface ProcessEntry {
	readonly pid: number;
	readonly ppid: number;
	readonly started: string;
	readonly line: string;
}

export async function processTable(): Promise<ProcessEntry[]> {
	const { stdout } = await execFileAsync('ps', ['-A', '-o', 'pid=,ppid=,stat=,lstart=,command='], {
		maxBuffer: 16 * 1024 * 1024,
	});
	return stdout.split('\n').flatMap((line) => {
		const [pid, ppid, , ...rest] = line.trim().split(/\s+/u);
		if (!pid || !ppid) return [];
		return [{ pid: Number(pid), ppid: Number(ppid), started: rest.slice(0, 5).join(' '), line }];
	});
}

export async function stillRunning(
	entries: readonly ProcessEntry[],
	table?: readonly ProcessEntry[],
): Promise<ProcessEntry[]> {
	const now = table ?? (await processTable());
	return entries.filter((entry) =>
		now.some((current) => current.pid === entry.pid && current.started === entry.started),
	);
}

export function stopProcess(pid: number): void {
	try {
		process.kill(pid, 'SIGKILL');
	} catch {
		return;
	}
}

function sandboxForbidsSignals(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return false;
	} catch (error) {
		return error instanceof Error && 'code' in error && error.code === 'EPERM';
	}
}

const OUTLIVE_BUDGET_MS = 5_000;

async function outlived(started: readonly ProcessEntry[]): Promise<ProcessEntry[]> {
	const deadline = Date.now() + OUTLIVE_BUDGET_MS;
	for (;;) {
		const left = (await stillRunning(started)).filter((entry) => !sandboxForbidsSignals(entry.pid));
		if (left.length === 0) return [];
		if (Date.now() > deadline) {
			for (const entry of left) stopProcess(entry.pid);
			return left;
		}
		await delay(100);
	}
}

async function sampleThreads(pid: number): Promise<{ mainThread: string[]; everyThread: string }> {
	const everyThread = test.info().outputPath('quit-stall-sample.txt');
	try {
		const { stdout } = await execFileAsync('sample', [String(pid), '1'], {
			maxBuffer: 64 * 1024 * 1024,
		});
		mkdirSync(test.info().outputPath(), { recursive: true });
		writeFileSync(everyThread, stdout);
		const lines = stdout.split('\n');
		const start = lines.findIndex((line) => line.includes('com.apple.main-thread'));
		if (start < 0) return { mainThread: [], everyThread };
		const end = lines.findIndex((line, index) => index > start && /^ {4}\d+ Thread_/u.test(line));
		return {
			mainThread: lines
				.slice(start, end < 0 ? undefined : end)
				.map((line) => line.replace(/\s+\[0x[0-9a-f]+\]$/u, '')),
			everyThread,
		};
	} catch (error) {
		return { mainThread: [String(error)], everyThread };
	}
}

export function processTree(table: readonly ProcessEntry[], rootPid: number): ProcessEntry[] {
	const members = new Set([rootPid]);
	for (let grew = true; grew;) {
		grew = false;
		for (const row of table) {
			if (members.has(row.ppid) && !members.has(row.pid)) {
				members.add(row.pid);
				grew = true;
			}
		}
	}
	return table.filter((row) => members.has(row.pid));
}

export async function invoke<T = unknown>(page: Page, command: string, args?: unknown): Promise<T>;
export async function invoke(page: Page, command: string, args: unknown = {}): Promise<unknown> {
	return page.evaluate(
		async ({ command, args }) => {
			try {
				return await globalThis.malini.invoke(command, args);
			} catch (failure) {
				const reason =
					typeof failure === 'object' && failure !== null && 'message' in failure
						? String(failure.message)
						: String(failure);
				throw new Error(`${command} failed: ${reason}`);
			}
		},
		{ command, args },
	);
}

export async function listProjects(page: Page): Promise<ProjectRow[]> {
	return invoke<ProjectRow[]>(page, 'repositories.list-repositories', undefined);
}

export async function listSessions(page: Page, workstreamId: string): Promise<SessionRow[]> {
	return invoke<SessionRow[]>(page, 'chat.list-sessions', { workstreamId });
}

export async function listEvents(page: Page, sessionId: string): Promise<MaliniEvent[]> {
	return invoke<MaliniEvent[]>(page, 'chat.list-events', {
		sessionId,
		afterSeq: 0,
	});
}

export async function browserAnswers(page: Page): Promise<string[]> {
	const sessionId = currentSessionId(page);
	if (sessionId === null) throw new Error('no chat is open');
	return (await listEvents(page, sessionId)).flatMap(({ event }) => {
		const summary = event.type === 'run.completed' ? event.summary : null;
		return typeof summary === 'string' && summary.startsWith('browser:')
			? [summary.slice('browser:'.length)]
			: [];
	});
}

export async function agentBrowserAnswer(
	page: Page,
	request: { readonly action: string } & Record<string, unknown>,
): Promise<string> {
	const before = (await browserAnswers(page)).length;
	const encoded = Buffer.from(JSON.stringify(request)).toString('base64url');
	await sendPrompt(page, `Browser ${request.action} BROWSER_REQUEST:${encoded}`);
	let answer = '';
	await expect
		.poll(
			async () => {
				answer = (await browserAnswers(page))[before] ?? '';
				return answer;
			},
			{ timeout: 20_000 },
		)
		.not.toBe('');
	return answer;
}

export async function promptsOf(page: Page, sessionId: string): Promise<Record<string, unknown>[]> {
	const events = await listEvents(page, sessionId);
	return events.flatMap(({ event }) => (event['type'] === 'user.message' ? [event] : []));
}

export async function reportsHeardBy(
	page: Page,
	workstreamId: string,
): Promise<Record<string, unknown>[]> {
	const sessions = await listSessions(page, workstreamId);
	const heard = await Promise.all(sessions.map(({ id }) => promptsOf(page, id)));
	return heard.flat().flatMap((prompt) => {
		const reports: unknown = prompt['reports'];
		return Array.isArray(reports) ? reports.filter(isRecord) : [];
	});
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

export async function createSourceRepo(
	root: string,
	name = 'source',
	branch = 'main',
): Promise<string> {
	const repo = join(root, name);
	mkdirSync(repo, { recursive: true });
	await git(repo, ['init', '-b', branch]);
	await git(repo, ['config', 'user.email', 'e2e@example.com']);
	await git(repo, ['config', 'user.name', 'e2e']);
	writeFileSync(join(repo, 'seed.txt'), 'seed\n');
	await git(repo, ['add', '.']);
	await git(repo, ['commit', '-m', 'seed']);
	return repo;
}

export interface SeededWorkstream {
	workstreamId: string;
	projectId: string;
	basePath: string;
	worktree: string;
}

export async function seedWorkstream(
	page: Page,
	sourceRepo: string,
	workstreamId: string,
	name: string,
	startedBy: string | null = null,
): Promise<SeededWorkstream> {
	const basePath = await invoke<string>(page, 'repositories.create-repository', {
		repoUrl: sourceRepo,
	});
	const projects = await listProjects(page);
	const project = projects.find((candidate) => candidate.repoPath === basePath);
	if (!project) throw new Error(`repositories.list-repositories did not return ${basePath}`);
	const worktree = await invoke<string>(page, 'repositories.create-workstream', {
		projectRepoPath: basePath,
		workstreamId,
		baseBranch: 'main',
		projectId: project.id,
		name,
		...(startedBy === null ? {} : { startedBy }),
	});
	return { workstreamId, projectId: project.id, basePath, worktree };
}

export async function recordBrowser(app: LaunchedApp): Promise<void> {
	await app.electronApp.evaluate(({ shell }) => {
		const opened: string[] = [];
		Reflect.set(globalThis, '__openedUrls', opened);
		shell.openExternal = async (url) => {
			opened.push(url);
		};
	});
}

export function openedUrls(app: LaunchedApp): Promise<string[]> {
	return app.electronApp.evaluate(() => {
		const opened: unknown = Reflect.get(globalThis, '__openedUrls');
		return Array.isArray(opened) ? opened.map(String) : [];
	});
}

const leaveDialogsToMalini = (): void => undefined;

function keepTheClipboardInMemory(electronApp: ElectronApplication): Promise<void> {
	return electronApp.evaluate(({ clipboard, ClipboardItem }) => {
		let items: Electron.ClipboardItem[] = [];
		clipboard.write = async (next) => {
			items = next;
		};
		clipboard.writeText = async (text) => {
			items = [new ClipboardItem({ 'text/plain': text })];
		};
		clipboard.read = async () => items;
		clipboard.readText = async () => {
			const item = items.find((candidate) => candidate.types.includes('text/plain'));
			const text = await item?.getType('text/plain');
			return text instanceof Blob ? text.text() : '';
		};
		clipboard.clear = () => {
			items = [];
		};
	});
}

export async function recordBrowserAndClipboard(app: LaunchedApp): Promise<void> {
	await app.electronApp.evaluate(({ clipboard, shell }) => {
		const record: { opened: string[]; copied: string[] } = { opened: [], copied: [] };
		Reflect.set(globalThis, '__githubSignIn', record);
		shell.openExternal = async (url) => {
			record.opened.push(url);
		};
		clipboard.writeText = async (text) => {
			record.copied.push(text);
		};
	});
}

export function recordedBrowserAndClipboard(
	app: LaunchedApp,
): Promise<{ opened: string[]; copied: string[] }> {
	return app.electronApp.evaluate(() => {
		const record: unknown = Reflect.get(globalThis, '__githubSignIn');
		const opened: unknown = Reflect.get(Object(record), 'opened');
		const copied: unknown = Reflect.get(Object(record), 'copied');
		return {
			opened: Array.isArray(opened) ? opened.map(String) : [],
			copied: Array.isArray(copied) ? copied.map(String) : [],
		};
	});
}

export async function openWorkstream(
	page: Page,
	workstreamId: string,
	sessionId?: string,
): Promise<void> {
	const hash = sessionId
		? `#/workstreams/${encodeURIComponent(workstreamId)}?agent=${sessionId}`
		: `#/workstreams/${encodeURIComponent(workstreamId)}`;
	await page.evaluate((next) => {
		globalThis.location.hash = next;
	}, hash);
	await page.reload();
	await expect(page.getByTestId('transcript-pane')).toBeVisible({ timeout: 20_000 });
}

export async function showInspector(page: Page): Promise<void> {
	await page
		.getByTestId('extension-inspector-gutter')
		.getByRole('button', { name: /^Changes/u })
		.click({ timeout: 20_000 });
	await expect(page.getByRole('button', { name: 'Hide inspector' })).toBeVisible();
	await page
		.getByRole('button', { name: 'Remove the changed files filter' })
		.click({ timeout: 20_000 });
	await expect(
		page.getByRole('button', { name: 'Filter to files changed in this workstream' }),
	).toHaveAttribute('aria-pressed', 'false');
}

export async function openSettingsFromMenu(page: Page): Promise<void> {
	await page.getByTestId('sidebar-open-profile').click();
	await page
		.getByRole('menu', { name: 'Your profile' })
		.getByRole('menuitem', { name: 'Settings' })
		.click();
}

export async function clickAway(page: Page): Promise<void> {
	await page
		.locator(
			'[data-testid="chat-message-viewport"], [data-testid="chat-empty-session"], [data-testid="chat-fresh-session"]',
		)
		.locator('visible=true')
		.first()
		.click({ position: { x: 8, y: 8 } });
}

export async function tabTo(
	page: Page,
	target: Locator,
	key: 'Tab' | 'Shift+Tab' = 'Tab',
): Promise<void> {
	for (let step = 0; step < 80; step += 1) {
		if (await target.evaluate((element) => element.matches(':focus'))) return;
		await page.keyboard.press(key);
	}
	await expect(target).toBeFocused();
}

export async function openSettingsSection(page: Page, label: string): Promise<Locator> {
	const settings = page.getByRole('dialog', { name: 'Settings' });
	if (!(await settings.isVisible())) await openSettingsFromMenu(page);
	await settings
		.getByRole('navigation', { name: 'Settings' })
		.getByRole('link', { name: label, exact: true })
		.click();
	return settings;
}

export async function openTools(page: Page, label = 'Skills'): Promise<Locator> {
	await page.getByTestId('global-topbar-tools').click();
	await page
		.getByRole('navigation', { name: 'Tools' })
		.getByRole('link', { name: label, exact: true })
		.click();
	const tools = page.getByTestId('tools-page');
	await expect(tools.getByRole('heading', { level: 1, name: label })).toBeVisible({
		timeout: 20_000,
	});
	return tools;
}

export async function openProfilePage(page: Page): Promise<Locator> {
	await page.getByTestId('sidebar-open-profile').click();
	await page
		.getByRole('menu', { name: 'Your profile' })
		.getByRole('menuitem', { name: 'Profile', exact: true })
		.click();
	const profile = page.getByTestId('profile-page');
	await expect(profile).toBeVisible({ timeout: 20_000 });
	return profile;
}

export async function openAutomations(page: Page, hash = '#/automations'): Promise<void> {
	await page.evaluate((next) => {
		globalThis.location.hash = next;
	}, hash);
	await page.reload();
	await expect(page.getByRole('navigation', { name: 'Automations' })).toBeVisible({
		timeout: 20_000,
	});
}

export function automationCard(page: Page, name: string): Locator {
	return page.getByTestId('automation-card').and(page.getByRole('article', { name, exact: true }));
}

export async function draftAutomation(
	page: Page,
	automation: Readonly<{ name: string; words: string; when?: string }>,
): Promise<void> {
	await page.getByRole('textbox', { name: 'What should happen, and when?' }).fill(automation.words);
	await page.getByRole('button', { name: /^Draft it/u }).click();
	const draft = page.getByRole('article', { name: 'New automation draft' });
	await draft.getByRole('textbox', { name: 'Automation name' }).fill(automation.name);
	await draft
		.getByRole('button', { name: new RegExp(`^When ${automation.name} runs: `, 'u') })
		.click();
	await page
		.getByRole('dialog', { name: 'When should it run' })
		.getByRole('option', { name: new RegExp(`^${automation.when ?? 'When you run it'}`, 'u') })
		.click();
	await draft.getByRole('button', { name: 'Save automation' }).click();
	await expect(draft).toHaveCount(0);
	await expect(automationCard(page, automation.name)).toBeVisible();
}

export async function openAutomation(page: Page, name: string): Promise<Locator> {
	await automationCard(page, name)
		.getByRole('link', { name: `Set up ${name}` })
		.click();
	const detail = page.getByRole('region', { name, exact: true });
	await expect(detail).toBeVisible();
	return detail;
}

export async function openOverview(page: Page): Promise<void> {
	await page
		.getByRole('navigation', { name: 'Automations' })
		.getByRole('link', { name: 'Overview' })
		.click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Automations');
}

export async function expectPicker(page: Page): Promise<void> {
	await expect(page.getByRole('heading', { name: 'What are we working on?' })).toBeVisible({
		timeout: 20_000,
	});
}

export async function connectFolder(app: LaunchedApp, name: string): Promise<void> {
	const path = await createSourceRepo(app.root, name);
	await invoke(app.page, 'repositories.connect', { source: { kind: 'local-folder', path } });
	await app.page.reload();
}

export async function openRepositoriesPage(page: Page): Promise<void> {
	await page.evaluate(() => (globalThis.location.hash = '#/'));
	await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible();
}

function composer(page: Page) {
	return page.locator('[data-testid="chat-composer-input"][aria-disabled="false"]');
}

export async function sendPrompt(page: Page, text: string): Promise<void> {
	const input = composer(page);
	await expect(input).toBeVisible({ timeout: 20_000 });
	await input.click({ trial: true });
	const box = await input.boundingBox();
	if (!box) throw new Error('the composer is not laid out');
	await input.click({ position: { x: box.width - 4, y: box.height / 2 } });
	await page.keyboard.type(text, { delay: 10 });
	const submit = page.getByTestId('chat-composer-submit');
	await expect(submit).toBeEnabled({ timeout: 15_000 });
	await submit.click();
}

export async function typeDraft(page: Page, lines: readonly string[]): Promise<void> {
	await page.getByTestId('chat-composer-input').click();
	for (const [index, line] of lines.entries()) {
		if (index > 0) await page.keyboard.press('Shift+Enter');
		await page.keyboard.type(line, { delay: 5 });
	}
}

export async function clickRevealedOnHover(row: Locator, button: Locator): Promise<void> {
	await expect(async () => {
		await row.hover();
		await button.click({ trial: true, timeout: 1_000 });
	}).toPass({ timeout: 20_000 });
	await button.click({ force: true });
}

export async function showToastsTogether(
	toasts: Locator,
	count: number,
	show: () => Promise<void>,
): Promise<void> {
	await expect(async () => {
		await expect(toasts).toHaveCount(0, { timeout: 20_000 });
		await show();
		await expect(toasts).toHaveCount(count, { timeout: 20_000 });
	}).toPass({ timeout: 90_000 });
}

export async function expectAssistantReply(page: Page, timeout = 30_000): Promise<void> {
	await expect(page.getByTestId('chat-message-bubble').first()).toContainText(
		'Hello from the fake bridge',
		{ timeout },
	);
}

export async function expectStoppedChatIsNeutral(page: Page, sessionId: string): Promise<void> {
	const tab = page.locator(`[data-testid="chat-agent-tab"][data-session-id="${sessionId}"]`);
	await expect(tab).toHaveRole('tab');
	await expect(tab).toHaveAccessibleDescription('', { timeout: 15_000 });
	await expect(page.getByLabel(/Workstream status: Failed/u)).toHaveCount(0);
}

export function currentSessionId(page: Page): string | null {
	const match = /(?:[?&])agent=([^&]+)/u.exec(page.url());
	return match?.[1] ?? null;
}

export async function startFreshChat(page: Page): Promise<void> {
	const previous = currentSessionId(page);
	await page.getByTestId('chat-agent-new').click();
	await expect.poll(() => currentSessionId(page), { timeout: 20_000 }).not.toBe(previous);
	await expect(page.getByTestId('chat-fresh-session')).toBeVisible({ timeout: 20_000 });
	await expect(composer(page)).toBeVisible({ timeout: 20_000 });
}

export async function selectChat(page: Page, sessionId: string): Promise<void> {
	await page.locator(`[data-testid="chat-agent-tab"][data-session-id="${sessionId}"]`).click();
	await expect(
		page.locator(`[data-testid="chat-message-viewport"][data-session-id="${sessionId}"]`),
	).toBeVisible({ timeout: 20_000 });
}

export interface TwoChats {
	workstreamId: string;
	worktree: string;
	chatA: string;
	chatB: string;
}

export async function seedTwoChats(
	page: Page,
	sourceRepo: string,
	workstreamId: string,
	name: string,
): Promise<TwoChats> {
	const seeded = await seedWorkstream(page, sourceRepo, workstreamId, name);
	await openWorkstream(page, seeded.workstreamId);

	await sendPrompt(page, 'EDIT:a.txt');
	await expectAssistantReply(page);
	const chatA = currentSessionId(page);
	if (!chatA) throw new Error('chat A did not commit a session id');

	await startFreshChat(page);
	await sendPrompt(page, 'EDIT:b.txt');
	await expectAssistantReply(page);
	const chatB = currentSessionId(page);
	if (!chatB) throw new Error('chat B did not commit a session id');

	return { workstreamId: seeded.workstreamId, worktree: seeded.worktree, chatA, chatB };
}

export async function undoRun(page: Page, runId: string): Promise<void> {
	const row = page.locator(`li[data-run-id="${runId}"]`);
	const arm = row.getByTestId('chat-run-undo-arm');
	await expect(arm).toBeEnabled({ timeout: 20_000 });
	await arm.click();
	const confirm = row.getByTestId('chat-run-undo-confirm');
	await expect(confirm).toBeVisible({ timeout: 20_000 });
	await confirm.click();
}

export async function visibleRunIds(page: Page): Promise<string[]> {
	return page
		.locator('li[data-run-id]')
		.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-run-id') ?? ''));
}

export async function snapshotRefs(worktree: string): Promise<string[]> {
	const { stdout } = await execFileAsync('git', ['-C', worktree, 'for-each-ref', 'refs/malini'], {
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
	});
	return stdout
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

export function fileExists(path: string): boolean {
	try {
		accessSync(path);
		return true;
	} catch {
		return false;
	}
}

export async function git(repo: string, args: readonly string[]): Promise<void> {
	await execFileAsync('git', [...args], {
		cwd: repo,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
	});
}

interface Boxed {
	getBoundingClientRect(): { top: number; bottom: number };
}

interface RunningAnimation {
	readonly playState: string;
	readonly timeline: unknown;
	readonly effect: {
		getComputedTiming(): { endTime?: number | string };
		readonly target?: Boxed | null;
	} | null;
	readonly finished: Promise<unknown>;
}

export async function settleAnimations(page: Page): Promise<void> {
	await page.locator('body').evaluate(async (body) => {
		const deadline = Date.now() + 2_000;
		const until = (work: Promise<unknown>): Promise<unknown> =>
			Promise.race([work, new Promise((resolve) => setTimeout(resolve, deadline - Date.now()))]);
		while (Date.now() < deadline) {
			await until(
				new Promise((resolve) => body.ownerDocument.defaultView?.requestAnimationFrame(resolve)),
			);
			const running: RunningAnimation[] = body.getAnimations({ subtree: true });
			const finite = running.filter(
				(animation) =>
					animation.playState !== 'finished' &&
					animation.timeline === body.ownerDocument.timeline &&
					animation.effect?.getComputedTiming().endTime !== Infinity,
			);
			if (finite.length === 0) return;
			await until(Promise.all(finite.map((animation) => animation.finished.catch(() => null))));
		}
	});
}

export async function openActivityGroups(page: Page): Promise<void> {
	const closed = page.locator('details:not([open]) > [data-testid="chat-activity-group-summary"]');
	for (let left = await closed.count(); left > 0; left -= 1) await closed.first().click();
}

const STILL_FRAMES = 24;

export async function untilStill(page: Page): Promise<void> {
	const settled = await page.locator('body').evaluate(async (body, frames) => {
		const doc = body.ownerDocument;
		const view = doc.defaultView;
		if (!view) return false;
		const deadline = performance.now() + 20_000;
		const nextFrame = () => new Promise((resolve) => view.requestAnimationFrame(resolve));
		const scroller = () => doc.querySelector('[data-testid="chat-message-scroller"]');
		const pose = (): string => `${scroller()?.scrollTop}:${scroller()?.clientHeight}`;
		const shows = (element: Boxed, area: Readonly<{ top: number; bottom: number }>): boolean => {
			const box = element.getBoundingClientRect();
			return box.bottom > area.top && box.top < area.bottom;
		};
		const moving = (): boolean => {
			const screen = { top: 0, bottom: view.innerHeight };
			const animations: RunningAnimation[] = body.getAnimations({ subtree: true });
			const animating = animations.some(({ playState, timeline, effect }) => {
				if (playState !== 'running' || timeline !== doc.timeline || !effect) return false;
				if (effect.getComputedTiming().endTime === Infinity) return false;
				return !effect.target || shows(effect.target, screen);
			});
			const renaming = [...doc.querySelectorAll('[data-renaming]')].some((label) =>
				shows(label, screen),
			);
			const list = scroller();
			const area = list?.getBoundingClientRect() ?? screen;
			const gliding = [...(list?.querySelectorAll('[style*="translate"]') ?? [])];
			return animating || renaming || gliding.some((row) => shows(row, area));
		};
		let previous = pose();
		let still = 0;
		while (still < frames) {
			if (performance.now() > deadline) return false;
			await nextFrame();
			const current = pose();
			still = current === previous && !moving() ? still + 1 : 0;
			previous = current;
		}
		return true;
	}, STILL_FRAMES);
	expect(settled, `the transcript held still for ${STILL_FRAMES} frames`).toBe(true);
}

export async function captureFlow(handle: LaunchedApp, name: string): Promise<void> {
	mkdirSync(CONTEXT_ROOT, { recursive: true });
	await settleAnimations(handle.page);
	await handle.page.screenshot({ path: join(CONTEXT_ROOT, `e2e-${name}.png`) });
}

export function unexpectedDiagnostics(
	userDataDir: string,
	allowed: readonly RegExp[],
): DiagnosticEntry[] {
	return readDiagnostics(userDataDir, { minimumLevel: 'error' }).filter(
		(entry) => !allowed.some((pattern) => pattern.test(diagnosticText(entry))),
	);
}

function diagnosticStacks(userDataDir: string, entries: readonly DiagnosticEntry[]): string {
	const wanted = new Set(entries.map(({ occurredAt, message }) => `${occurredAt} ${message}`));
	const stacks = diagnosticsLogFiles(userDataDir)
		.filter(fileExists)
		.flatMap((path) => readFileSync(path, 'utf8').split('\n'))
		.flatMap((line) => {
			const entry = diagnosticEntryFrom(line, 'main');
			if (entry === null || !wanted.has(`${entry.occurredAt} ${entry.message}`)) return [];
			const error: unknown = Reflect.get(Object(JSON.parse(line)), 'error');
			const stack: unknown = Reflect.get(Object(error), 'stack');
			return typeof stack === 'string' ? [stack] : [];
		});
	return stacks.length === 0 ? '' : `\n\n${stacks.join('\n\n')}`;
}

export function diagnosticText(entry: DiagnosticEntry): string {
	const source = entry.command === null ? entry.source : `${entry.source} ${entry.command}`;
	const name = entry.errorName === null ? '' : `${entry.errorName}: `;
	return `${entry.process} ${source} ${name}${entry.message}`;
}

export async function waitForQuietDiagnostics(userDataDir: string): Promise<void> {
	let previous = diagnosticsSignature(userDataDir);
	let quietChecks = 0;
	for (let attempt = 0; attempt < 40 && quietChecks < 3; attempt += 1) {
		await new Promise((resolve) => setTimeout(resolve, 100));
		const current = diagnosticsSignature(userDataDir);
		quietChecks = current === previous ? quietChecks + 1 : 0;
		previous = current;
	}
}

function diagnosticsSignature(userDataDir: string): string {
	return diagnosticsLogFiles(userDataDir)
		.map((path) => (fileExists(path) ? `${path}:${readFileSync(path).byteLength}` : path))
		.join('|');
}

export function expectCleanConsole(handle: LaunchedApp): void {
	expect(handle.pageErrors, `page errors: ${handle.pageErrors.join('\n')}`).toEqual([]);
	expect(handle.consoleErrors, `console errors: ${handle.consoleErrors.join('\n')}`).toEqual([]);
}

export function withoutConsoleErrors(handle: LaunchedApp, expected: RegExp): void {
	const unexpected = handle.consoleErrors.filter((line) => !expected.test(line));
	handle.consoleErrors.splice(0, handle.consoleErrors.length, ...unexpected);
}
