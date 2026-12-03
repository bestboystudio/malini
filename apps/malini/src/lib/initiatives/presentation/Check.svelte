<script lang="ts">
	import { Button } from '$hyper-ui/components/button';
	import { Icon } from '$hyper-ui/icons';

	interface Props {
		label: string;
		done: boolean;
		mixed: boolean;
		fresh: boolean;
		locked: boolean;
		small: boolean;
		onchange: () => void;
	}

	let { label, done, mixed, fresh, locked, small, onchange }: Props = $props();

	const checked = $derived(mixed ? 'mixed' : done || fresh);
</script>

<Button
	bare
	iconOnly
	pressable={false}
	role="checkbox"
	ariaChecked={checked}
	ariaLabel={label}
	disabled={locked}
	class="focus-visible:ring-border-default/50 grid size-5 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2"
	onclick={onchange}
>
	<span
		class="box"
		data-small={small ? 'true' : undefined}
		data-done={done && !fresh ? 'true' : undefined}
		data-mixed={mixed && !fresh ? 'true' : undefined}
		data-fresh={fresh ? 'true' : undefined}
	>
		<Icon name="check" size={small ? 10 : 12} />
	</span>
</Button>

<style>
	.box {
		--box: 16px;
		--radius: 5px;
		--hover: 120ms ease;
		--settle: 320ms ease;
		position: relative;
		display: grid;
		place-items: center;
		width: var(--box);
		height: var(--box);
		border-radius: var(--radius);
		border: 1.5px solid var(--color-button-secondary-border);
		box-shadow: inset 0 0 0 var(--box) transparent;
		color: transparent;
		transition:
			border-color var(--hover),
			box-shadow var(--hover),
			color var(--hover),
			transform 100ms ease-out;
	}

	.box::before {
		content: '';
		position: absolute;
		inset: -1.5px;
		border-radius: inherit;
		background: linear-gradient(
			180deg,
			color-mix(in oklab, var(--color-brand), var(--color-grey-50) 18%),
			var(--color-brand)
		);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--hover);
	}

	.box > :global(svg) {
		position: relative;
	}

	.box[data-small] {
		--box: 14px;
		--radius: 4px;
	}

	:global([data-hyper-button]:not(:disabled):hover) > .box:not([data-done]):not([data-fresh]) {
		border-color: color-mix(
			in oklab,
			var(--color-button-secondary-border),
			var(--color-fg-default) 30%
		);
		color: var(--color-fg-quaternary);
	}

	:global([data-hyper-button]:not(:disabled):active) > .box {
		transform: scale(0.9);
	}

	.box[data-mixed] {
		border-color: color-mix(
			in oklab,
			var(--color-button-secondary-border),
			var(--color-fg-default) 30%
		);
		color: var(--color-fg-secondary);
	}

	.box[data-mixed] > :global(svg) {
		display: none;
	}

	.box[data-mixed]::after {
		content: '';
		width: 6px;
		height: 1.5px;
		border-radius: 1px;
		background: currentColor;
	}

	.box[data-done],
	.box[data-fresh] {
		box-shadow: inset 0 0 0 var(--box) var(--color-fg-quaternary);
	}

	.box[data-done] {
		border-color: var(--color-fg-quaternary);
		color: var(--color-surface-root);
		transition:
			border-color var(--settle),
			box-shadow var(--settle),
			color var(--settle),
			transform 100ms ease-out;
	}

	.box[data-done]::before {
		transition-duration: 320ms;
	}

	.box[data-fresh] {
		border-color: var(--color-brand);
		color: var(--color-grey-50);
		animation: pop 340ms cubic-bezier(0.2, 0, 0, 1);
	}

	.box[data-fresh]::before {
		opacity: 1;
		transition: none;
	}

	.box[data-fresh]::after {
		content: '';
		position: absolute;
		inset: -1.5px;
		border-radius: inherit;
		pointer-events: none;
		animation: ring 560ms cubic-bezier(0.2, 0, 0, 1) both;
	}

	@keyframes pop {
		0% {
			transform: scale(0.9);
		}
		40% {
			transform: scale(1.14);
		}
		100% {
			transform: scale(1);
		}
	}

	@keyframes ring {
		from {
			box-shadow: 0 0 0 0 color-mix(in oklab, var(--color-brand) 55%, transparent);
		}
		to {
			box-shadow: 0 0 0 7px color-mix(in oklab, var(--color-brand) 0%, transparent);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.box,
		.box::after {
			animation: none;
		}

		:global([data-hyper-button]:not(:disabled):active) > .box {
			transform: none;
		}
	}
</style>
