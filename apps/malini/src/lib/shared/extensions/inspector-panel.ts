export type InspectorPanel = Readonly<{
	id: string;
	label: string;
	icon: string;
	order?: number | undefined;
	defaultVisible?: boolean | undefined;
	minWidth?: number | undefined;
	after?: string | undefined;
	count?: number | undefined;
}>;

export const INSPECTOR_PANEL_DRAG_TYPE = 'application/x-malini-inspector-panel';
