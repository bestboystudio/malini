import { toast } from '$hyper-ui/components/toast';
import { widgetsService } from '$lib/widgets/infrastructure/services/widgets.service';
import { failureLine } from '$shared/errors/failure-copy';

export { cancelWidgetConnectCommand, connectWidgetCommand };

async function connectWidgetCommand(workstreamId: string, widgetId: string): Promise<void> {
	try {
		await widgetsService.connect({ workstreamId, widgetId });
	} catch (error) {
		toast.error(failureLine(`Not connected`, error));
	}
}

function cancelWidgetConnectCommand(): void {
	void widgetsService.cancelConnect().catch(() => undefined);
}
