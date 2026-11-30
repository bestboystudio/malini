import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';
import { autofillService } from '../../infrastructure/services/autofill.service';

export { loadAutofillSettingsHook };

function loadAutofillSettingsHook(): () => void {
	let live = true;
	void (async () => {
		try {
			const settings = await autofillService.settings();
			if (live) autofillAggregate.accept(settings);
		} catch (error) {
			if (live) autofillAggregate.fail(error instanceof Error ? error.message : String(error));
		}
	})();
	return () => {
		live = false;
	};
}
