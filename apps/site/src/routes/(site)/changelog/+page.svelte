<script lang="ts">
	import Head from '$lib/Head.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const day = (iso: string): string =>
		new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			timeZone: 'UTC',
		});

	const releases = (count: number): string => `${count} ${count === 1 ? 'release' : 'releases'}`;
</script>

<Head
	title="Malini changelog: every release, newest first"
	description="What changed in each release of Malini, the free, open source layer for building with agents, newest first. Updates download in the background and install when you quit."
	path="/changelog"
/>

<section class="wrap head">
	<p class="kicker">Changelog</p>
	<h1>
		What’s new in Malini <span>Every release, newest first.</span>
	</h1>
</section>

<div class="wrap">
	{#each data.days as { date, releases: shipped } (date)}
		<article class="day" aria-labelledby="d{date}">
			<div class="meta">
				<h2 id="d{date}"><time datetime={date}>{day(date)}</time></h2>
				<p class="count">{releases(shipped.length)}</p>
			</div>
			<ol class="releases">
				{#each shipped as release (release.version)}
					<li class="release" id="v{release.version}">
						<a class="version" href="#v{release.version}">{release.version}</a>
						<ul>
							{#each release.changes as change, index (index)}
								<li>
									{#if change.kind}<span class="kind">{change.kind}</span>{/if}
									<span class="summary">{change.summary}</span>
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ol>
		</article>
	{/each}
</div>

<style>
	.head {
		padding-block: 96px 64px;
	}

	.kicker {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 28px;
		color: var(--fg-secondary);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 16px;
	}

	.kicker::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--border-default);
	}

	h1 {
		font-size: clamp(34px, 4.6vw, 52px);
		font-weight: 550;
		line-height: 1.06;
		letter-spacing: -0.035em;
	}

	h1 span {
		display: block;
		color: var(--fg-faint);
	}

	.day {
		position: relative;
		display: grid;
		grid-template-columns: 200px minmax(0, 1fr);
		gap: 16px 64px;
		padding-block: 48px;
	}

	.day::before {
		content: '';
		position: absolute;
		z-index: 1;
		top: -4px;
		left: 50%;
		width: 100vw;
		height: 9px;
		margin-left: -50vw;
		background: var(--crosses);
		background-repeat: no-repeat;
		pointer-events: none;
	}

	.day:last-child {
		padding-bottom: 96px;
	}

	.meta {
		position: sticky;
		top: calc(var(--bar-h) + 32px);
		align-self: start;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	h2 {
		color: var(--fg-default);
		font-family: var(--mono);
		font-size: 20px;
		font-weight: 500;
		line-height: 28px;
		letter-spacing: -0.02em;
	}

	.count {
		color: var(--fg-faint);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 16px;
	}

	.releases {
		display: flex;
		flex-direction: column;
		gap: 14px;
		max-width: 760px;
		list-style: none;
	}

	.release {
		display: grid;
		grid-template-columns: 72px minmax(0, 1fr);
		gap: 16px;
	}

	.version {
		width: fit-content;
		color: var(--fg-faint);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 24px;
		text-decoration: none;
		font-variant-numeric: tabular-nums;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 6px;
		list-style: none;
	}

	ul li {
		display: grid;
		grid-template-columns: 52px minmax(0, 1fr);
		gap: 12px;
	}

	.kind {
		align-self: start;
		margin-top: 3px;
		border-radius: 5px;
		background: var(--surface-well);
		box-shadow: inset 0 0 0 0.5px var(--border-default);
		color: var(--fg-secondary);
		font-family: var(--mono);
		font-size: 11px;
		line-height: 18px;
		text-align: center;
	}

	.summary {
		grid-column: 2;
		color: var(--fg-prose);
		font-size: 15px;
		line-height: 24px;
		text-wrap: pretty;
	}

	@media (hover: hover) and (pointer: fine) {
		.version:hover {
			color: var(--brand);
		}
	}

	@media (max-width: 859px) {
		.head {
			padding-block: 72px 48px;
		}

		.day {
			grid-template-columns: minmax(0, 1fr);
			padding-block: 40px;
		}

		.day:last-child {
			padding-bottom: 72px;
		}

		.meta {
			position: static;
			flex-direction: row;
			align-items: baseline;
			gap: 12px;
		}
	}

	@media (max-width: 479px) {
		.release {
			grid-template-columns: minmax(0, 1fr);
			gap: 2px;
		}
	}
</style>
