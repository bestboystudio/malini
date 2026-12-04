import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	ScratchpadShareAcceptedEvent,
	ScratchpadShareRequest,
	ScratchpadSyncedEvent,
} from '$contract/scratchpad';
import type { MainContext } from '$main/context';
import { openMigratedDatabase } from '$main/db/open';
import { createEventBus } from '$main/events';
import { installGitRunnerForTests } from '$main/git/run';
import { CommandRegistry } from '$main/ipc/registry';
import type { GhResult } from '$main/process/gh';
import { upsertConnectedRepository } from '$shared/repositories/repositories.platform';
import { markdownToNotes, notesToMarkdown } from './notes-markdown';
import { registerScratchpad, type ScratchpadPlatform } from './register';

const REPOSITORY = 'acme/rocket';

const PLAN_REPOSITORY = 'acme/rocket-malini-plan';

const VIEWER = 'kit';

const IDS: Readonly<Record<string, number>> = { kit: 4242, casey: 77 };

type Access = 'pull' | 'triage' | 'push' | 'maintain' | 'admin';

type Repository = {
	private: boolean;
	organization: boolean;
	admins: Set<string>;
	people: Map<string, Access>;
	members: Map<string, Access>;
	invited: Map<number, { login: string; access: string | null }>;
};

let root: string;
let context: MainContext;
let platform: ScratchpadPlatform;
let github: ReturnType<typeof fakeGithub>;
let synced: ScratchpadSyncedEvent[];
let clock: number;
let closers: (() => void)[];

