import type {
	AutofillAnswer,
	AutofillDetails,
	AutofillOffer,
	AutofillOffered,
	AutofillSettings,
} from '$contract/autofill';
import { BROWSER_AUTOFILL_OFFERED_CHANNEL } from '$contract/events';
import { onPlatformEvent } from '$shared/port/events';
import { invoke } from '$shared/port/invoke';

class AutofillService {
	settings(): Promise<AutofillSettings> {
		return invoke('browser.autofill-settings', undefined);
	}

	save(details: AutofillDetails): Promise<void> {
		return invoke('browser.save-autofill-details', { details });
	}

	allowOffers(site: string): Promise<void> {
		return invoke('browser.allow-autofill-offers', { site });
	}

	offer(offerId: string): Promise<AutofillOffer | null> {
		return invoke('browser.autofill-offer', { offerId });
	}

	answer(offerId: string, answer: AutofillAnswer): Promise<void> {
		return invoke('browser.answer-autofill-offer', { offerId, answer });
	}

	onOffered(listener: (offered: AutofillOffered) => void): () => void {
		return onPlatformEvent(BROWSER_AUTOFILL_OFFERED_CHANNEL, listener);
	}
}

export const autofillService = new AutofillService();
