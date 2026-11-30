<script lang="ts">
	import { Button } from '$hyper-ui/components/button';
	import { Icon } from '$hyper-ui/icons';
	import { AUTOFILL_FIELD_LABELS, type AutofillAnswer } from '$contract/autofill';

	import { answerAutofillOfferCommand } from '../application/commands/answer-autofill-offer.command';
	import { autofillOfferQuery } from '../application/queries/autofill-offer.query.svelte';

	interface Props {
		tabKey: string;
		column: boolean;
	}

	let { tabKey, column }: Props = $props();

	const offer = $derived(autofillOfferQuery.data(tabKey));
	const headingId = $props.id();

	function answer(reply: AutofillAnswer): void {
		if (offer) answerAutofillOfferCommand(tabKey, offer.offerId, reply);
	}
</script>

{#if offer}
	<section
		aria-labelledby={headingId}
		class={[
			'border-surface-100-border bg-surface-100 mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-[0.5px] py-2 pr-2 pl-3',
			!column && 'mx-2',
		]}
	>
		<Icon name="user" size={14} class="text-fg-tertiary shrink-0" />
		<div class="flex min-w-0 flex-1 flex-col gap-0.5">
			<h2 id={headingId} class="text-fg-default text-xs font-medium">Save these details?</h2>
			<ul aria-label="Details to save" class="text-2xs flex min-w-0 flex-wrap gap-x-3">
				{#each offer.fields as { field, masked } (field)}
					<li class="min-w-0 truncate">
						<span class="text-fg-secondary">{AUTOFILL_FIELD_LABELS[field]}</span>
						<span class="text-fg-tertiary">{masked}</span>
					</li>
				{/each}
			</ul>
		</div>
		<div class="flex shrink-0 items-center gap-1">
			<Button variant="ghost" size="xs" onclick={() => answer('never')}>Never on this site</Button>
			<Button variant="ghost" size="xs" onclick={() => answer('not-now')}>Not now</Button>
			<Button variant="primary" size="xs" onclick={() => answer('save')}>Save</Button>
		</div>
	</section>
{/if}
