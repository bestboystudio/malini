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
		--check-motion: 380ms cubic-bezier(0.32, 0.72, 0, 1);
		display: grid;
		place-items: center;
		width: var(--box);
		height: var(--box);
		border-radius: var(--radius);
		border: 1.5px solid var(--color-button-secondary-border);
		color: transparent;
		transition:
			border-color var(--check-motion),
			color var(--check-motion),
			transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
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
		transform: scale(0.92);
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

	.box[data-done] {
		border-color: var(--color-fg-quaternary);
		background: var(--color-fg-quaternary);
		color: var(--color-surface-root);
	}

	.box[data-fresh] {
		border-color: var(--color-brand);
		background: linear-gradient(
			180deg,
			color-mix(in oklab, var(--color-brand), var(--color-grey-50) 18%),
			var(--color-brand)
		);
		box-shadow:
			inset 0 1px 0 color-mix(in oklab, var(--color-grey-50) 18%, transparent),
			0 0 0 0.5px color-mix(in oklab, var(--color-brand) 60%, transparent);
		color: var(--color-grey-50);
		animation: pop 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	@keyframes pop {
		0% {
			transform: scale(0.8);
		}
		60% {
			transform: scale(1.12);
		}
		100% {
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.box {
			transition: none;
			animation: none;
		}
	}
</style>
