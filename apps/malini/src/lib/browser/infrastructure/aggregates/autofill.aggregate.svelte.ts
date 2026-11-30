import type { AutofillOffer, AutofillSettings } from '$contract/autofill';

class AutofillAggregate {
	settings = $state.raw<AutofillSettings | null>(null);
	saving = $state(false);
	failure = $state.raw<string | null>(null);
	offers: Readonly<Record<string, AutofillOffer>> = $state.raw({});

	accept(settings: AutofillSettings): void {
		this.settings = settings;
		this.failure = null;
	}

	fail(failure: string): void {
		this.failure = failure;
	}

	offer(tabKey: string, offer: AutofillOffer): void {
		this.offers = { ...this.offers, [tabKey]: offer };
	}

	drop(tabKey: string, offerId: string): void {
		if (this.offers[tabKey]?.offerId !== offerId) return;
		const { [tabKey]: _dropped, ...rest } = this.offers;
		this.offers = rest;
	}
}

export const autofillAggregate = new AutofillAggregate();