function fakeGithub() {
	const calls: string[][] = [];
	const repositories = new Map<string, Repository>();
	const closed = new Set<string>();
	let offline = false;
	let invitation = 0;
	const add = (name: string, repository: Partial<Repository> = {}): Repository => {
		const created: Repository = {
			private: true,
			organization: true,
			admins: new Set([VIEWER]),
			people: new Map(),
			members: new Map(),
			invited: new Map(),
			...repository,
		};
		repositories.set(name, created);
		mkdirSync(remote(name), { recursive: true });
		execFileSync('git', ['init', '-q', '--bare', remote(name)]);
		return created;
	};
	const sees = (repository: Repository, viewer: string): boolean =>
		!repository.private ||
		repository.admins.has(viewer) ||
		repository.people.has(viewer) ||
		repository.members.has(viewer);
	const answer = (value: unknown): GhResult => ({
		stdout: typeof value === 'string' ? value : JSON.stringify(value),
		stderr: '',
		code: 0,
	});
	const failed = (stderr: string): GhResult => ({ stdout: '', stderr, code: 1 });
	const as =
		(viewer: string) =>
		async (args: readonly string[]): Promise<GhResult> => {
			calls.push([...args]);
			if (offline) return failed('error connecting to api.github.com');
			const [, path = ''] = args;
			if (path === 'user') return answer(`${IDS[viewer] ?? 1}\t${viewer}\t${viewer} Doe\n`);
			const method = args.includes('-X') ? (args[args.indexOf('-X') + 1] ?? 'GET') : 'GET';
			const fields = new Map<string, string>();
			args.forEach((arg, index) => {
				if (args[index - 1] === '-f' || args[index - 1] === '-F') {
					fields.set(arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1));
				}
			});
			const url = new URL(path, 'https://api.github.com/');
			const [, scope = '', owner = '', name = '', collection, item] = url.pathname.split('/');
			if (method === 'POST' && (path === 'user/repos' || (scope === 'orgs' && name === 'repos'))) {
				if (closed.has(owner)) return failed('gh: You need admin access (HTTP 403)');
				const created = `${scope === 'orgs' ? owner : viewer}/${fields.get('name') ?? ''}`;
				if (repositories.has(created)) return failed('gh: Validation Failed (HTTP 422)');
				add(created, {
					private: fields.get('private') === 'true',
					organization: scope === 'orgs',
					admins: new Set([viewer]),
				});
				return answer({ full_name: created });
			}
			const later = method === 'GET' && url.searchParams.get('page') !== '1';
			if (scope === 'user' && owner === 'repository_invitations') {
				if (later) return answer([]);
				const mine = [...repositories].flatMap(([fullName, repository]) =>
					[...repository.invited]
						.filter(([, invited]) => invited.login === viewer)
						.map(([id, invited]) => ({ id, fullName, repository, invited })),
				);
				if (method === 'GET') {
					return answer(
						mine.map(({ id, fullName }) => ({ id, repository: { full_name: fullName } })),
					);
				}
				const accepted = mine.find(({ id }) => String(id) === name);
				if (method !== 'PATCH' || accepted === undefined) return failed('gh: Not Found (HTTP 404)');
				accepted.repository.invited.delete(accepted.id);
				accepted.repository.people.set(viewer, 'push');
				return answer('');
			}
			const found = repositories.get(`${owner}/${name}`);
			if (scope !== 'repos' || found === undefined || !sees(found, viewer)) {
				return failed('gh: Not Found (HTTP 404)');
			}
			if (collection === undefined) {
				return answer({
					private: found.private,
					owner: { type: found.organization ? 'Organization' : 'User' },
					permissions: { admin: found.admins.has(viewer), push: true, pull: true },
				});
			}
			if (later) return answer([]);
			const login = item ?? '';
			if (collection === 'collaborators' && method === 'PUT') {
				invitation += 1;
				found.invited.set(invitation, { login, access: fields.get('permission') ?? null });
				return answer({ id: invitation });
			}
			if (collection === 'collaborators' && method === 'DELETE') {
				found.people.delete(login);
				return answer('');
			}
			if (collection === 'collaborators') {
				const direct = url.searchParams.get('affiliation') === 'direct';
				const people = direct ? found.people : new Map([...found.members, ...found.people]);
				return answer(
					[...people].map(([person, access]) => ({
						login: person,
						permissions: { [access]: true },
					})),
				);
			}
			if (collection === 'invitations' && method === 'DELETE') {
				found.invited.delete(Number(item));
				return answer('');
			}
			if (collection === 'invitations') {
				return answer(
					[...found.invited].map(([id, invited]) => ({ id, invitee: { login: invited.login } })),
				);
			}
			return failed('gh: Not Found (HTTP 404)');
		};
	return {
		run: as(VIEWER),
		as,
		calls,
		repositories,
		add,
		accept: (repository: string, login: string) => {
			const found = repositories.get(repository);
			for (const [id, invited] of found?.invited ?? []) {
				if (invited.login !== login) continue;
				found?.invited.delete(id);
				found?.people.set(login, 'push');
			}
		},
		invitees: (repository: string) =>
			[...(repositories.get(repository)?.invited.values() ?? [])].map(
				({ login, access }) => `${login}:${access ?? ''}`,
			),
		setOffline: (next: boolean) => {
			offline = next;
		},
		closeOrganization: (organization: string) => {
			closed.add(organization);
		},
	};
}

function remote(repository: string): string {
	return join(root, 'github', `${repository}.git`);
}

function requestRefs(repository: string): string[] {
	return git(remote(repository), ['for-each-ref', '--format=%(refname)', 'refs/malini/'])
		.split('\n')
		.filter((ref) => ref.length > 0);
}

function malini(login: string) {
	const other: MainContext = {
		...context,
		db: openMigratedDatabase(':memory:'),
		commands: new CommandRegistry(),
		events: createEventBus({ forwardToWindows: false }),
		appDataRoot: join(root, login),
		checkoutsRoot: join(root, login),
		resourcesRoot: join(root, login),
	};
	const started = registerScratchpad(other, { gh: github.as(login), now: () => clock });
	closers.push(() => {
		started.dispose();
		other.db.close();
	});
	return { context: other, platform: started };
}

function git(directory: string, args: readonly string[], input?: string, author = VIEWER): string {
	return execFileSync('git', ['-C', directory, '-c', 'commit.gpgsign=false', ...args], {
		input,
		encoding: 'utf8',
		stdio: ['pipe', 'pipe', 'pipe'],
		env: {
			...process.env,
			GIT_AUTHOR_NAME: author,
			GIT_AUTHOR_EMAIL: `9+${author}@users.noreply.github.com`,
			GIT_COMMITTER_NAME: author,
			GIT_COMMITTER_EMAIL: `9+${author}@users.noreply.github.com`,
		},
	}).trim();
}

