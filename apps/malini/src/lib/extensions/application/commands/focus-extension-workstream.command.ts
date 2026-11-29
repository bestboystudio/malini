import { extensionRuntimeStore } from '../../infrastructure/stores/extension-runtime.store.svelte';
import { dismissExtensionRuntimeToastCommand } from './dismiss-extension-runtime-toast.command';

export function focusExtensionWorkstreamCommand(workstreamId: string): void {
	dismissExtensionRuntimeToastCommand();
	extensionRuntimeStore.error = null;
	if (!workstreamId) {
		extensionRuntimeStore.readinessDeadline?.cancel();
		return;
	}
	extensionRuntimeStore.ready = extensionRuntimeStore.service?.workstream?.id === workstreamId;
	extensionRuntimeStore.readinessDeadline?.defer(workstreamId);
	if (extensionRuntimeStore.ready) extensionRuntimeStore.readinessDeadline?.settle(workstreamId);
}
