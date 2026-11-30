import { browserTabKey } from '../../domain/browser-tab';
import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';
import { autofillService } from '../../infrastructure/services/autofill.service';

export { followAutofillOffersHook };

function followAutofillOffersHook(): () => void {
	return autofillService.onOffered((offered) => {
		void (async () => {
			const offer = await autofillService.offer(offered.offerId).catch(() => null);
			if (offer) autofillAggregate.offer(browserTabKey(offered), offer);
		})();
	});
}