function remoteFile(file: string, repository = PLAN_REPOSITORY): string | null {
	try {
		return git(remote(repository), ['show', `main:${file}`]);
	} catch {
		return null;
	}
}

function remoteNotes(repository = PLAN_REPOSITORY): string | null {
	const text = remoteFile('README.md', repository);
	return text === null ? null : `${text}\n`;
}

function remoteSubject(repository = PLAN_REPOSITORY): string {
	return git(remote(repository), ['log', '-1', '--format=%s %ae', 'main']);
}

function teammatePush(files: Readonly<Record<string, string>>, author = 'robin'): void {
	const directory = remote(PLAN_REPOSITORY);
	const parent = git(directory, ['rev-parse', 'main']);
	const entries = new Map(
		git(directory, ['ls-tree', 'main'])
			.split('\n')
			.filter((line) => line.length > 0)
			.map((line) => [line.slice(line.indexOf('\t') + 1), line] as const),
	);
	for (const [file, text] of Object.entries(files)) {
		if (text.length === 0) {
			entries.delete(file);
			continue;
		}
		const blob = git(directory, ['hash-object', '-w', '--stdin'], text);
		entries.set(file, `100644 blob ${blob}\t${file}`);
	}
	const tree = git(directory, ['mktree'], `${[...entries.values()].join('\n')}\n`);
	const commit = git(
		directory,
		['commit-tree', tree, '-p', parent, '-m', 'Edit by hand'],
		'',
		author,
	);
	git(directory, ['update-ref', 'refs/heads/main', commit, parent]);
}

function teammateEdits(edit: (text: string) => string, author = 'robin'): void {
	teammatePush({ 'README.md': edit(remoteNotes() ?? '') }, author);
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'malini-scratchpad-sync-'));
	vi.stubEnv('GIT_CONFIG_COUNT', '2');
	vi.stubEnv('GIT_CONFIG_KEY_0', 'protocol.file.allow');
	vi.stubEnv('GIT_CONFIG_VALUE_0', 'always');
	vi.stubEnv('GIT_CONFIG_KEY_1', `url.file://${join(root, 'github')}/.insteadOf`);
	vi.stubEnv('GIT_CONFIG_VALUE_1', 'https://github.com/');
	context = {
		db: openMigratedDatabase(':memory:'),
		commands: new CommandRegistry(),
		events: createEventBus({ forwardToWindows: false }),
		appDataRoot: join(root, 'app'),
		checkoutsRoot: join(root, 'app'),
		resourcesRoot: join(root, 'app'),
		isDev: false,
		appVersion: '0.0.0',
	};
	github = fakeGithub();
	github.add(REPOSITORY, {
		people: new Map([
			[VIEWER, 'admin'],
			['casey', 'push'],
			['robin', 'pull'],
		]),
	});
	synced = [];
	closers = [];
	clock = Date.parse('2026-11-23T10:00:00Z');
	context.events.subscribe('scratchpad:synced', (event) => synced.push(event));
	platform = registerScratchpad(context, { gh: github.run, now: () => clock });
});

