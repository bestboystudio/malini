<script lang="ts">
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { Button } from '$hyper-ui/components/button';
	import { Icon } from '$hyper-ui/icons';
	import { motionOff } from '$hyper-ui/motion/motion-off';
	import { page } from '$shared/router/state';
	import SidebarFooter from './SidebarFooter.svelte';
	import SidebarFrame from './SidebarFrame.svelte';
	import { TOOLS_VIEWS, toolsView } from './tools-views';
	import UpdateStatus from './UpdateStatus.svelte';

	interface Props {
		backHref: string;
		backLabel: string;
	}

	let { backHref, backLabel }: Props = $props();

	const current = $derived(toolsView(page.route.id));

	function slideIn(node: HTMLElement): ReturnType<typeof fly> {
		return fly(node, { x: 24, duration: motionOff() ? 0 : 220, easing: cubicOut });
	}
</script>

<SidebarFrame testId="tools-sidebar">
	<div class="flex min-h-0 flex-1 flex-col" in:slideIn>
		<div class="px-2.5 pt-1">
			<Button bare href={backHref} class="sidebar-row text-fg-secondary w-full gap-1.5 px-2">
				<Icon name="chevron-left" size={14} />
				<span class="min-w-0 truncate">{backLabel}</span>
			</Button>
		</div>
		<nav class="flex flex-col gap-px px-2.5 pt-4" aria-label="Tools">
			<h2 class="text-fg-tertiary px-2 pt-1 pb-2.5 text-xs font-medium">Tools</h2>
			{#each TOOLS_VIEWS as view (view.href)}
				{@const selected = view === current}
				<Button
					bare
					href={view.href}
					{...selected ? { ariaCurrent: 'page' as const } : {}}
					class={[
						'sidebar-row w-full gap-2 px-2',
						selected ? 'sidebar-row-active' : 'text-fg-secondary',
					]}
				>
					<Icon name={view.icon} size={16} class="shrink-0" />
					<span class="min-w-0 flex-1 truncate text-left">{view.label}</span>
				</Button>
			{/each}
		</nav>
	</div>
	<UpdateStatus />
	<SidebarFooter />
</SidebarFrame>
