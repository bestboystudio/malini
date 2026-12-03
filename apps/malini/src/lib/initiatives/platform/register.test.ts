import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CommandName } from '$contract/commands';
import type { Initiative } from '$contract/initiatives';
import { REPOSITORY_FULL_NAME_MAX_LENGTH } from '$contract/scratchpad';
import type { MainContext } from '$main/context';
import { openMigratedDatabase } from '$main/db/open';
import { scalar } from '$main/db/rows';
import { createEventBus } from '$main/events';
import { CommandRegistry } from '$main/ipc/registry';
import { registerInitiatives } from './register';

let context: MainContext;

const repositoryFullName = 'bestboyhq/malini';

beforeEach(() => {
	context = {
		db: openMigratedDatabase(':memory:'),
		commands: new CommandRegistry(),
		events: createEventBus({ forwardToWindows: false }),
		appDataRoot: '/tmp/malini',
		checkoutsRoot: '/tmp/malini',
		resourcesRoot: '/tmp/malini',
		isDev: false,
		appVersion: '0.0.0',
	};
	registerInitiatives(context, { gh: () => Promise.reject(new Error('no gh here')) });
});

afterEach(() => context.db.close());

function rows(table: string): number {
	return scalar(context.db, `SELECT COUNT(*) FROM ${table}`);
}

function create(title: string, after?: string): Promise<Initiative[]> {
	return context.commands.call('initiatives.create', {
		repositoryFullName,
		title,
		...(after === undefined ? {} : { after }),
	});
}

function titles(list: readonly Initiative[]): string[] {
	return list.map(({ title }) => title);
}

function outline(list: readonly Initiative[]): string[] {
	return list.flatMap(({ title, done, dependencies }) => [
		`${done ? 'x' : ' '} ${title}`,
		...dependencies.map((dependency) => `  ${dependency.done ? 'x' : ' '} ${dependency.title}`),
	]);
}

function idOf(list: readonly Initiative[], title: string): string {
	return (
		list.find((initiative) => initiative.title === title)?.id ??
		list.flatMap(({ dependencies }) => dependencies).find((step) => step.title === title)?.id ??
		''
	);
}

