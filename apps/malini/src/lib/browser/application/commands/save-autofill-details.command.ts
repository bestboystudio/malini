import type { AutofillDetails } from '$contract/autofill';
import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';
import { autofillService } from '../../infrastructure/services/autofill.service';

export { saveAutofillDetailsCommand };

function saveAutofillDetailsCommand(details: AutofillDetails): void {
	autofillAggregate.saving = true;
	void (async () => {
		try {
			await autofillService.save(details);
			autofillAggregate.accept(await autofillService.settings());
		} catch (error) {
			autofillAggregate.fail(error instanceof Error ? error.message : String(error));
		} finally {
			autofillAggregate.saving = false;
		}
	})();
}
