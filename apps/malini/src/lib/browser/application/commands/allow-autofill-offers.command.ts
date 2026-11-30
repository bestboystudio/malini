import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';
import { autofillService } from '../../infrastructure/services/autofill.service';

export { allowAutofillOffersCommand };

function allowAutofillOffersCommand(site: string): void {
	void (async () => {
		try {
			await autofillService.allowOffers(site);
			autofillAggregate.accept(await autofillService.settings());
		} catch (error) {
			autofillAggregate.fail(error instanceof Error ? error.message : String(error));
		}
	})();
}
