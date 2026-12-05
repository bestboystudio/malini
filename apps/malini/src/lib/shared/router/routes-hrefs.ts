import { SETTING_PLACES, type SettingEntry, type SettingPlace } from '$contract/settings-catalog';

export type WorkstreamHrefOptions = Readonly<{
	agentSessionId?: string | null;
}>;

export const REPOSITORIES_HREF = '/';

export const AUTOMATIONS_HREF = '/automations';

export const AUTOMATIONS_ACTIVITY_HREF = '/automations/activity';

export const AUTOMATIONS_RECIPES_HREF = '/automations/recipes';

export const AUTOMATIONS_EXPLORER_HREF = '/automations/explorer';

export const BRAIN_HREF = '/brain';

export const BRAIN_SETTINGS_HREF = '/brain/settings';

export const AUTOMATION_SETTINGS_HREF = '/automations/settings';

export const TOOLS_HREF = '/tools';

export const MCP_SERVERS_HREF = '/tools/mcp-servers';

export const MARKETPLACE_HREF = '/tools/marketplace';

export const SECRETS_HREF = '/tools/secrets';

export const AUTOFILL_HREF = '/tools/autofill';

export const PROFILE_HREF = '/profile';

export const SETTINGS_HREF = '/settings';

export const ACCOUNT_SETTINGS_HREF = '/settings/accounts';

export const AGENT_SETTINGS_HREF = '/settings/agents';

export const LOOK_SETTINGS_HREF = '/settings/look-and-sound';

export const MAC_SETTINGS_HREF = '/settings/this-mac';

export function mcpServersHref(workstreamId: string | null): string {
	return workstreamId
		? `${MCP_SERVERS_HREF}?workstream=${encodeURIComponent(workstreamId)}`
		: MCP_SERVERS_HREF;
}

export function brainHref(path: string): string {
	return `${BRAIN_HREF}/${encodeURIComponent(path)}`;
}

export function automationHref(definitionId: string): string {
	return `/automations/${encodeURIComponent(definitionId)}`;
}

export function automationImproveHref(definitionId: string): string {
	return `${automationHref(definitionId)}/improve`;
}

export function repositoryHref(repositoryId: string): string {
	return `/repositories/${encodeURIComponent(repositoryId)}`;
}

export function workstreamHref(workstreamId: string, options: WorkstreamHrefOptions = {}): string {
	const path = `/workstreams/${encodeURIComponent(workstreamId)}`;
	const search = new URLSearchParams();
	if (options.agentSessionId) search.set('agent', options.agentSessionId);
	const query = search.toString();
	return query ? `${path}?${query}` : path;
}

export function workstreamIdFromPathname(pathname: string): string | null {
	const [, section, workstreamId] = pathname.split('/');
	if (section !== 'workstreams' || !workstreamId) return null;
	return workstreamId;
}

const SETTING_PLACE_HREFS: Readonly<Record<SettingPlace, string>> = {
	accounts: ACCOUNT_SETTINGS_HREF,
	agents: AGENT_SETTINGS_HREF,
	look: LOOK_SETTINGS_HREF,
	mac: MAC_SETTINGS_HREF,
	skills: TOOLS_HREF,
	'mcp-servers': MCP_SERVERS_HREF,
	marketplace: MARKETPLACE_HREF,
	secrets: SECRETS_HREF,
	autofill: AUTOFILL_HREF,
	automations: AUTOMATION_SETTINGS_HREF,
	brain: BRAIN_SETTINGS_HREF,
	profile: PROFILE_HREF,
};

export function settingPlaceHref(place: SettingPlace): string {
	return SETTING_PLACE_HREFS[place];
}

export function settingHref(entry: SettingEntry): string {
	const href = settingPlaceHref(entry.place);
	return SETTING_PLACES[entry.place].inSettings ? `${href}?setting=${entry.id}` : href;
}
