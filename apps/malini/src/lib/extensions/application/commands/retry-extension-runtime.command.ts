import { extensionRuntimeStore } from '../../infrastructure/stores/extension-runtime.store.svelte';
import { dismissExtensionRuntimeToastCommand } from './dismiss-extension-runtime-toast.command';

export function retryExtensionRuntimeCommand(workstreamId: string): void {
	if (!workstreamId) return;
	extensionRuntimeStore.error = null;
	dismissExtensionRuntimeToastCommand(workstreamId);
	extensionRuntimeStore.ready = extensionRuntimeStore.service?.workstream?.id === workstreamId;
	extensionRuntimeStore.requestedWorkstreamFingerprint = null;
	extensionRuntimeStore.requestedInBackground = false;
	extensionRuntimeStore.readinessDeadline?.defer(workstreamId);
	extensionRuntimeStore.activationRetryRevision += 1;
}
