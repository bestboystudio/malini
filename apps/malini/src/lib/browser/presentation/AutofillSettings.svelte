<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Button } from '$hyper-ui/components/button';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { Well } from '$hyper-ui/components/well';
	import {
		AUTOFILL_FIELD_LABELS,
		AUTOFILL_FIELDS,
		AUTOFILL_VALUE_MAX_LENGTH,
		type AutofillField,
	} from '$contract/autofill';

	import { allowAutofillOffersCommand } from '../application/commands/allow-autofill-offers.command';
	import { saveAutofillDetailsCommand } from '../application/commands/save-autofill-details.command';
	import { loadAutofillSettingsHook } from '../application/hooks/load-autofill-settings.hook';
	import { autofillSettingsQuery } from '../application/queries/autofill-settings.query.svelte';

	type InputType = 'text' | 'email' | 'tel' | 'url';

	const GROUPS: readonly Readonly<{ title: string; fields: readonly AutofillField[] }>[] = [
		{ title: 'You', fields: ['name', 'givenName', 'familyName', 'email', 'phone'] },
		{ title: 'Work', fields: ['organization', 'jobTitle', 'website', 'linkedin', 'github'] },
		{
			title: 'Address',
			fields: ['addressLine1', 'addressLine2', 'city', 'region', 'postalCode', 'country'],
		},
	];
	const TYPES: Readonly<Partial<Record<AutofillField, InputType>>> = {
		email: 'email',
		phone: 'tel',
		website: 'url',
		linkedin: 'url',
		github: 'url',
	};

	const release = loadAutofillSettingsHook();
	onDestroy(release);

	const autofill = $derived(autofillSettingsQuery.data);
	const saved = $derived(autofill.settings?.details ?? {});
	let edits: Readonly<Partial<Record<AutofillField, string>>> = $state.raw({});
	const changed = $derived(
		AUTOFILL_FIELDS.some(
			(field) => edits[field] !== undefined && edits[field] !== (saved[field] ?? ''),
		),
	);

	function valueOf(field: AutofillField): string {
		return edits[field] ?? saved[field] ?? '';
	}

	function save(): void {
		saveAutofillDetailsCommand(
			Object.fromEntries(AUTOFILL_FIELDS.map((field) => [field, valueOf(field)])),
		);
	}
</script>

<div class="flex flex-col gap-1.5">
	{#if autofill.failure}
		<p class="text-error-content px-4 py-3 text-xs" role="alert">{autofill.failure}</p>
	{/if}
	{#if autofill.settings}
		{#each GROUPS as group (group.title)}
			<Well title={group.title}>
				<div
					class="border-surface-50-border bg-surface-50 grid grid-cols-1 gap-3 rounded-xl border-[0.5px] p-3 @lg:grid-cols-2"
				>
					{#each group.fields as field (field)}
						<TextInput
							type={TYPES[field] ?? 'text'}
							size="sm"
							label={AUTOFILL_FIELD_LABELS[field]}
							autocomplete="off"
							maxlength={AUTOFILL_VALUE_MAX_LENGTH}
							bind:value={
								() => valueOf(field), (next) => (edits = { ...edits, [field]: String(next) })
							}
						/>
					{/each}
				</div>
			</Well>
		{/each}
		<div class="flex justify-end px-1.5 py-1">
			<Button
				variant="primary"
				size="sm"
				disabled={!changed}
				loading={autofill.saving}
				onclick={save}
			>
				Save details
			</Button>
		</div>
		{#if autofill.settings.neverSites.length > 0}
			<Well title="Sites that never ask">
				<ul
					aria-label="Sites that never ask"
					class="border-surface-50-border bg-surface-50 divide-surface-50-border divide-y-[0.5px] rounded-xl border-[0.5px]"
				>
					{#each autofill.settings.neverSites as site (site)}
						<li class="flex h-11 items-center gap-3 pr-2 pl-4">
							<span class="text-fg-default min-w-0 flex-1 truncate text-sm">
								{new URL(site).host}
							</span>
							<Button variant="ghost" size="xs" onclick={() => allowAutofillOffersCommand(site)}>
								Ask again
							</Button>
						</li>
					{/each}
				</ul>
			</Well>
		{/if}
	{/if}
</div>
