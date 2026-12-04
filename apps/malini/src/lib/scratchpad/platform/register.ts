import {
	REPOSITORY_FULL_NAME_MAX_LENGTH,
	SCRATCHPAD_CONTENT_MAX_LENGTH,
	type ScratchpadSync,
} from '$contract/scratchpad';
import type { MainContext } from '$main/context';
import { isRecord } from '$main/db/rows';
import { isScratchpadContent } from '../domain/scratchpad';
import { isGithubRepository } from './github-plan';
import {
	dismissShareRequests,
	pendingShareRequests,
	scratchpadSync,
} from './scratchpad-sync.repository';
import { ScratchpadError } from './scratchpad-error';
import { ScratchpadSyncService, type ScratchpadSyncDeps } from './scratchpad-sync.service';
import { readScratchpad, writeScratchpad } from './scratchpads.repository';

export type ScratchpadPlatform = Readonly<{ start(): Promise<void>; dispose(): void }>;

export function registerScratchpad(
	context: MainContext,
	deps: ScratchpadSyncDeps,
): ScratchpadPlatform {
	const { db, commands } = context;
	const github = new ScratchpadSyncService(context, deps);

	commands.define('scratchpad.load', (args: unknown) =>
		readScratchpad(db, repositoryFullName(args)),
	);

	commands.define('scratchpad.save', (args: unknown) => {
		const repository = repositoryFullName(args);
		writeScratchpad(db, repository, content(args));
		github.pushSoon(repository);
	});

	async function syncState(repository: string): Promise<ScratchpadSync> {
		const state = scratchpadSync(db, repository);
		if (state.enabled || !isGithubRepository(repository)) {
			return state.enabled ? state : { ...state, home: null };
		}
		const known = github.knownHome(repository);
		const home = known !== undefined ? known : await github.homeOf(repository).catch(() => null);
		return { ...state, home };
	}

	commands.define('scratchpad.sync-state', (args: unknown) => syncState(repositoryFullName(args)));

	commands.define('scratchpad.set-sync', async (args: unknown) => {
		const repository = repositoryFullName(args);
		const enabled = isRecord(args) ? args['enabled'] : undefined;
		if (typeof enabled !== 'boolean') {
			throw new ScratchpadError(
				'invalid-argument',
				'invalid args: `enabled` must be true or false',
			);
		}
		if (enabled && !isGithubRepository(repository)) {
			throw new ScratchpadError(
				'invalid-argument',
				'invalid args: `repositoryFullName` must be a GitHub owner/name to share',
			);
		}
		if (enabled) await github.turnOn(repository);
		else await github.turnOff(repository);
		return syncState(repository);
	});

	commands.define('scratchpad.sync', async (args: unknown) => {
		const repository = repositoryFullName(args);
		await github.sync(repository);
		return readScratchpad(db, repository);
	});

	commands.define('scratchpad.share-requests', async () => {
		await github.findRequests();
		return pendingShareRequests(db);
	});

	commands.define('scratchpad.dismiss-share-request', (args: unknown) => {
		dismissShareRequests(db, repositoryFullName(args));
	});

	return { start: () => github.start(), dispose: () => github.dispose() };
}

function repositoryFullName(args: unknown): string {
	const value = isRecord(args) ? args['repositoryFullName'] : undefined;
	if (
		typeof value !== 'string' ||
		value.trim().length === 0 ||
		value.length > REPOSITORY_FULL_NAME_MAX_LENGTH
	) {
		throw new ScratchpadError(
			'invalid-argument',
			'invalid args: `repositoryFullName` must be a repository name',
		);
	}
	return value.trim();
}

function content(args: unknown): string {
	const value = isRecord(args) ? args['content'] : undefined;
	if (
		typeof value !== 'string' ||
		value.length > SCRATCHPAD_CONTENT_MAX_LENGTH ||
		!isScratchpadContent(value)
	) {
		throw new ScratchpadError(
			'invalid-argument',
			'invalid args: `content` must be a scratchpad document',
		);
	}
	return value;
}
