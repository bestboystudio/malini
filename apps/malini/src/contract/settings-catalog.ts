import {
	BROWSER_AUTOPILOT_SETTING,
	COMPACT_OUTPUT_SETTING,
	CONTEXT_WINDOW_SETTING,
	DEFAULT_BROWSER_AUTOPILOT,
	DEFAULT_CONTEXT_WINDOW,
	DEFAULT_VARIANT_COUNT,
	OPTIMIZE_CONTEXT_SETTING,
	STE_REPLIES_SETTING,
	VARIANT_COUNT_SETTING,
} from './agent';
import {
	AUTOMATIONS_MAX_CONCURRENT_SETTING,
	DEFAULT_AUTOMATIONS_MAX_CONCURRENT,
} from './automations';
import {
	DEFAULT_MERGE_QUEUE_FIX_ATTEMPTS,
	MERGE_QUEUE_FIX_ATTEMPTS_SETTING,
	SIGN_CONTRIBUTIONS_SETTING,
} from './pull-requests';

export type SettingPlace =
	| 'accounts'
	| 'agents'
	| 'look'
	| 'mac'
	| 'skills'
	| 'mcp-servers'
	| 'marketplace'
	| 'secrets'
	| 'autofill'
	| 'automations'
	| 'brain'
	| 'profile';

export type SettingPlaceInfo = Readonly<{
	label: string;
	path: readonly string[];
	inSettings: boolean;
}>;

export type SettingEntry = Readonly<{
	id: string;
	title: string;
	line: string;
	place: SettingPlace;
	terms: readonly string[];
	key?: string;
	default?: string;
}>;

export const SETTING_PLACES: Readonly<Record<SettingPlace, SettingPlaceInfo>> = {
	accounts: { label: 'Accounts', path: ['Settings', 'Accounts'], inSettings: true },
	agents: { label: 'Agents', path: ['Settings', 'Agents'], inSettings: true },
	look: { label: 'Look & sound', path: ['Settings', 'Look & sound'], inSettings: true },
	mac: { label: 'This Mac', path: ['Settings', 'This Mac'], inSettings: true },
	skills: { label: 'Tools', path: ['Tools'], inSettings: false },
	'mcp-servers': { label: 'Tools', path: ['Tools'], inSettings: false },
	marketplace: { label: 'Tools', path: ['Tools'], inSettings: false },
	secrets: { label: 'Tools', path: ['Tools'], inSettings: false },
	autofill: { label: 'Tools', path: ['Tools'], inSettings: false },
	automations: { label: 'Automations', path: ['Automations', 'Settings'], inSettings: false },
	brain: { label: 'Brain', path: ['Brain', 'Settings'], inSettings: false },
	profile: { label: 'Profile', path: ['Profile'], inSettings: false },
};

