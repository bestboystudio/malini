import type { AutofillSettings } from '$contract/autofill';
import { autofillAggregate } from '../../infrastructure/aggregates/autofill.aggregate.svelte';

export { autofillSettingsQuery };

type AutofillSettingsState = Readonly<{
	settings: AutofillSettings | null;
	saving: boolean;
	failure: string | null;
}>;

class AutofillSettingsQuery {
	public readonly data: AutofillSettingsState = $derived({
		settings: autofillAggregate.settings,
		saving: autofillAggregate.saving,
		failure: autofillAggregate.failure,
	});
}

const autofillSettingsQuery = new AutofillSettingsQuery();
