import { join } from 'node:path';
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron';
import type { RecentDiagnosticsArgs, ReportToastArgs } from '$contract/diagnostics';
import type {
	AppendRendererErrorArgs,
	CloseGuardArgs,
	NotifyArgs,
	OpenExternalUrlArgs,
	PressWindowControlArgs,
	SecretKeyArgs,
	SetClipboardImageArgs,
	SetClipboardTextArgs,
	SetInterfaceScaleArgs,
	SetSecretArgs,
	SetThemeModeArgs,
	ThemeMode,
	UnreadChatsArgs,
} from '$contract/commands';
import type { FocusLeftWindow, FocusLossArgs } from '$contract/system';
import { CONTRACT_REFERENCE } from '$contract/contract-reference.generated';
import { APP_STARTED_CHANNEL } from '$contract/events';
import type { MainContext } from '$main/context';
import type { MaliniDatabase } from '$main/db/driver';
import { readDiagnostics } from '$main/diagnostics/diagnostics-files';
import type { DockerOwnership } from '$main/docker/ownership';
import { DockerCliReaper, type ContainerReaper } from '$main/docker/reclaim';
import { currentEnvironment } from '$main/process/environment';
import { createNodeProcessRunner, processIsAlive, type ProcessRunner } from '$main/process/runner';
import { osFor } from '$shared/os/os.platform';
import type { AppPlatform } from '../app.platform';
import {
	ConfirmedShutdown,
	openAgentRunCount,
	readShutdownImpact,
	type ShutdownChildren,
	type ShutdownImpactSources,
} from './graceful-shutdown';
import { AppError } from './app-error';
import { announceUpdate } from './contract-updates';
import { RendererErrorLog } from './renderer-errors';
import { bundleIdentifierFor, createRuntimeIdentityProvider } from './runtime-identity';
import { RendererSecretStore } from './secrets';
import { applicationMenu } from './menu';
import { readProblemReport, reportProblem } from './problem-report';
import { getSetting, listSettings, setSetting } from './settings.repository';
import { createElectronShellHost, type ShellHost, type TrayItem } from './shell-host';
import { StreamingDetector } from './streaming';
import { startUpdates } from './updates';
import { startUsageData, type UsageData } from './usage-data';
import { readUsageReport } from './usage-report';
import { isUsageStep } from './usage-steps';
import { createWindowCommands, type WindowCommands } from './window';
import { defineWindowControlsCommands } from './window-controls';
import { lidTools, startLidHold } from './lid-hold';

export interface AppDeps {
	getMainWindow(): BrowserWindow | null;
	readonly host?: ShellHost;
	readonly ownership: DockerOwnership;
	readonly runner?: ProcessRunner;
	readonly reaper?: ContainerReaper;
	readonly cancelAgentRuns?: () => Promise<number> | number;
	readonly containerCount?: () => number;
	readonly usageAccount?: () => Promise<string | null>;
	readonly profilePublished?: () => boolean;
	readonly freshInstall?: boolean;
	readonly platform?: NodeJS.Platform;
	readonly focusLoss?: (args: FocusLossArgs) => FocusLeftWindow | null;
}

