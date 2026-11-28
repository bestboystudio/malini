import type { FocusLeftWindow, FocusLossArgs, UsageStep } from '$contract/system';
import { invoke } from '$shared/port/invoke';

class UsageStepsService {
	count(step: UsageStep): void {
		invoke('app.count-usage-step', step).catch(() => undefined);
	}

	reportFocusLoss(args: FocusLossArgs): Promise<FocusLeftWindow | null> {
		return invoke('app.report-focus-loss', args).catch(() => null);
	}
}

export const usageStepsService = new UsageStepsService();