export const SETTINGS_CATALOG: readonly SettingEntry[] = [
	{
		id: 'github',
		title: 'GitHub',
		line: 'Sign in with the GitHub CLI. Malini clones, pushes and opens pull requests as you.',
		place: 'accounts',
		terms: ['gh', 'login', 'sign in', 'sign out', 'token', 'auth', 'account', 'git'],
	},
	{
		id: 'claude-code',
		title: 'Claude Code',
		line: 'The claude command Malini runs: its login, its version and its update.',
		place: 'accounts',
		terms: ['anthropic', 'claude', 'login', 'subscription', 'max', 'pro', 'update', 'version'],
	},
	{
		id: 'deepseek',
		title: 'DeepSeek',
		line: 'An API key for DeepSeek models, sealed in your keychain.',
		place: 'accounts',
		terms: ['api key', 'provider', 'model', 'keychain'],
	},
	{
		id: 'opencode',
		title: 'OpenCode',
		line: 'An API key for OpenCode Zen, Go or Console, sealed in your keychain.',
		place: 'accounts',
		terms: ['api key', 'provider', 'model', 'zen', 'go', 'keychain'],
	},
	{
		id: 'chatgpt',
		title: 'ChatGPT',
		line: "Continue with ChatGPT to run your plan's models.",
		place: 'accounts',
		terms: ['openai', 'codex', 'gpt', 'plan', 'sign in', 'provider', 'model'],
	},
	{
		id: 'bestboy',
		title: 'Bestboy',
		line: 'Your Bestboy account, for your profile and your stats.',
		place: 'accounts',
		terms: ['sign in', 'account', 'profile', 'stats'],
	},
	{
		id: 'planning-model',
		title: 'Planning model',
		line: 'Used for Plan mode and for producing an implementation-ready plan.',
		place: 'agents',
		terms: ['model', 'default model', 'plan mode', 'opus', 'sonnet', 'haiku', 'fable'],
	},
	{
		id: 'implementation-model',
		title: 'Implementation model',
		line: 'Used for Agent mode and for implementing an approved plan in a fresh chat.',
		place: 'agents',
		terms: ['model', 'default model', 'agent mode', 'coding', 'opus', 'sonnet', 'haiku', 'fable'],
	},
	{
		id: 'optimize-context',
		title: 'Optimize context',
		line: 'Malini picks when Claude Code compacts a chat and puts every message back after it.',
		place: 'agents',
		terms: ['compact', 'compaction', 'context', 'memory', 'auto compact', 'history'],
		key: OPTIMIZE_CONTEXT_SETTING,
		default: 'on',
	},
	{
		id: 'context-window',
		title: 'Context window',
		line: "When a chat's context fills to this size, Claude Code compacts it.",
		place: 'agents',
		terms: ['tokens', 'size', 'compact', 'limit', 'ctx', '280k', '1m', 'million'],
		key: CONTEXT_WINDOW_SETTING,
		default: String(DEFAULT_CONTEXT_WINDOW),
	},
	{
		id: 'ste-replies',
		title: 'Plain English',
		line: 'Agents talk like a flight manual. Same facts, less to parse.',
		place: 'agents',
		terms: [
			'ste',
			'simplified technical english',
			'reply style',
			'terse',
			'short replies',
			'language',
			'writing',
			'tone',
			'verbose',
		],
		key: STE_REPLIES_SETTING,
		default: 'on',
	},
	{
		id: 'compact-output',
		title: 'Trim command output',
		line: 'Malini cuts the noise from git, grep, ls and gh output. Fewer tokens.',
		place: 'agents',
		terms: ['rtk', 'compact output', 'tokens', 'shorten', 'logs', 'terminal', 'noise', 'truncate'],
		key: COMPACT_OUTPUT_SETTING,
		default: 'on',
	},
	{
		id: 'variant-count',
		title: 'Variants',
		line: 'How many takes you get on one question.',
		place: 'agents',
		terms: [
			'options',
			'takes',
			'prototypes',
			'mockups',
			'how many',
			'number of variants',
			'variant count',
			'alternatives',
			'picker',
		],
		key: VARIANT_COUNT_SETTING,
		default: String(DEFAULT_VARIANT_COUNT),
	},
	{
		id: 'browser-autopilot',
		title: 'Browser autopilot',
		line: 'Sign-ups, API keys, orders. Agents do the clicking, you do the pasting.',
		place: 'agents',
		terms: [
			'web errands',
			'errands',
			'chores',
			'browser',
			'sign up',
			'api key',
			'order',
			'always',
			'ask',
			'never',
			'autopilot',
			'automatic browsing',
		],
		key: BROWSER_AUTOPILOT_SETTING,
		default: DEFAULT_BROWSER_AUTOPILOT,
	},
	{
		id: 'default-access',
		title: 'Default access',
		line: 'What new chats may do without asking: sandboxed, auto or full access.',
		place: 'agents',
		terms: [
			'sandbox',
			'permissions',
			'access level',
			'yolo',
			'full access',
			'auto mode',
			'dangerous',
			'skip permissions',
		],
	},
	{
		id: 'always-allowed',
		title: 'Always allowed',
		line: 'Every action you let agents take without asking, and Revoke.',
		place: 'agents',
		terms: ['permissions', 'allow', 'revoke', 'grants', 'approvals', 'always allow', 'trust'],
	},
	{
		id: 'theme',
		title: 'Theme',
		line: 'System, light or dark.',
		place: 'look',
		terms: ['dark mode', 'light mode', 'appearance', 'color scheme', 'night', 'system'],
		key: 'app.theme-mode',
		default: 'system',
	},
	{
		id: 'sidebar-density',
		title: 'Sidebar density',
		line: 'Comfortable or compact rows in the sidebar.',
		place: 'look',
		terms: ['compact', 'comfortable', 'spacing', 'rows', 'row height', 'size', 'layout'],
	},
	{
		id: 'sounds',
		title: 'Sounds',
		line: 'What Malini plays when a run finishes, needs you or merges.',
		place: 'look',
		terms: [
			'chime',
			'notification',
			'audio',
			'mute',
			'volume',
			'alert',
			'ding',
			'silence',
			'quiet',
			'noise',
		],
	},
	{
		id: 'gauges',
		title: 'Gauges',
		line: "Tint, contrast and depth of Malini's greys. Each moves the rest.",
		place: 'look',
		terms: ['colors', 'tint', 'hue', 'contrast', 'grey', 'gray', 'accent', 'customize', 'palette'],
	},
	{
		id: 'grey-presets',
		title: 'Presets',
		line: 'Named greys to start from.',
		place: 'look',
		terms: ['palette', 'colors', 'themes', 'grey', 'gray'],
	},
	{
		id: 'look-history',
		title: 'History',
		line: 'Looks you had before, to go back to.',
		place: 'look',
		terms: ['previous look', 'undo appearance', 'saved looks', 'restore'],
	},
	{
		id: 'checkouts-folder',
		title: 'Checkouts folder',
		line: 'Where Malini keeps its clones and worktrees on this disk.',
		place: 'mac',
		terms: [
			'disk',
			'storage',
			'location',
			'path',
			'folder',
			'worktrees',
			'clones',
			'move',
			'space',
		],
	},
	{
		id: 'lid-hold',
		title: 'Keep working with the lid closed',
		line: 'Your Mac stays awake with the lid closed while an agent works.',
		place: 'mac',
		terms: ['sleep', 'lid', 'awake', 'battery', 'caffeinate', 'power', 'laptop', 'close the lid'],
		key: 'app.lid-hold',
		default: 'off',
	},
	{
		id: 'usage-data',
		title: 'Share usage stats',
		line: 'Once a day, a few counts go to Bestboy. Never your code or chats.',
		place: 'mac',
		terms: ['telemetry', 'analytics', 'privacy', 'tracking', 'do not track', 'stats', 'counts'],
		key: 'usage-data',
		default: 'on',
	},
	{
		id: 'streamer-mode',
		title: 'Streamer mode',
		line: 'Masks email addresses and your user name in paths while you stream or record.',
		place: 'mac',
		terms: ['privacy', 'mask', 'hide email', 'obs', 'recording', 'screen share', 'blur', 'twitch'],
	},
	{
		id: 'skills',
		title: 'Skills',
		line: 'Ranked by how often your agents use them. Turn one off and it leaves every chat.',
		place: 'skills',
		terms: ['skill', 'plugin', 'turn off', 'disable', 'slash command'],
	},
	{
		id: 'mcp-servers',
		title: 'MCP servers',
		line: 'What a chat connects. Turn one off and it leaves every chat.',
		place: 'mcp-servers',
		terms: [
			'mcp',
			'server',
			'tools',
			'integrations',
			'connect',
			'add server',
			'model context protocol',
		],
	},
	{
		id: 'marketplace',
		title: 'Marketplace',
		line: 'MCP servers and skills for every chat in Malini.',
		place: 'marketplace',
		terms: ['extensions', 'install', 'browse', 'store', 'packages', 'publish'],
	},
	{
		id: 'secrets',
		title: 'Secrets',
		line: 'What agents asked you for, set in every command they run. Sealed in your keychain.',
		place: 'secrets',
		terms: [
			'api key',
			'token',
			'password',
			'env',
			'environment variable',
			'keychain',
			'delete secret',
			'credentials',
		],
	},
	{
		id: 'autofill',
		title: 'Autofill',
		line: "What Malini's browser fills into forms when you ask.",
		place: 'autofill',
		terms: ['form', 'address', 'name', 'email', 'phone', 'details', 'personal data', 'fill forms'],
	},
	{
		id: 'automation-defaults',
		title: 'Defaults',
		line: 'Resolve merge conflicts, fix failing checks, address review comments, update from main.',
		place: 'automations',
		terms: [
			'merge conflicts',
			'fix checks',
			'review comments',
			'update from main',
			'ship',
			'auto merge',
			'recommended',
			'rebase',
		],
	},
	{
		id: 'max-concurrent',
		title: 'Automations running at once',
		line: 'Background automations Malini runs at the same time, across every workstream.',
		place: 'automations',
		terms: ['parallel', 'concurrency', 'limit', 'at once', 'how many automations', 'background'],
		key: AUTOMATIONS_MAX_CONCURRENT_SETTING,
		default: String(DEFAULT_AUTOMATIONS_MAX_CONCURRENT),
	},
	{
		id: 'fix-attempts',
		title: 'Fix attempts before asking you',
		line: 'How often Malini retries the same failure while it ships before it waits for you.',
		place: 'automations',
		terms: ['retries', 'retry', 'merge queue', 'failing checks', 'attempts', 'give up'],
		key: MERGE_QUEUE_FIX_ATTEMPTS_SETTING,
		default: String(DEFAULT_MERGE_QUEUE_FIX_ATTEMPTS),
	},
	{
		id: 'sign-contributions',
		title: 'Sign contributions',
		line: 'Malini adds itself as co-author and folds Cooked with Malini under each pull request.',
		place: 'automations',
		terms: [
			'co-author',
			'coauthor',
			'trailer',
			'signature',
			'cooked with malini',
			'attribution',
			'badge',
			'commit message',
		],
		key: SIGN_CONTRIBUTIONS_SETTING,
		default: 'on',
	},
	{
		id: 'second-brain',
		title: 'Second brain',
		line: 'A private repository Malini writes and you read. Obsidian opens it as a vault.',
		place: 'brain',
		terms: ['notes', 'obsidian', 'memory', 'journal', 'knowledge', 'log', 'vault'],
	},
	{
		id: 'brain-sync',
		title: 'Sync with GitHub',
		line: 'Pushes the brain to main in your private repository, no pull request.',
		place: 'brain',
		terms: ['push', 'github', 'private repository', 'sync', 'backup'],
	},
	{
		id: 'publish-stats',
		title: 'Publish my stats',
		line: 'A public profile at bestboy.dev shows how you work with agents.',
		place: 'profile',
		terms: ['public profile', 'share stats', 'bestboy', 'handle', 'leaderboard', 'runs'],
	},
	{
		id: 'milestone-cards',
		title: 'Milestone cards',
		line: 'Show your card in the sidebar when you reach a streak, a best day, or another thousand runs.',
		place: 'profile',
		terms: ['share card', 'milestones', 'moments', 'streak', 'celebrate', 'achievements'],
	},
	{
		id: 'bestboy-projects',
		title: 'Projects on Bestboy',
		line: 'Each project you turn on gets a preview page on bestboy.dev with its runs and changelog.',
		place: 'profile',
		terms: ['public projects', 'showcase', 'changelog', 'board'],
	},
	{
		id: 'publish-extensions',
		title: 'Extensions you publish',
		line: 'A repository with a malini.json at its root shows here, ready to publish.',
		place: 'profile',
		terms: ['marketplace', 'publish', 'package', 'malini.json', 'extension'],
	},
];

export function settingById(id: string): SettingEntry | undefined {
	return SETTINGS_CATALOG.find((entry) => entry.id === id);
}

export function settingPath(entry: SettingEntry): string {
	return [...SETTING_PLACES[entry.place].path, entry.title].join(' → ');
}

export function settingLink(entry: SettingEntry): string {
	return `#/settings?setting=${entry.id}`;
}