export function registerApp(context: MainContext, deps: AppDeps): AppPlatform {
	const host = deps.host ?? createElectronShellHost();
	const usageData = startUsageData(context, {
		mainWindow: deps.getMainWindow,
		...(deps.usageAccount ? { account: deps.usageAccount } : {}),
		...(deps.profilePublished ? { published: deps.profilePublished } : {}),
		...(deps.freshInstall === undefined ? {} : { freshInstall: deps.freshInstall }),
	});
	const window = defineShellCommands(context, deps, host, usageData);
	defineSettingsCommands(context);
	context.commands.define('app.share-usage-data', (args: unknown): void =>
		usageData.share(requireBoolean(args, 'shared')),
	);
	context.commands.define('app.count-usage-step', (args: unknown): void => {
		if (!isUsageStep(args))
			throw new AppError('invalid-argument', 'invalid args: not a usage step');
		usageData.step(args);
	});
	context.commands.define('app.report-focus-loss', (args: unknown): FocusLeftWindow | null => {
		const loss =
			deps.focusLoss?.({
				blurredAt: requireNumber(args, 'blurredAt'),
				userMayHaveLeft: requireBoolean(args, 'userMayHaveLeft'),
			}) ?? null;
		if (loss) usageData.focusLeftWindow(loss);
		return loss;
	});
	context.commands.define('app.problem-report', () => readProblemReport(context, new Date()));
	context.commands.define('app.report-problem', (args: unknown) => reportProblem(args));
	const lid = startLidHold(
		context,
		deps.runner ?? createNodeProcessRunner(),
		lidTools(!context.isDev, process.env),
		deps.platform ?? process.platform,
	);
	context.commands.define('app.lid-hold', () => lid.state());
	context.commands.define('app.hold-lid', (args: unknown) => lid.hold(requireBoolean(args, 'on')));
	const showMenu = (update: MenuItemConstructorOptions | null): void =>
		host.showApplicationMenu(
			applicationMenu(host.productName, update, (command) => window.chooseMenuCommand(command)),
		);
	showMenu(null);
	const updates = startUpdates(context, showMenu);
	return {
		...defineShutdownCommands(context, deps),
		shutdownUsageData: () => usageData.shutdown(),
		stopLidHold: () => lid.stop(),
		windowStateSaved: () => window.windowStateSaved(),
		exit: () => updates.exit(),
		announceUpdate: () => announceUpdate(context, CONTRACT_REFERENCE),
		announceStart: () => context.events.emit(APP_STARTED_CHANNEL, { version: context.appVersion }),
		streaming: new StreamingDetector(context, deps.runner ?? createNodeProcessRunner()),
	};
}

