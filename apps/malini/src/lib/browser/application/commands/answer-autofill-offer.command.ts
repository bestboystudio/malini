import type { AutofillAnswer } from '$contract/autofill';
import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';
import { autofillService } from '../../infrastructure/services/autofill.service';

export { answerAutofillOfferCommand };

function answerAutofillOfferCommand(tabKey: string, offerId: string, answer: AutofillAnswer): void {
	autofillAggregate.drop(tabKey, offerId);
	void (async () => {
		try {
			await autofillService.answer(offerId, answer);
			if (autofillAggregate.settings) autofillAggregate.accept(await autofillService.settings());
		} catch (error) {
			autofillAggregate.fail(error instanceof Error ? error.message : String(error));
		}
	})();
}
