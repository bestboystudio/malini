import type { IconName } from '$hyper-ui/icons';
import {
	AUTOFILL_HREF,
	MARKETPLACE_HREF,
	MCP_SERVERS_HREF,
	SECRETS_HREF,
	TOOLS_HREF,
} from '$shared/router/routes-hrefs';

export type ToolsView = Readonly<{ href: string; label: string; icon: IconName }>;

const SKILLS: ToolsView = { href: TOOLS_HREF, label: 'Skills', icon: 'puzzle' };

export const TOOLS_VIEWS: readonly ToolsView[] = [
	SKILLS,
	{ href: MCP_SERVERS_HREF, label: 'MCP servers', icon: 'plug' },
	{ href: MARKETPLACE_HREF, label: 'Marketplace', icon: 'grid-plus' },
	{ href: SECRETS_HREF, label: 'Secrets', icon: 'key' },
	{ href: AUTOFILL_HREF, label: 'Autofill', icon: 'user' },
];

export function toolsView(routeId: string | null): ToolsView {
	return TOOLS_VIEWS.find((view) => view.href === routeId) ?? SKILLS;
}