function defineShellCommands(
	context: MainContext,
	deps: AppDeps,
	host: ShellHost,
	usageData: UsageData,
): WindowCommands {
	const { commands, events } = context;
	const bundleIdentifier = bundleIdentifierFor(context.isDev);

	const secrets = new RendererSecretStore(context.appDataRoot, host);
	commands.define('app.get-secret', (args: SecretKeyArgs) => secrets.get(args?.service, args?.key));
	commands.define('app.set-secret', (args: SetSecretArgs) =>
		secrets.set(args?.service, args?.key, args?.value),
	);
	commands.define('app.delete-secret', (args: SecretKeyArgs) =>
		secrets.delete(args?.service, args?.key),
	);

	commands.define('app.open-external-url', async (args: OpenExternalUrlArgs) => {
		const url = args?.url;
		if (typeof url !== 'string' || url.length === 0)
			throw new AppError('invalid-argument', 'url must be a string');
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			throw new AppError('invalid-argument', `not a URL: ${url}`);
		}
		if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
			throw new AppError('invalid-argument', `refusing to open a ${parsed.protocol} URL`);
		}
		await host.openExternal(url);
	});
	commands.define('app.theme-mode', (args: SetThemeModeArgs) => {
		const mode = themeMode(args?.mode);
		setSetting(context.db, THEME_MODE_SETTING, mode);
		host.followThemeMode(mode);
	});
	commands.define('app.copy-text', async (args: SetClipboardTextArgs) => {
		if (typeof args?.text !== 'string')
			throw new AppError('invalid-argument', 'text must be a string');
		if (args.html !== undefined && typeof args.html !== 'string') {
			throw new AppError('invalid-argument', 'html must be a string');
		}
		await host.clipboardWriteText(args.text, args.html);
	});
	commands.define('app.copy-image', async (args: SetClipboardImageArgs) => {
		const pngDataUrl = args?.pngDataUrl;
		if (typeof pngDataUrl !== 'string' || !pngDataUrl.startsWith(PNG_DATA_URL)) {
			throw new AppError('invalid-argument', 'pngDataUrl must be a PNG data URL');
		}
		const png = Buffer.from(pngDataUrl.slice(PNG_DATA_URL.length), 'base64');
		if (!png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
			throw new AppError('invalid-argument', 'pngDataUrl must be a PNG data URL');
		}
		await host.clipboardWriteImage(png);
	});

	const runtimeIdentity = createRuntimeIdentityProvider({
		productName: host.productName,
		version: context.appVersion,
		isDev: context.isDev,
		executablePath: host.executablePath,
		appDataRoot: context.appDataRoot,
	});
	commands.define('app.runtime-identity', () => runtimeIdentity());
	commands.define('app.runtime-info', () => ({
		app: context.appVersion,
		electron: process.versions.electron ?? '',
		node: process.versions.node,
		chrome: process.versions.chrome ?? '',
		sqlite: context.db.sqliteVersion(),
		dataDirectory: context.appDataRoot,
	}));

	const rendererErrors = new RendererErrorLog(context.appDataRoot, {
		productName: host.productName,
		bundleIdentifier,
		version: context.appVersion,
		pid: process.pid,
	});
	commands.define('app.report-renderer-error', (args: AppendRendererErrorArgs) =>
		rendererErrors.persist(args?.payload),
	);
	commands.define('app.report-toast', async (args: ReportToastArgs) => {
		const receipt = await rendererErrors.persistToast(args?.payload);
		if (typeof args.stack === 'string') usageData.toastShown(args.payload.level, args.stack);
		return receipt;
	});
	commands.define('app.recent-diagnostics', (args: RecentDiagnosticsArgs) =>
		readDiagnostics(context.appDataRoot, {
			minimumLevel: 'warn',
			withToasts: true,
			limit: recentDiagnosticsLimit(args?.limit),
		}).reverse(),
	);

	const window = createWindowCommands({
		getMainWindow: () => deps.getMainWindow(),
		host,
		events,
		appDataRoot: context.appDataRoot,
	});
	defineWindowControlsCommands(commands, () => deps.getMainWindow());
	commands.define('app.focus-window', () => window.focusMainWindow());
	commands.define('app.interface-scale', (args: SetInterfaceScaleArgs) =>
		window.setInterfaceScale(args),
	);
	commands.define('app.logical-viewport', () => window.logicalViewport());
	commands.define('app.full-screen', () => window.isFullScreen());
	commands.define('app.window-controls', () => window.windowControls());
	commands.define('app.press-window-control', (args: PressWindowControlArgs) =>
		window.pressWindowControl(args),
	);
	commands.define('app.close-guard', (args: CloseGuardArgs) => window.setCloseGuard(args));
	commands.define('app.destroy-window', () => window.destroy());
	commands.define('app.notify', (args: NotifyArgs) => window.notify(args));
	commands.define('app.take-notification-target', () => window.takeNotificationTarget());
	commands.define('app.take-menu-command', () => window.takeMenuCommand());
	showTray(context, host, window, deps.platform ?? process.platform);
	commands.define('app.unread-chats', (args: UnreadChatsArgs) =>
		host.showTrayCount(unreadCount(args?.count), trayBadge(args?.icon)),
	);
	host.onWindowCreated((created) => created.on('closed', () => host.showTrayCount(0, null)));
	commands.define('app.notification-permission-granted', () =>
		window.isNotificationPermissionGranted(),
	);
	commands.define('app.request-notification-permission', () =>
		window.requestNotificationPermission(),
	);
	return window;
}

const TRAY_ICONS: Partial<Record<NodeJS.Platform, string>> = {
	darwin: 'trayTemplate.png',
	win32: 'tray.ico',
};

function showTray(
	context: MainContext,
	host: ShellHost,
	window: WindowCommands,
	platform: NodeJS.Platform,
): void {
	const icon = join(context.resourcesRoot, 'build', 'tray', TRAY_ICONS[platform] ?? 'tray.png');
	const shortcuts: TrayItem[] = [
		{ label: 'Open Folder…', click: () => window.chooseMenuCommand('open-folder') },
		{ label: 'Find Repository…', click: () => window.chooseMenuCommand('find-repository') },
		{ type: 'separator' },
		{ label: 'Accounts…', click: () => window.chooseMenuCommand('accounts') },
		{ label: 'Settings…', click: () => window.chooseMenuCommand('settings') },
	];
	const open = (): void => window.focusMainWindow();
	if (platform === 'darwin') {
		host.showTray(icon, shortcuts, open);
		return;
	}
	host.showTray(
		icon,
		[
			{ label: `Open ${host.productName}`, click: open },
			{ type: 'separator' },
			...shortcuts,
			{ type: 'separator' },
			{ label: `${osFor(platform).quit} ${host.productName}`, role: 'quit' },
		],
		open,
	);
}

