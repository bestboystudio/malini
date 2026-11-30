import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
	app: {},
	BrowserWindow: { getAllWindows: () => [] },
	clipboard: {},
	ipcMain: { handle: vi.fn() },
	Notification: {},
	safeStorage: {},
	screen: {},
	shell: {},
}));

import type { MainContext } from '$main/context';
import { openMigratedDatabase } from '$main/db/open';
import { MainDiagnosticsLog } from '$main/diagnostics/main-diagnostics';
import { DockerOwnership } from '$main/docker/ownership';
import { ScriptedRunner } from '$main/process/test-support';
import type { AppPlatform } from '../app.platform';
import { followSavedThemeMode, registerApp, type AppDeps } from './register';
import {
	asBrowserWindow,
	createFakeHost,
	createFakeWindow,
	createTestContext,
	type FakeHost,
} from './test-support';

const KEPT_COMMANDS = [
	'app.get-secret',
	'app.set-secret',
	'app.delete-secret',
	'app.open-external-url',
	'app.theme-mode',
	'app.copy-text',
	'app.copy-image',
	'app.focus-window',
	'app.runtime-identity',
	'app.runtime-info',
	'app.streaming',
	'app.report-renderer-error',
	'app.report-toast',
	'app.recent-diagnostics',
	'app.interface-scale',
	'app.logical-viewport',
	'app.full-screen',
	'app.window-controls',
	'app.press-window-control',
	'app.close-guard',
	'app.destroy-window',
	'app.notify',
	'app.take-notification-target',
	'app.take-menu-command',
	'app.notification-permission-granted',
	'app.request-notification-permission',
	'app.list-settings',
	'app.usage-data',
	'app.share-usage-data',
	'app.lid-hold',
	'app.count-usage-step',
	'app.report-focus-loss',
	'app.hold-lid',
	'app.set-setting',
	'app.shutdown-gracefully',
	'app.shutdown-impact',
];

const DROPPED_COMMANDS = [
	'app.report-setup-step',
	'app.tint-window-controls',
	'check_backend_reachable',
	'update_check',
	'update_download_and_install',
	'update_relaunch',
	'github_request_device_code',
	'github_poll_device_token',
	'github_oauth_loopback_start',
	'github_oauth_loopback_stop',
];

let root: string;
let context: MainContext;
let host: FakeHost;
const booted: AppPlatform[] = [];

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'malini-shell-'));
	context = createTestContext(root, { db: openMigratedDatabase(':memory:') });
	host = createFakeHost();
});

afterEach(async () => {
	await Promise.all(booted.splice(0).map((platform) => platform.windowStateSaved()));
	context.db.close();
	await rm(root, { recursive: true, force: true });
});

const invoke = (command: string, args: unknown = {}) => context.commands.invoke({ command, args });

function boot(target: MainContext, overrides: Partial<AppDeps> = {}): void {
	booted.push(
		registerApp(target, {
			getMainWindow: () => null,
			host,
			ownership: new DockerOwnership({
				db: target.db,
				runner: new ScriptedRunner(),
				appDataRoot: target.appDataRoot,
				bundleIdentifier: 'app.malini.desktop.dev',
			}),
			...overrides,
		}),
	);
}

