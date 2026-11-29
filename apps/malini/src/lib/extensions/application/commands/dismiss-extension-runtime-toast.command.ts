import { toast } from '$hyper-ui/components/toast';

import { extensionRuntimeStore } from '../../infrastructure/stores/extension-runtime.store.svelte';

export function dismissExtensionRuntimeToastCommand(workstreamId?: string): void {
	const current = extensionRuntimeStore.runtimeToast;
	if (!current || (workstreamId && current.workstreamId !== workstreamId)) return;
	toast.dismiss(current.id);
	extensionRuntimeStore.runtimeToast = null;
}
