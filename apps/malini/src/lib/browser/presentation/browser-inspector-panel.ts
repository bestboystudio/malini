import type { ExtensionPanelRegistration } from '@malini/extension-api';
import { mount, unmount } from 'svelte';
import type { InspectorPanel } from '$shared/extensions/inspector-panel';

import { closeBrowserTabsCommand } from '../application/commands/close-browser-tabs.command';
import type { AddPagePick } from '../application/hooks/pick-element.hook';
import { splitBrowserPanelCommand } from '../application/commands/split-browser-panel.command';
import { browserStateQuery } from '../application/queries/browser-state.query.svelte';
import { browserTabsQuery } from '../application/queries/browser-tabs.query.svelte';
import { browserColumns, browserPanels, splitBrowserTabs } from '../domain/browser-split';
import {
	browserPanelOf,
	browserTabKey,
	browserTabLabel,
	browserTabPanelId,
	type BrowserTab,
} from '../domain/browser-tab';
import type { OfferedVariants } from '../domain/variant-pages';
import BrowserSplit from './BrowserSplit.svelte';

const BROWSER_TAB_ORDER = 30;
type BrowserPanelRegistration = ExtensionPanelRegistration & Pick<InspectorPanel, 'after'>;

const registrations = new Map<string, BrowserPanelRegistration>();

export function browserTabPanels(
	workstreamId: string,
	tabs: readonly BrowserTab[],
	offered: OfferedVariants,
	onpick: AddPagePick,
): readonly ExtensionPanelRegistration[] {
	const panels = browserPanels(tabs).map((panel) =>
		browserPanel(workstreamId, panel, offered, onpick, browserColumns(tabs, panel)[0]?.opener),
	);
	const open = new Set(panels.map((panel) => registrationKey(workstreamId, panel.id)));
	for (const key of registrations.keys()) {
		if (key.startsWith(`${workstreamId}/`) && !open.has(key)) registrations.delete(key);
	}
	return panels;
}

export function browserTabActions(
	workstreamId: string,
	panelId: string,
	shownPanelId: string | null,
): readonly Readonly<{ id: string; label: string; icon: string; run: () => void }>[] {
	const moving = browserPanelOf(panelId);
	const into = shownPanelId === null ? null : browserPanelOf(shownPanelId);
	const shown =
		shownPanelId === null ? null : registrations.get(registrationKey(workstreamId, shownPanelId));
	const tabs = browserTabsQuery.data(workstreamId);
	if (moving === null || into === null || !shown || splitBrowserTabs(tabs, moving, into) === tabs)
		return [];
	return [
		{
			id: 'browser.move-beside',
			label: `Move beside ${shown.label}`,
			icon: 'columns',
			run: () => splitBrowserPanelCommand(workstreamId, moving, into),
		},
	];
}

function registrationKey(workstreamId: string, panelId: string): string {
	return `${workstreamId}/${panelId}`;
}

function browserPanel(
	workstreamId: string,
	panel: string,
	offered: OfferedVariants,
	onpick: AddPagePick,
	opener: string | undefined,
): BrowserPanelRegistration {
	const id = browserTabPanelId(panel);
	const key = registrationKey(workstreamId, id);
	const existing = registrations.get(key);
	if (existing) return existing;
	const states = () =>
		browserColumns(browserTabsQuery.data(workstreamId), panel).map(({ tabId }) =>
			browserStateQuery.data(browserTabKey({ workstreamId, tabId })),
		);
	const registration: BrowserPanelRegistration = {
		id,
		after: opener === undefined ? undefined : browserTabPanelId(opener),
		get label() {
			const shown = states();
			return shown.length === 0 ? browserTabLabel(null) : shown.map(browserTabLabel).join(' | ');
		},
		get icon() {
			const shown = states();
			if (shown.length > 1) return 'columns';
			const favicon = shown[0]?.favicon;
			return favicon ? `image:${favicon}` : 'browser';
		},
		order: BROWSER_TAB_ORDER,
		component: {
			workstreamScope: 'context',
			mount: (target) => {
				const split = mount(BrowserSplit, {
					target,
					props: { workstreamId, panel, offered, onpick },
				});
				return { dispose: () => unmount(split) };
			},
		},
		onDidClose: () => closeBrowserTabsCommand(workstreamId, panel),
	};
	registrations.set(key, registration);
	return registration;
}