describe('registerApp', () => {
	it('registers every kept command and none of the dropped ones', () => {
		boot(context);
		const names = context.commands.names();
		for (const command of KEPT_COMMANDS) expect(names).toContain(command);
		for (const command of DROPPED_COMMANDS) expect(names).not.toContain(command);
	});

	it('answers the typed runtime identity, fingerprinting the real executable once', async () => {
		const executable = join(root, 'malini-bin');
		await writeFile(executable, 'not really a binary');
		host.executablePath = executable;
		boot(context);

		const first = await invoke('app.runtime-identity');
		expect(first.ok).toBe(true);
		if (!first.ok) return;
		expect(first.value).toEqual({
			productName: 'Malini',
			bundleIdentifier: 'app.malini.desktop.dev',
			version: '0.1.0',
			buildProfile: 'debug',
			pid: process.pid,
			executablePath: await realpath(executable),
			executableFingerprint: createHash('sha256').update('not really a binary').digest('hex'),
			appDataRoot: root,
		});
		expect(Object.keys(first.value as object).sort()).toEqual(
			[
				'appDataRoot',
				'buildProfile',
				'bundleIdentifier',
				'executableFingerprint',
				'executablePath',
				'pid',
				'productName',
				'version',
			].sort(),
		);
		await writeFile(executable, 'changed under a running process');
		expect(await invoke('app.runtime-identity')).toEqual(first);
	});

	it('a packaged build reports the release profile and the shipping identifier', async () => {
		const executable = join(root, 'malini-bin');
		await writeFile(executable, 'bin');
		host.executablePath = executable;
		const packaged = createTestContext(root, { isDev: false, appVersion: '1.2.3' });
		boot(packaged);
		const result = await packaged.commands.invoke({ command: 'app.runtime-identity', args: {} });
		expect(result).toMatchObject({
			ok: true,
			value: { bundleIdentifier: 'app.malini.desktop', buildProfile: 'release', version: '1.2.3' },
		});
		packaged.db.close();
	});

	it('opens http(s) urls through the host and refuses the rest', async () => {
		boot(context);
		expect(
			await invoke('app.open-external-url', { url: 'https://github.com/login/device' }),
		).toEqual({
			ok: true,
			value: null,
		});
		expect(host.opened).toEqual(['https://github.com/login/device']);
		expect(await invoke('app.open-external-url', { url: 'file:///etc/passwd' })).toEqual({
			ok: false,
			error: 'refusing to open a file: URL',
		});
		expect(await invoke('app.open-external-url', { url: 'nope' })).toEqual({
			ok: false,
			error: 'not a URL: nope',
		});
		expect(await invoke('app.open-external-url', {})).toMatchObject({ ok: false });
	});

	it('hands the theme mode the user picks to the host and refuses an unknown one', async () => {
		boot(context);
		expect(await invoke('app.theme-mode', { mode: 'dark' })).toEqual({ ok: true, value: null });
		expect(host.theme()).toBe('dark');
		expect(await invoke('app.theme-mode', { mode: 'sepia' })).toEqual({
			ok: false,
			error: 'theme mode must be system, light or dark',
		});
		expect(host.themeMode).toBe('dark');
	});

	it('follows the theme mode the user picked from the next boot on, before any window asks', async () => {
		boot(context);
		await invoke('app.theme-mode', { mode: 'light' });
		const restarted = createFakeHost();

		followSavedThemeMode(context.db, restarted);

		expect(restarted.themeMode).toBe('light');
	});

	it('writes clipboard text through the host', async () => {
		boot(context);
		expect(await invoke('app.copy-text', { text: 'ABCD-1234' })).toEqual({
			ok: true,
			value: null,
		});
		expect(host.clipboard).toEqual(['ABCD-1234']);
		expect(await invoke('app.copy-text', { text: 7 })).toEqual({
			ok: false,
			error: 'text must be a string',
		});
	});

	it('writes only PNG data URLs to the clipboard as an image', async () => {
		boot(context);
		const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
		const pngDataUrl = `data:image/png;base64,${png.toString('base64')}`;
		expect(await invoke('app.copy-image', { pngDataUrl })).toEqual({ ok: true, value: null });
		expect(host.clipboardImages).toEqual([png]);
		for (const rejected of [
			'data:,',
			'data:image/png;base64,',
			'data:image/png;base64,PHN2Zz4=',
			7,
		]) {
			expect(await invoke('app.copy-image', { pngDataUrl: rejected })).toEqual({
				ok: false,
				error: 'pngDataUrl must be a PNG data URL',
			});
		}
		expect(host.clipboardImages).toEqual([png]);
	});

	it('round-trips secrets with the renderer argument keys', async () => {
		boot(context);
		const args = { service: 'malini.desktop.auth', key: 'session' };
		expect(await invoke('app.get-secret', args)).toEqual({ ok: true, value: null });
		expect(await invoke('app.set-secret', { ...args, value: 's3cret' })).toEqual({
			ok: true,
			value: null,
		});
		expect(await invoke('app.get-secret', args)).toEqual({ ok: true, value: 's3cret' });
		expect(await invoke('app.delete-secret', args)).toEqual({ ok: true, value: null });
		expect(await invoke('app.get-secret', args)).toEqual({ ok: true, value: null });
	});

	it('appends a renderer error from the `{ payload }` envelope and returns the receipt', async () => {
		boot(context);
		const result = await invoke('app.report-renderer-error', {
			payload: {
				schemaVersion: 1,
				occurredAt: '2026-07-18T14:00:00+02:00',
				source: 'caught',
				route: '/w/1?x=1',
				error: { name: 'TypeError', message: 'boom', stack: null },
			},
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const receipt = result.value as { path: string; sizeBytes: number; rotated: boolean };
		expect(receipt.path).toBe(join(root, 'diagnostics', 'renderer-errors.ndjson'));
		expect(receipt.rotated).toBe(false);
		const record = JSON.parse((await readFile(receipt.path, 'utf8')).trim());
		expect(record.runtime).toEqual({
			productName: 'Malini',
			bundleIdentifier: 'app.malini.desktop.dev',
			version: '0.1.0',
			pid: process.pid,
		});
		expect(
			await invoke('app.report-renderer-error', {
				payload: {
					schemaVersion: 2,
					occurredAt: '2026-07-18T14:00:00+02:00',
					source: 'caught',
					route: '/',
					error: { name: 'E', message: 'm', stack: null },
				},
			}),
		).toEqual({ ok: false, error: 'unsupported renderer error schema version: 2' });
		expect(await invoke('app.report-renderer-error', { payload: null })).toEqual({
			ok: false,
			error: 'invalid renderer error payload: expected an object',
		});
	});

	it('records toasts and serves main and renderer diagnostics merged, newest first, telling the workstream a toast is about from the one on screen', async () => {
		boot(context);
		await invoke('app.report-renderer-error', {
			payload: {
				schemaVersion: 1,
				occurredAt: '2026-09-23T08:00:00.000Z',
				source: 'caught',
				route: '/workstreams/ws-9',
				error: { name: 'TypeError', message: 'x is undefined', stack: null },
			},
		});
		const mainLog = new MainDiagnosticsLog({
			appDataRoot: root,
			runtime: { productName: 'Malini', bundleIdentifier: 'b', version: '0.1.0', pid: 1 },
			now: () => new Date('2026-09-23T08:00:01.000Z'),
		});
		mainLog.record({
			level: 'error',
			source: 'ipc-command',
			message: 'io error: EACCES: permission denied',
			command: 'repositories.archive-workstream',
			workstreamId: 'ws-9',
			durationMs: 31,
		});
		mainLog.record({
			level: 'info',
			source: 'console',
			message: 'agent: reaped 0 orphaned run(s) on startup',
		});
		const toast = await invoke('app.report-toast', {
			payload: {
				schemaVersion: 1,
				occurredAt: '2026-09-23T08:00:02.000Z',
				route: '/workstreams/ws-9?agent=chat-1',
				level: 'error',
				text: 'Could not archive Neon Circuit · It is in use, so nothing was removed.',
				workstreamId: 'ws-2',
			},
		});
		expect(toast).toMatchObject({ ok: true });

		const recent = await invoke('app.recent-diagnostics', { limit: 10 });

		expect(recent).toEqual({
			ok: true,
			value: [
				expect.objectContaining({
					process: 'renderer',
					level: 'error',
					source: 'toast',
					message: 'Could not archive Neon Circuit · It is in use, so nothing was removed.',
					workstreamId: 'ws-2',
					viewing: 'ws-9',
					route: '/workstreams/ws-9?agent=%5Bredacted%5D',
				}),
				expect.objectContaining({
					process: 'main',
					source: 'ipc-command',
					command: 'repositories.archive-workstream',
					durationMs: 31,
					workstreamId: 'ws-9',
					viewing: null,
				}),
				expect.objectContaining({
					process: 'renderer',
					source: 'caught',
					errorName: 'TypeError',
					message: 'x is undefined',
					workstreamId: null,
					viewing: 'ws-9',
				}),
			],
		});
		expect(await invoke('app.recent-diagnostics', { limit: 1 })).toMatchObject({
			value: [{ source: 'toast' }],
		});
		expect(await invoke('app.recent-diagnostics', { limit: 0 })).toEqual({
			ok: false,
			error: 'invalid args: `limit` must be a positive integer',
		});
		expect(
			await invoke('app.report-toast', { payload: { schemaVersion: 1, level: 'shout' } }),
		).toMatchObject({ ok: false, error: expect.stringContaining('invalid toast payload') });
	});

	it('serves the window, notification and update commands through the registry', async () => {
		const main = createFakeWindow();
		boot(context, { getMainWindow: () => asBrowserWindow(main.window) });

		expect(await invoke('app.focus-window')).toEqual({ ok: true, value: null });
		expect(main.calls).toEqual(['show', 'focus']);
		expect(await invoke('app.interface-scale', { scale: 1.1 })).toEqual({
			ok: true,
			value: null,
		});
		expect(main.zoom).toBe(1.1);
		expect(await invoke('app.logical-viewport')).toEqual({
			ok: true,
			value: { width: 1280, height: 800 },
		});
		expect(await invoke('app.close-guard', { armed: true })).toEqual({ ok: true, value: null });
		expect(main.emit('close').defaultPrevented).toBe(true);
		expect(await invoke('app.destroy-window')).toEqual({ ok: true, value: null });
		expect(main.destroyed).toBe(true);

		expect(await invoke('app.notify', { options: { title: 'Done', body: 'ws-1' } })).toEqual({
			ok: true,
			value: null,
		});
		expect(host.notifications).toEqual([{ title: 'Done', body: 'ws-1' }]);
		expect(await invoke('app.notification-permission-granted')).toEqual({
			ok: true,
			value: true,
		});
		expect(await invoke('app.request-notification-permission')).toEqual({
			ok: true,
			value: 'granted',
		});
	});

	it('puts Open Folder, Find Repository, Accounts and Settings in the menu bar icon, each handed to the window once', async () => {
		boot(context, { platform: 'darwin' });
		expect(host.tray?.icon).toBe(join(context.resourcesRoot, 'build', 'tray', 'trayTemplate.png'));
		const items = host.tray?.items ?? [];
		expect(items.map((item) => ('label' in item ? item.label : item.type))).toEqual([
			'Open Folder…',
			'Find Repository…',
			'separator',
			'Accounts…',
			'Settings…',
		]);

		for (const [label, command] of [
			['Find Repository…', 'find-repository'],
			['Accounts…', 'accounts'],
		] as const) {
			const item = items.find((entry) => 'label' in entry && entry.label === label);
			if (item && 'click' in item) item.click();
			expect(await invoke('app.take-menu-command')).toEqual({ ok: true, value: { command } });
			expect(await invoke('app.take-menu-command')).toEqual({ ok: true, value: null });
		}
		expect(host.openedWindows).toBe(2);
	});

	it.each([
		['win32', 'tray.ico', 'Exit Malini'],
		['linux', 'tray.png', 'Quit Malini'],
	] as const)(
		'keeps Malini a click away in the %s tray once its window closes, and quits from there',
		(platform, icon, quit) => {
			boot(context, { platform });
			expect(host.tray?.icon).toBe(join(context.resourcesRoot, 'build', 'tray', icon));
			const items = host.tray?.items ?? [];
			expect(items.map((item) => ('label' in item ? item.label : item.type))).toEqual([
				'Open Malini',
				'separator',
				'Open Folder…',
				'Find Repository…',
				'separator',
				'Accounts…',
				'Settings…',
				'separator',
				quit,
			]);
			expect(items.at(-1)).toEqual({ label: quit, role: 'quit' });

			host.tray?.open();
			const first = items[0];
			if (first && 'click' in first) first.click();
			expect(host.openedWindows).toBe(2);
		},
	);

	it.each([
		'trayTemplate.png',
		'trayTemplate@2x.png',
		'tray.png',
		'tray@2x.png',
		'tray.ico',
	] as const)('ships %s, so the tray never stops a launch', (icon) => {
		expect(existsSync(join(import.meta.dirname, '../../../../build/tray', icon))).toBe(true);
	});

	it('focuses the window on a click of the menu bar icon and badges it with how many chats are unread', async () => {
		const main = createFakeWindow();
		boot(context, { getMainWindow: () => asBrowserWindow(main.window) });

		host.tray?.open();
		expect(main.calls).toEqual(['show', 'focus']);
		expect(await invoke('app.take-menu-command')).toEqual({ ok: true, value: null });

		const badge = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
		expect(await invoke('app.unread-chats', { count: 3, icon: badge })).toEqual({
			ok: true,
			value: null,
		});
		expect(host.tray).toMatchObject({ count: 3, badge });
		for (const args of [
			{ count: -1, icon: null },
			{ count: 1.5, icon: null },
			{ count: '2', icon: null },
			{ count: 4 },
			{ count: 4, icon: 'badge.png' },
			{ count: 4, icon: new Uint8Array([0x47, 0x49, 0x46, 0x38]) },
			{ count: 4, icon: new Uint8Array(64 * 1024 + 1).fill(0x89) },
		]) {
			expect(await invoke('app.unread-chats', args)).toMatchObject({ ok: false });
		}
		expect(host.tray).toMatchObject({ count: 3, badge });

		for (const created of host.windowCreated) created(asBrowserWindow(main.window));
		main.emit('closed');
		expect(host.tray).toMatchObject({ count: 0, badge: null });
	});

	it('shows a File menu that starts workstreams and chats, reopens closed chats and adds repositories, outside a packaged build too', () => {
		boot(context);
		const file = host.applicationMenu.find((menu) => menu.label === 'File');
		const items = Array.isArray(file?.submenu) ? file.submenu : [];

		expect(
			items
				.filter((item) => item.id)
				.slice(0, 5)
				.map(({ label, accelerator }) => [label, accelerator]),
		).toEqual([
			['New Workstream', 'CommandOrControl+N'],
			['New Chat', 'CommandOrControl+T'],
			['Reopen Closed Chat', 'CommandOrControl+Shift+T'],
			['Open Folder…', 'CommandOrControl+O'],
			['Find Repository…', undefined],
		]);
		expect(items.map((item) => item.role)).toContain('close');
	});
});