afterEach(() => {
	for (const close of closers) close();
	platform.dispose();
	context.db.close();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

const call = {
	sync: async (repositoryFullName = REPOSITORY) =>
		notesToMarkdown(await context.commands.call('scratchpad.sync', { repositoryFullName })),
	state: (repositoryFullName = REPOSITORY) =>
		context.commands.call('scratchpad.sync-state', { repositoryFullName }),
	turn: (enabled: boolean, repositoryFullName = REPOSITORY) =>
		context.commands.call('scratchpad.set-sync', { repositoryFullName, enabled }),
	write: (text: string, repositoryFullName = REPOSITORY) =>
		context.commands.call('scratchpad.save', {
			repositoryFullName,
			content: markdownToNotes(text),
		}),
	read: async (repositoryFullName = REPOSITORY) =>
		notesToMarkdown(await context.commands.call('scratchpad.load', { repositoryFullName })),
};

const BILLING = '## Billing\n\n- [ ] Schema\n- [ ] Invoices\n';

async function sharedNotes(): Promise<string> {
	await call.write(BILLING);
	await call.turn(true);
	return call.sync();
}

async function offlineWhile(change: () => Promise<unknown>): Promise<void> {
	github.setOffline(true);
	await change();
	await call.sync();
	github.setOffline(false);
}

describe('a scratchpad shared as the README of a private plan repository', () => {
	it('stays off until turned on, and stops again once turned off', async () => {
		await call.write('Ship it\n');
		await call.sync();
		expect(github.calls).toEqual([]);
		expect(await call.state()).toEqual({
			repositoryFullName: REPOSITORY,
			enabled: false,
			home: PLAN_REPOSITORY,
			syncedAt: null,
			error: null,
			people: [],
			waitingFor: null,
			requestedBy: [],
		});

		await call.turn(true);
		await call.sync();
		expect(remoteNotes()).toBe('Ship it\n');
		expect(await call.turn(false)).toMatchObject({ enabled: false });
		github.calls.length = 0;
		await call.write('Ship it later\n');
		await call.sync();
		expect(github.calls).toEqual([]);
		expect(remoteNotes()).toBe('Ship it\n');
		await expect(
			context.commands.invoke({
				command: 'scratchpad.set-sync',
				args: { repositoryFullName: 'not a repository', enabled: true },
			}),
		).resolves.toMatchObject({ ok: false, error: expect.stringContaining('GitHub owner/name') });
	});

	it.each([
		['private', true],
		['public', false],
	])(
		'shares a %s repository to its own private plan repository, never the code repository',
		async (_, isPrivate) => {
			const source = github.repositories.get(REPOSITORY);
			if (source) source.private = isPrivate;
			expect(await sharedNotes()).toBe(BILLING);

			expect(github.repositories.get(PLAN_REPOSITORY)).toMatchObject({ private: true });
			expect(remoteFile('README.md', REPOSITORY)).toBeNull();
			expect(remoteNotes()).toBe(BILLING);
			expect(remoteSubject()).toBe('Update the scratchpad 4242+kit@users.noreply.github.com');
			expect(await call.state()).toMatchObject({
				enabled: true,
				home: PLAN_REPOSITORY,
				error: null,
				people: [VIEWER],
			});
			expect(synced).toEqual([]);
		},
	);

	it('keeps the people of the code repository in step with the plan repository', async () => {
		const source = github.repositories.get(REPOSITORY);
		source?.members.set('morgan', 'push');
		const plan = github.add(PLAN_REPOSITORY, { members: new Map([['morgan', 'push']]) });
		await sharedNotes();
		expect(github.invitees(PLAN_REPOSITORY)).toEqual(['casey:push', 'robin:pull']);

		github.accept(PLAN_REPOSITORY, 'casey');
		plan.people.set('dana', 'push');
		source?.people.delete('robin');
		source?.people.set('noa', 'maintain');
		github.calls.length = 0;
		await call.sync();
		expect(github.calls.filter(([, path = '']) => path.includes('/collaborators'))).toEqual([]);

		clock += 11 * 60_000;
		await call.sync();
		expect(github.invitees(PLAN_REPOSITORY)).toEqual(['noa:maintain']);
		expect([...plan.people.keys()]).toEqual(['casey']);
		expect(github.repositories.get(REPOSITORY)?.people.has('robin')).toBe(false);
	});

	it('merges what a teammate pushed with your own edits, and says who edited', async () => {
		await sharedNotes();
		await offlineWhile(() => call.write(`${BILLING}\nMine too\n`));
		teammateEdits((text) => `# Rocket\n\n${text.replace('- [ ] Schema', '- [x] Schema')}`);

		const merged = await call.sync();
		expect(merged).toBe('# Rocket\n\n## Billing\n\n- [x] Schema\n- [ ] Invoices\n\nMine too\n');
		expect(remoteNotes()).toBe(merged);
		expect(remoteSubject()).toBe('Update the scratchpad 4242+kit@users.noreply.github.com');
		expect(synced).toEqual([{ repositoryFullName: REPOSITORY, people: ['robin'] }]);
		expect([...(await call.state()).people].sort()).toEqual([VIEWER, 'robin']);

		await call.write(merged.replace('Mine too', 'Mine three'));
		await call.sync();
		expect(remoteNotes()).toContain('Mine three');
		expect(synced).toHaveLength(1);
	});

	it('keeps both lines when you and a teammate change the same one', async () => {
		await sharedNotes();
		await offlineWhile(() => call.write(BILLING.replace('Invoices', 'Invoices by June')));
		teammateEdits((text) => text.replace('Invoices', 'Invoices in euro'));

		expect(await call.sync()).toBe(
			'## Billing\n\n- [ ] Schema\n- [ ] Invoices by June\n- [ ] Invoices in euro\n',
		);
		expect(await call.state()).toMatchObject({ error: null });
	});

	it('keeps the other files of the plan repository, and brings back a README a teammate removed', async () => {
		await sharedNotes();
		teammatePush({ 'plan.json': '{ not json' });
		expect(await call.sync()).toBe(BILLING);
		expect(remoteFile('plan.json')).toBe('{ not json');
		expect(remoteNotes()).toBe(BILLING);

		teammatePush({ 'README.md': '' });
		expect(remoteNotes()).toBeNull();
		expect(await call.sync()).toBe(BILLING);
		expect(remoteNotes()).toBe(BILLING);
		expect(remoteFile('plan.json')).toBe('{ not json');
	});

	it('tries again when a teammate pushes at the same moment', async () => {
		await sharedNotes();
		let raced = false;
		const restore = installGitRunnerForTests((args, env, previous) => {
			if (!raced && args.includes('push')) {
				raced = true;
				teammateEdits((text) => `${text}\n- [ ] Race\n`);
			}
			return previous(args, env);
		});
		try {
			await call.write(`${BILLING}\nShip billing now\n`);
			const merged = await call.sync();
			expect(raced).toBe(true);
			expect(merged).toContain('- [ ] Race');
			expect(merged).toContain('Ship billing now');
			expect(remoteNotes()).toBe(merged);
			expect(await call.state()).toMatchObject({ error: null });
		} finally {
			restore();
		}
	});

	it('stops sharing once the plan repository turns public, and refuses to share there again', async () => {
		await sharedNotes();
		const plan = github.repositories.get(PLAN_REPOSITORY);
		if (plan) plan.private = false;
		await call.write('Leaked\n');
		await call.sync();
		expect(await call.state()).toMatchObject({ enabled: false });
		expect(remoteNotes()).toBe(BILLING);

		await expect(
			context.commands.invoke({
				command: 'scratchpad.set-sync',
				args: { repositoryFullName: REPOSITORY, enabled: true },
			}),
		).resolves.toMatchObject({ ok: false, error: expect.stringContaining('is public') });

		if (plan) plan.private = true;
		await call.turn(true);
		await call.sync();
		github.repositories.delete(PLAN_REPOSITORY);
		await call.sync();
		expect(await call.state()).toMatchObject({ enabled: false });
	});

	it('asks the owner through a hidden ref, and joins by itself once they share', async () => {
		const KITE = 'casey/kite';
		const HOME = 'casey/kite-malini-plan';
		github.add(KITE, {
			organization: false,
			admins: new Set(['casey']),
			people: new Map([
				['casey', 'admin'],
				[VIEWER, 'push'],
			]),
		});
		const casey = malini('casey');
		upsertConnectedRepository(casey.context.db, {
			id: 'repo-kite',
			fullName: KITE,
			defaultBranch: 'main',
			localPath: null,
			remoteUrl: 'https://github.com/casey/kite.git',
			createdAt: '2026-11-23T09:00:00.000Z',
		});
		const asked: ScratchpadShareRequest[] = [];
		casey.context.events.subscribe('scratchpad:share-requested', (request) => asked.push(request));
		const accepted: ScratchpadShareAcceptedEvent[] = [];
		context.events.subscribe('scratchpad:share-accepted', (event) => accepted.push(event));
		const caseyState = () =>
			casey.context.commands.call('scratchpad.sync-state', { repositoryFullName: KITE });

		await call.write('Fly\n', KITE);
		await call.turn(true, KITE);
		expect(await call.state(KITE)).toMatchObject({
			enabled: true,
			waitingFor: 'casey',
			home: HOME,
		});
		expect(requestRefs(KITE)).toEqual([`refs/malini/plan-requests/${VIEWER}`]);
		expect(github.repositories.has(HOME)).toBe(false);
		await platform.start();
		expect(await call.state(KITE)).toMatchObject({ waitingFor: 'casey' });
		expect(accepted).toEqual([]);

		await casey.platform.start();
		expect(asked).toEqual([{ repositoryFullName: KITE, people: [VIEWER] }]);
		await casey.context.commands.call('scratchpad.dismiss-share-request', {
			repositoryFullName: KITE,
		});
		expect(await casey.context.commands.call('scratchpad.share-requests', undefined)).toEqual([]);
		expect(await caseyState()).toMatchObject({ enabled: false, requestedBy: [VIEWER] });
		casey.platform.dispose();
		await casey.platform.start();
		expect(asked).toHaveLength(1);

		await casey.context.commands.call('scratchpad.set-sync', {
			repositoryFullName: KITE,
			enabled: true,
		});
		await casey.context.commands.call('scratchpad.sync', { repositoryFullName: KITE });
		expect(github.repositories.get(HOME)).toMatchObject({ private: true, organization: false });
		expect(github.invitees(HOME)).toEqual([`${VIEWER}:`]);
		expect(requestRefs(KITE)).toEqual([]);
		expect(await caseyState()).toMatchObject({ enabled: true, requestedBy: [] });

		platform.dispose();
		await platform.start();
		expect(accepted).toEqual([{ repositoryFullName: KITE, owner: 'casey' }]);
		expect(github.invitees(HOME)).toEqual([]);
		expect(await call.state(KITE)).toMatchObject({ enabled: true, waitingFor: null, error: null });
		expect(remoteNotes(HOME)).toBe('Fly\n');
		const theirs = await casey.context.commands.call('scratchpad.sync', {
			repositoryFullName: KITE,
		});
		expect(notesToMarkdown(theirs)).toBe('Fly\n');
	});

	it('asks when an organization lets only its admins make repositories, and takes it back', async () => {
		github.add('guild/forge', { admins: new Set(['casey']), people: new Map([[VIEWER, 'push']]) });
		github.closeOrganization('guild');
		await call.turn(true, 'guild/forge');
		expect(await call.state('guild/forge')).toMatchObject({ enabled: true, waitingFor: 'guild' });
		expect(requestRefs('guild/forge')).toEqual([`refs/malini/plan-requests/${VIEWER}`]);

		await call.turn(false, 'guild/forge');
		expect(requestRefs('guild/forge')).toEqual([]);
		expect(await call.state('guild/forge')).toMatchObject({ enabled: false, waitingFor: null });

		rmSync(remote('guild/forge'), { recursive: true, force: true });
		await expect(
			context.commands.invoke({
				command: 'scratchpad.set-sync',
				args: { repositoryFullName: 'guild/forge', enabled: true },
			}),
		).resolves.toMatchObject({
			ok: false,
			error:
				'Only guild can make the private guild/forge-malini-plan. Ask them to make it and add you, then try again',
		});
		expect(await call.state('guild/forge')).toMatchObject({ enabled: false });
	});

	it('makes the plan repository in your own account for a repository you own', async () => {
		github.add(`${VIEWER}/notes`, { organization: false });
		await call.write('Write\n', `${VIEWER}/notes`);
		await call.turn(true, `${VIEWER}/notes`);
		await call.sync(`${VIEWER}/notes`);
		expect(github.repositories.get(`${VIEWER}/notes-malini-plan`)).toMatchObject({
			private: true,
			organization: false,
		});
	});

	it('shares one run between calls made at once', async () => {
		await sharedNotes();
		github.calls.length = 0;
		await Promise.all([call.sync(), call.sync(), call.sync()]);
		expect(github.calls.filter(([, path]) => path === `repos/${PLAN_REPOSITORY}`)).toHaveLength(1);
	});

	it('keeps the notes when GitHub is unreachable and pushes what waited once it is back', async () => {
		await sharedNotes();
		github.setOffline(true);
		await call.write('Offline edit\n');
		expect(await call.sync()).toBe('Offline edit\n');
		expect((await call.state()).error).toMatch(/.+/u);

		github.setOffline(false);
		await call.sync();
		expect(remoteNotes()).toBe('Offline edit\n');
		expect(await call.state()).toMatchObject({ error: null });
	});
});
