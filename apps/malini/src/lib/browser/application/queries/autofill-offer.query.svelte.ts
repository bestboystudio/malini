import type { AutofillOffer } from '$contract/autofill';
import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';

export { autofillOfferQuery };

class AutofillOfferQuery {
	public readonly data: (tabKey: string) => AutofillOffer | null = $derived(
		(tabKey: string) => autofillAggregate.offers[tabKey] ?? null,
	);
}

const autofillOfferQuery = new AutofillOfferQuery();
