<script lang="ts">
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { TextInput } from '$hyper-ui/components/text-input';
	import { MAX_WORKSTREAM_NAME_CHARS } from '$shared/repositories/repositories.api';

	interface Props {
		name: string;
		ondone: (typed: string | null, fromKeyboard: boolean) => void;
	}

	let { name, ondone }: Props = $props();
	const shown = untrack(() => name);
	let typed = $state(shown);
	let finished = false;

	const selectName: Attachment<HTMLInputElement> = (input) => {
		input.focus({ preventScroll: true });
		input.select();
	};

	function finish(save: boolean, fromKeyboard: boolean): void {
		if (finished) return;
		finished = true;
		ondone(save && typed !== shown ? typed : null, fromKeyboard);
	}

	function onkeydown(event: KeyboardEvent): void {
		event.stopPropagation();
		if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
		event.preventDefault();
		finish(event.key === 'Enter', true);
	}

	function onblur(event: FocusEvent): void {
		if (document.activeElement === event.currentTarget) return;
		finish(true, false);
	}
</script>

<TextInput
	bare
	size="auto"
	bind:value={typed}
	ariaLabel="Workstream name"
	maxlength={MAX_WORKSTREAM_NAME_CHARS}
	autocomplete="off"
	class="bg-surface-input ring-border-default -ml-1 min-w-0 flex-1 rounded-sm px-1 ring-1"
	{onkeydown}
	{onblur}
	{@attach selectName}
/>