describe('initiatives', () => {
	it('keeps outcomes in the order named, inserts after a row, and a tick moves a row to the done block', async () => {
		await context.commands.call('initiatives.create', {
			repositoryFullName: 'bestboyhq/grip',
			title: 'Someday',
		});
		await create('Billing');
		const named = await create('  Launch  ');
		expect(titles(named)).toEqual(['Someday', 'Billing', 'Launch']);
		const inserted = await create('Pricing', idOf(named, 'Billing'));
		expect(titles(inserted)).toEqual(['Someday', 'Billing', 'Pricing', 'Launch']);
		expect(await context.commands.call('initiatives.list', undefined)).toEqual(inserted);

		const update = (id: string, done: boolean): Promise<Initiative[]> =>
			context.commands.call('initiatives.update', { id, done });
		const launch = idOf(inserted, 'Launch');
		expect(titles(await update(launch, true))).toEqual(['Someday', 'Launch', 'Billing', 'Pricing']);
		const pricing = idOf(inserted, 'Pricing');
		expect(titles(await update(pricing, true))).toEqual([
			'Someday',
			'Launch',
			'Pricing',
			'Billing',
		]);
		expect(titles(await update(launch, false))).toEqual([
			'Someday',
			'Pricing',
			'Launch',
			'Billing',
		]);
		const moved = await context.commands.call('initiatives.move', {
			id: idOf(inserted, 'Billing'),
			index: 0,
		});
		expect(titles(moved)).toEqual(['Someday', 'Billing', 'Pricing', 'Launch']);
		expect(moved[1]?.done).toBe(false);
		expect(moved[2]?.done).toBe(true);
	});

	it('nests with indent and outdent, orders steps, and an outcome ticks itself once its steps are done', async () => {
		await create('Launch');
		await create('Docs');
		const named = await create('Demo');
		const indent = (id: string): Promise<Initiative[]> =>
			context.commands.call('initiatives.indent', { id });
		await indent(idOf(named, 'Docs'));
		const nested = await indent(idOf(named, 'Demo'));
		expect(outline(nested)).toEqual(['  Launch', '    Docs', '    Demo']);
		await expect(
			context.commands.invoke({
				command: 'initiatives.indent',
				args: { id: idOf(named, 'Launch') },
			}),
		).resolves.toMatchObject({ ok: false, error: expect.stringContaining('nothing to nest') });

		const added = await context.commands.call('initiatives.add-dependency', {
			initiativeId: idOf(named, 'Launch'),
			title: 'Blog',
			after: idOf(named, 'Docs'),
		});
		expect(outline(added)).toEqual(['  Launch', '    Docs', '    Blog', '    Demo']);
		const outdented = await context.commands.call('initiatives.outdent', {
			id: idOf(added, 'Blog'),
		});
		expect(outline(outdented)).toEqual(['  Launch', '    Docs', '  Blog', '    Demo']);
		await expect(
			context.commands.invoke({ command: 'initiatives.indent', args: { id: idOf(added, 'Blog') } }),
		).resolves.toMatchObject({ ok: false, error: expect.stringContaining('stays an outcome') });

		const regrouped = await context.commands.call('initiatives.move-dependency', {
			id: idOf(added, 'Demo'),
			initiativeId: idOf(named, 'Launch'),
			index: 0,
		});
		expect(outline(regrouped)).toEqual(['  Launch', '    Demo', '    Docs', '  Blog']);

		const tick = (id: string, done: boolean): Promise<Initiative[]> =>
			context.commands.call('initiatives.update-dependency', { id, done });
		const docsDone = await tick(idOf(added, 'Docs'), true);
		expect(outline(docsDone)).toEqual(['  Launch', '  x Docs', '    Demo', '  Blog']);
		const allDone = await tick(idOf(added, 'Demo'), true);
		expect(outline(allDone)).toEqual(['x Launch', '  x Docs', '  x Demo', '  Blog']);
		const reopened = await tick(idOf(added, 'Docs'), false);
		expect(outline(reopened)).toEqual(['  Launch', '  x Demo', '    Docs', '  Blog']);
		const ticked = await context.commands.call('initiatives.update', {
			id: idOf(named, 'Launch'),
			done: true,
		});
		expect(outline(ticked)).toEqual(['x Launch', '  x Demo', '  x Docs', '  Blog']);
		const gone = await context.commands.call('initiatives.delete-dependency', {
			id: idOf(added, 'Demo'),
		});
		expect(outline(gone)).toEqual(['x Launch', '  x Docs', '  Blog']);
	});

	it('keeps steps in order, ticks, notes and one link per workstream', async () => {
		const [created] = await create('Ship billing');
		const initiativeId = created?.id ?? '';
		await context.commands.call('initiatives.add-dependency', { initiativeId, title: 'Schema' });
		const planned = await context.commands.call('initiatives.add-dependency', {
			initiativeId,
			title: 'Checkout page',
		});
		const steps = planned[0]?.dependencies ?? [];
		expect(steps.map(({ title }) => title)).toEqual(['Schema', 'Checkout page']);

		const dependencyId = steps[1]?.id ?? '';
		await context.commands.call('initiatives.update-dependency', { id: dependencyId, done: true });
		const link = { dependencyId, workstreamId: 'ws-checkout' };
		await context.commands.call('initiatives.link-workstream', link);
		const linked = await context.commands.call('initiatives.link-workstream', link);
		expect(linked[0]?.dependencies[0]).toEqual({
			id: dependencyId,
			title: 'Checkout page',
			done: true,
			note: null,
			workstreams: [{ workstreamId: 'ws-checkout', needs: null }],
			assignee: null,
		});

		const note = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] });
		await context.commands.call('initiatives.update', { id: initiativeId, note });
		const noted = await context.commands.call('initiatives.update-dependency', {
			id: dependencyId,
			note,
		});
		expect([noted[0]?.note, noted[0]?.dependencies[0]?.note]).toEqual([note, note]);
		const renamed = await context.commands.call('initiatives.update', {
			id: initiativeId,
			title: 'Ship billing soon',
		});
		expect(renamed[0]?.note).toBe(note);

		const left = await context.commands.call('initiatives.delete', { id: initiativeId });
		expect(left).toEqual([]);
		expect(rows('initiative_dependencies')).toBe(0);
		expect(rows('initiative_dependency_workstreams')).toBe(0);
	});

	it('ticks an outcome done and back, keeping the rest of it', async () => {
		const [created] = await create('Ship billing');
		expect(created?.done).toBe(false);
		const id = created?.id ?? '';
		const [ticked] = await context.commands.call('initiatives.update', { id, done: true });
		expect(ticked).toMatchObject({ title: 'Ship billing', done: true });
		const [renamed] = await context.commands.call('initiatives.update', { id, title: 'Billing' });
		expect(renamed?.done).toBe(true);
		const [unticked] = await context.commands.call('initiatives.update', { id, done: false });
		expect(unticked).toMatchObject({ title: 'Billing', done: false });
		await expect(
			context.commands.invoke({ command: 'initiatives.update', args: { id, done: 'yes' } }),
		).resolves.toMatchObject({ ok: false, error: expect.stringContaining('`done`') });
		expect((await context.commands.call('initiatives.list', undefined))[0]?.done).toBe(false);
	});

	it('refuses a missing repository, an empty title, a bad index, an unknown id and an empty update', async () => {
		const send = (command: CommandName, args: unknown): Promise<unknown> =>
			context.commands.invoke({ command, args });
		const refused = (field: string) => ({
			ok: false,
			error: expect.stringContaining(field),
		});

		for (const invalid of [undefined, 42, '  ', 'a'.repeat(REPOSITORY_FULL_NAME_MAX_LENGTH + 1)]) {
			await expect(
				send('initiatives.create', { repositoryFullName: invalid, title: 'Ship' }),
			).resolves.toMatchObject(refused('repositoryFullName'));
		}
		await expect(
			send('initiatives.create', { repositoryFullName, title: ' ' }),
		).resolves.toMatchObject(refused('title'));
		await expect(
			send('initiatives.create', { repositoryFullName, title: 'Line\nbreak' }),
		).resolves.toMatchObject(refused('title'));
		await expect(
			send('initiatives.create', { repositoryFullName, title: 'Ship', after: 7 }),
		).resolves.toMatchObject(refused('after'));
		await expect(
			send('initiatives.update', { id: 'missing', title: 'Renamed' }),
		).resolves.toMatchObject(refused('no initiative missing'));
		await expect(
			send('initiatives.link-workstream', { dependencyId: 'missing', workstreamId: 'ws' }),
		).resolves.toMatchObject(refused('no initiative dependency missing'));

		const [initiative] = await create('Ship billing');
		await expect(send('initiatives.update', { id: initiative?.id })).resolves.toMatchObject(
			refused('to change'),
		);
		await expect(
			send('initiatives.update', { id: initiative?.id, note: 'not a document' }),
		).resolves.toMatchObject(refused('note'));
		await expect(
			send('initiatives.move', { id: initiative?.id, index: -1 }),
		).resolves.toMatchObject(refused('index'));
		await expect(
			send('initiatives.move', { id: initiative?.id, index: 1.5 }),
		).resolves.toMatchObject(refused('index'));
		expect(rows('initiatives')).toBe(1);
	});
});
