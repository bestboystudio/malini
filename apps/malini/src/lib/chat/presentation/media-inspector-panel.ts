import type { ExtensionPanelRegistration } from '@malini/extension-api';
import { mount, unmount } from 'svelte';
import type { InspectorPanel } from '$shared/extensions/inspector-panel';
import { REPOSITORY_FILES_PANEL_ID } from '$shared/extensions/inspector-panel-preferences';

import { contextMediaCountQuery } from '../application/queries/context-media-count.query.svelte';
import MediaPanel from './MediaPanel.svelte';

const MEDIA_PANEL_ID = 'malini.workstream.media-panel';
const MEDIA_PANEL_ORDER = 25;

type MediaPanelRegistration = ExtensionPanelRegistration & Pick<InspectorPanel, 'after' | 'count'>;
type OpenWorktreeFile = (workstreamId: string, path: string) => void;

const registrations = new Map<string, MediaPanelRegistration>();

export function mediaInspectorPanel(
	workstreamId: string,
	onopenfile: OpenWorktreeFile,
): MediaPanelRegistration {
	const existing = registrations.get(workstreamId);
	if (existing) return existing;
	const registration: MediaPanelRegistration = {
		id: MEDIA_PANEL_ID,
		label: 'Media',
		icon: 'media',
		order: MEDIA_PANEL_ORDER,
		after: REPOSITORY_FILES_PANEL_ID,
		defaultVisible: false,
		get count() {
			return contextMediaCountQuery.data(workstreamId);
		},
		component: {
			workstreamScope: 'context',
			mount: (target) => {
				const panel = mount(MediaPanel, {
					target,
					props: { workstreamId, onopenfile: (path) => onopenfile(workstreamId, path) },
				});
				return { dispose: () => unmount(panel) };
			},
		},
	};
	registrations.set(workstreamId, registration);
	return registration;
}