function defineSettingsCommands(context: MainContext): void {
	const { db, commands } = context;

	commands.define('app.list-settings', (): Record<string, string> => listSettings(db));

	commands.define('app.usage-data', () => ({
		doNotTrack: currentEnvironment().doNotTrack,
		report: readUsageReport(db, new Date()),
	}));

	commands.define('app.set-setting', (args: unknown): void =>
		setSetting(db, requireString(args, 'key'), requireString(args, 'value')),
	);
}

function defineShutdownCommands(
	context: MainContext,
	deps: AppDeps,
): Pick<AppPlatform, 'shutdownGracefully' | 'shutdownImpact'> {
	const { db, commands } = context;
	const runner = deps.runner ?? createNodeProcessRunner();
	const reaper = deps.reaper ?? new DockerCliReaper(runner);
	const children: ShutdownChildren = {
		cancelAgentRuns: deps.cancelAgentRuns ?? (() => 0),
	};
	const shutdown = new ConfirmedShutdown({
		db,
		ownership: deps.ownership,
		reaper,
		children,
		ownerIsAlive: processIsAlive,
	});
	const impactSources: Partial<ShutdownImpactSources> = {
		agentRuns: () => openAgentRunCount(db),
		...(deps.containerCount ? { containers: deps.containerCount } : {}),
	};

	const platform: Pick<AppPlatform, 'shutdownGracefully' | 'shutdownImpact'> = {
		shutdownGracefully: (budgetMs) => shutdown.run(budgetMs),
		shutdownImpact: () => readShutdownImpact(impactSources),
	};

	commands.define('app.shutdown-gracefully', () => platform.shutdownGracefully());
	commands.define('app.shutdown-impact', () => platform.shutdownImpact());

	return platform;
}

const MAX_RECENT_DIAGNOSTICS = 200;
const PNG_DATA_URL = 'data:image/png;base64,';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TRAY_BADGE_LIMIT = 64 * 1024;

function recentDiagnosticsLimit(requested: unknown): number {
	if (typeof requested !== 'number' || !Number.isInteger(requested) || requested < 1) {
		throw new AppError('invalid-argument', 'invalid args: `limit` must be a positive integer');
	}
	return Math.min(requested, MAX_RECENT_DIAGNOSTICS);
}

function unreadCount(count: unknown): number {
	if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
		throw new AppError(
			'invalid-argument',
			'invalid args: `count` must be a whole number, 0 or more',
		);
	}
	return count;
}

function trayBadge(icon: unknown): Uint8Array | null {
	if (icon === null) return null;
	if (
		!(icon instanceof Uint8Array) ||
		icon.byteLength > TRAY_BADGE_LIMIT ||
		!Buffer.from(icon.subarray(0, PNG_SIGNATURE.length)).equals(PNG_SIGNATURE)
	) {
		throw new AppError(
			'invalid-argument',
			'invalid args: `icon` must be PNG bytes of 64 KB or less, or null',
		);
	}
	return icon;
}

function requireString(args: unknown, key: string): string {
	const value = typeof args === 'object' && args !== null ? Reflect.get(args, key) : undefined;
	if (typeof value !== 'string')
		throw new AppError('invalid-argument', `invalid args: \`${key}\` must be a string`);
	return value;
}

function requireNumber(args: unknown, key: string): number {
	const value = typeof args === 'object' && args !== null ? Reflect.get(args, key) : undefined;
	if (typeof value !== 'number' || !Number.isFinite(value))
		throw new AppError('invalid-argument', `invalid args: \`${key}\` must be a number`);
	return value;
}

function requireBoolean(args: unknown, key: string): boolean {
	const value = typeof args === 'object' && args !== null ? Reflect.get(args, key) : undefined;
	if (typeof value !== 'boolean')
		throw new AppError('invalid-argument', `invalid args: \`${key}\` must be a boolean`);
	return value;
}

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'];
const THEME_MODE_SETTING = 'app.theme-mode';

export function followSavedThemeMode(db: MaliniDatabase, host: ShellHost): void {
	const setting = getSetting(db, THEME_MODE_SETTING);
	const saved = THEME_MODES.find((mode) => mode === setting);
	if (saved) host.followThemeMode(saved);
}

function themeMode(mode: unknown): ThemeMode {
	const known = THEME_MODES.find((candidate) => candidate === mode);
	if (!known) throw new AppError('invalid-argument', 'theme mode must be system, light or dark');
	return known;
}
