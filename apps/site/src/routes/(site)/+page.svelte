<script lang="ts">
	import {
		BrandIcon,
		ClaudeIcon,
		DeepSeekIcon,
		GitHubIcon,
		Icon,
		OpenCodeIcon,
	} from '@malini/hyper-ui/icons';
	import type { Snippet } from 'svelte';
	import Arrow from '$lib/Arrow.svelte';
	import BeatLabel, { type Beat } from '$lib/BeatLabel.svelte';
	import BrowserMock from '$lib/BrowserMock.svelte';
	import DemoCard from '$lib/DemoCard.svelte';
	import DemoTour from '$lib/DemoTour.svelte';
	import Download from '$lib/Download.svelte';
	import FeatureRow from '$lib/FeatureRow.svelte';
	import Glow, { within, type Box, type Layer } from '$lib/Glow.svelte';
	import HarnessStack from '$lib/HarnessStack.svelte';
	import Head from '$lib/Head.svelte';
	import Hero from '$lib/Hero.svelte';
	import MergeQueueMock from '$lib/MergeQueueMock.svelte';
	import Problem from '$lib/Problem.svelte';
	import SectionHeading from '$lib/SectionHeading.svelte';
	import SoldCard from '$lib/SoldCard.svelte';
	import { docHref, DOWNLOADS, OTHER_DOWNLOADS, SITE_DESCRIPTION } from '$lib/links';
	import { GITHUB_URL } from '$lib/urls';

	const doc = (slug: string): string => docHref(`/docs/${slug}`);

	const BEATS = [
		'problem',
		'harness',
		'plans',
		'opus',
		'report',
		'compare',
		'browser',
		'chats',
		'variants',
		'ship',
		'merge',
		'open',
		'faq',
		'start',
	] as const;

	const beat = (id: (typeof BEATS)[number], kicker?: string): Beat => ({
		n: BEATS.indexOf(id) + 1,
		total: BEATS.length,
		...(kicker ? { kicker } : {}),
	});

	const pad = (value: number): string => String(value).padStart(2, '0');

	const GLOW: Box = [1 / 7, 1 / 7, 5 / 7, 5 / 7];
	const CLOSING: readonly Layer[] = [
		{ box: within([0, 0.06, 0.55, 0.8], GLOW), color: '#1957fa', peak: [1, 1] },
		{ box: within([0.25, 0.18, 0.5, 0.7], GLOW), color: '#d94f46', peak: [1, 1] },
		{ box: within([0.55, 0.12, 0.45, 0.7], GLOW), color: '#fb8600', peak: [1, 1] },
	];
	let lit = $state(false);

	$effect(() => {
		const io = new IntersectionObserver(
			(entries) => {
				let wave = 0;
				for (const { isIntersecting, target } of entries) {
					if (!isIntersecting || !(target instanceof HTMLElement)) continue;
					target.style.setProperty('--i', String(Math.min(wave++, 3)));
					target.dataset.reveal = 'go';
					io.unobserve(target);
				}
			},
			{ rootMargin: `${document.documentElement.scrollHeight}px 0px -10% 0px` },
		);
		const waiting = [...document.querySelectorAll<HTMLElement>('.beat, .rise, .sitemap')].filter(
			(element) => element.getBoundingClientRect().top > innerHeight,
		);
		for (const element of waiting) {
			element.dataset.reveal = 'wait';
			io.observe(element);
		}
		return () => {
			io.disconnect();
			for (const element of waiting) delete element.dataset.reveal;
		};
	});

	const plans = [
		{
			name: 'Claude',
			body: 'Pro or Max. Sign in once, switch accounts anytime.',
		},
		{
			name: 'ChatGPT',
			body: 'Go, Plus, or Pro. GPT models in Claude Code.',
		},
		{
			name: 'OpenCode',
			body: 'Go or Console. Paste a key, Malini works out which.',
		},
		{
			name: 'DeepSeek',
			body: 'Paste an API key. Pay per token, no plan needed.',
		},
	] as const;

	const opus = [
		{
			stat: '3.5×',
			title: 'Tighter context',
			body: 'Claude Code lets Opus fill almost 1M tokens before compacting. Malini compacts at 280K.',
		},
		{
			stat: '2×',
			title: 'Less forgetting',
			body: 'After compacting, Malini hands back every prompt and reply. Opus forgets half as much.',
		},
		{
			stat: '0',
			title: 'Things to set up',
			body: 'On from your first prompt, in every chat and job. Settings has a slider if you want one.',
		},
	];

	const trust = [
		{
			icon: 'unlock',
			title: 'Open source',
			body: 'Every line is on GitHub under AGPL-3.0. We can’t take it back.',
		},
		{
			icon: 'lock',
			title: 'No server, account optional',
			body: 'Your code leaves your computer only through the agent you run, Claude Code today, and the GitHub CLI. An account is only for a public profile or publishing an extension.',
		},
		{
			icon: 'eye',
			title: 'Twelve calls of its own',
			body: 'Update checks, usage stats you can turn off, the GitHub CLI and Claude Code if your Mac lacks them, model lists from models.dev, a plan check and usage reads for an OpenCode key, DeepSeek and OpenCode chats passed to their provider, the extension marketplace while you use it, OpenAI only after you sign in with ChatGPT, and your stats and projects only if you publish them. Every big decision is written down.',
		},
	] as const;

	const faqs: readonly { question: string; answer: string | Snippet }[] = [
		{
			question: 'How do you make money?',
			answer: money,
		},
		{
			question: 'Is Malini free?',
			answer:
				'Yes. Malini is free and open source under AGPL-3.0, with no subscription and no account needed. Agents run in your own Claude Code on a plan you already pay for: Claude, ChatGPT, or OpenCode, or a DeepSeek key.',
		},
		{
			question: 'Will Malini eat my plan?',
			answer:
				'Less than Claude Code alone. Claude Code lets Opus fill its 1M window before it compacts. Malini compacts at 280K and puts every prompt and reply back right after, so a long chat uses about a quarter less of your plan and remembers more of itself. Settings, Models, Context window moves the line.',
		},
		{
			question: 'What do I need?',
			answer:
				'macOS 13 or later, Windows 10 or later, or Linux, on x64 or Arm64. Git too, except on Windows, where Malini brings its own if you have none. Malini ships the GitHub CLI and installs Claude Code if you don’t have it.',
		},
		{
			question: 'Does Malini run on Windows and Linux?',
			answer:
				'Yes. Windows 10 and 11, and Linux, on x64 or Arm64. Both are new, so if something feels off, open an issue on GitHub.',
		},
		{
			question: 'Where does my code go?',
			answer:
				'To the agent you run and to GitHub through the GitHub CLI. Today the agent is your own Claude Code, so your code goes to Anthropic, or to the provider you pick. A Bestboy account is optional, only to publish your stats or an extension, and there is no Malini server. Malini makes twelve calls of its own: update checks to GitHub Releases, usage stats that never include your code, prompts, paths, or keys, which carry your Bestboy account while you are signed in and which you can turn off under Settings, Privacy, the GitHub CLI from GitHub and Claude Code from Anthropic when your Mac lacks a working one, each checked against its published checksum, the model lists of DeepSeek and OpenCode from models.dev, one-token messages to opencode.ai when you save an OpenCode key, to learn whether it runs Go or Console, the usage of an OpenCode Go key from opencode.ai while you use it, the chats you run on a DeepSeek or OpenCode key, which Malini passes to that provider with your key, the extension marketplace at bestboy.dev while Extensions or Profile is open in Settings or something is installed, only if you turn on Publish my stats, the numbers on your public profile at bestboy.dev, the projects you turn on in Settings, Profile, to bestboy.dev, and, only after you sign in with ChatGPT, OpenAI, which runs the GPT models your plan covers.',
		},
		{
			question: 'Can an agent commit or push on its own?',
			answer:
				'No. Agents can’t commit, push, rebase, reset, or run gh pr create. Malini owns the history: it commits, pushes, and opens the pull request when you press Draft or Merge.',
		},
		{
			question: 'Will my agents step on each other’s work?',
			answer:
				'Not in Malini. Each workstream is its own git worktree on its own branch, branched from a private clone of your repository. Dependencies are installed for you from the lockfile.',
		},
		{
			question: 'Which agents and models can I use?',
			answer:
				'Claude Code today, and we want to support more agents. Pick Fable, Opus, Sonnet, or Haiku on your Claude plan, a GPT model on your ChatGPT plan, an OpenCode model on Go or Console, or a DeepSeek model on its own key, at any effort from Low to Max, per prompt. Your context window and plan usage are one click from the composer.',
		},
		{
			question: 'Can I extend it?',
			answer:
				'Yes. The panel next to the chat is built from extensions, which add panels, commands, settings, and workflows. The extension API is MIT licensed, so an extension can use any license.',
		},
		{
			question: 'How do updates work?',
			answer:
				'Malini updates itself. Updates download in the background and install when you quit, or right away with Restart to Update.',
		},
	];
</script>

{#snippet money()}
	We don’t, yet. We have an idea, and until then we bootstrap, which suits us fine. It beats the
	usual endings: pulling the rug on users, or <SoldCard word="selling" />.
{/snippet}

<Head
	title="Malini: missing abstraction layer for building with agents"
	description={SITE_DESCRIPTION}
	path=""
/>

<Hero>
	<p class="lede">
		Run as many agents as you want. Malini handles the chores, so you only review pull requests and
		the gains compound.
	</p>
	<div class="actions">
		<Download />
		<a class="button secondary" href={docHref('/docs')}>Read the docs</a>
	</div>
	<p class="fine">
		{#each DOWNLOADS as download (download.href)}
			<span data-for={download.for}>{download.note} ·</span>
		{/each}
		No&nbsp;account&nbsp;needed · No&nbsp;subscription
	</p>
	<details class="other">
		<summary><Icon name="chevron-right" size={12} />Other downloads</summary>
		<dl>
			{#each OTHER_DOWNLOADS as group (group.label)}
				<dt>{group.label}</dt>
				<dd>
					{#each group.links as link (link.href)}
						<a href={link.href}>{link.title}</a>
					{/each}
				</dd>
			{/each}
		</dl>
	</details>
</Hero>

<Problem beat={beat('problem', 'Problem')} />

<SectionHeading
	id="harness"
	beat={beat('harness', 'Harness')}
	split
	title="New model."
	quiet="Same muscle memory."
	description="A model at the bottom, Malini on top, and five layers of Claude Code, sandbox and plumbing in between. Swap the model. Nothing above it moves."
>
	{#snippet after()}
		<HarnessStack />
	{/snippet}
</SectionHeading>

<SectionHeading
	id="plans"
	beat={beat('plans', 'Plans')}
	split
	title="Already paying for Claude or ChatGPT?"
	quiet="You’re good."
	description="OpenCode and DeepSeek work too. Pick the model per prompt."
>
	{#snippet after()}
		<ul class="cells plans">
			{#each plans as plan (plan.name)}
				<li class="rise">
					<h3 class={['brand', plan.name.toLowerCase()]}>
						{#if plan.name === 'Claude'}
							<ClaudeIcon size={20} />
						{:else if plan.name === 'ChatGPT'}
							<BrandIcon brand="openai" size={20} />
						{:else if plan.name === 'OpenCode'}
							<OpenCodeIcon size={20} />
						{:else}
							<DeepSeekIcon size={20} />
						{/if}
						{plan.name}
					</h3>
					<p>{plan.body}</p>
				</li>
			{/each}
		</ul>
	{/snippet}
</SectionHeading>

<section id="opus" class="beat flush" aria-labelledby="opus-title">
	<div class="wrap">
		<BeatLabel {...beat('opus', 'Usage')} />
		<div class="poster">
			<p class="reading rise">
				<span class="figure">
					<span class="painted">25</span>
					<span class="unit">%</span>
				</span>
				<span class="from">More Opus on long chats</span>
			</p>
			<div class="rise">
				<h2 id="opus-title">
					<span>Same plan.</span>
					<span class="quiet">More Opus.</span>
				</h2>
				<p class="sub">
					Malini keeps Claude Code’s context tight and hands the whole conversation back after every
					compaction. Long sessions just last longer.
				</p>
				<a
					class="arrow-link"
					href="{GITHUB_URL}/blob/main/docs/adr/0145-a-chat-compacts-at-280k-and-gets-every-message-malini-kept-back.md"
				>
					How we measured it
					<Arrow class="ahead" />
				</a>
			</div>
		</div>
		<ul class="cells">
			{#each opus as item, index (item.title)}
				<li class="rise">
					<span class="idx" aria-hidden="true">{pad(index + 1)}</span>
					<span class="stat">{item.stat}</span>
					<h3>{item.title}</h3>
					<p>{item.body}</p>
				</li>
			{/each}
		</ul>
	</div>
</section>

<FeatureRow
	id="report"
	beat={beat('report', 'Reports')}
	title="No more walls of text."
	body="Every turn ends in a report you read in seconds: what is true now, a picture or recording that shows it, then one line for what changed and one for how the agent checked it."
	href={doc('chat#reports')}
	linkLabel="How reports work"
	checks={['Your turn shows only when it needs you', 'Ship a next step, or note it for later']}
	tall
	panel={reportPanel}
/>

<FeatureRow
	id="compare"
	beat={beat('compare', 'Before and after')}
	mirrored
	title="See what changed in seconds."
	body="When the agent changes something you can see, it captures it before and after. Wipe across, flip between, or diff the two, and every changed area gets a number, including the ones it did not mean to change."
	href={doc('chat#before-and-after')}
	linkLabel="How before and after works"
	checks={['Wipe, Flip, or Diff', 'Recordings play side by side on one timeline']}
	panel={comparePanel}
/>

<FeatureRow
	id="browser"
	beat={beat('browser', 'Browser')}
	title="The browser agents enjoy using."
	body="Browser tabs sit next to your files. The agent opens pages, clicks, types, and takes screenshots. The tabs it opens appear beside yours."
	href={doc('agent-tools')}
	linkLabel="What the agent can do"
	checks={['Pick an element or an area for the chat', 'The same tabs for you and the agent']}
	panel={browserPanel}
/>

<FeatureRow
	id="chats"
	beat={beat('chats', 'Chats')}
	mirrored
	title="Chat at any resolution."
	body="Start a chat in one repository, and it starts a workstream in each repository a change touches. Open any of them to work on one branch, or pick an element in its browser and talk about just that."
	href={doc('chat#work-a-chat-starts')}
	linkLabel="What a chat starts"
	checks={[
		'A chat starts workstreams in other repositories',
		'Pick an element, chat about just that',
	]}
	panel={chatsPanel}
/>

<FeatureRow
	id="variants"
	beat={beat('variants', 'Experiments')}
	title="Experiment first. Build the winner."
	body="An open question becomes a small experiment: a few variants side by side, judged by you. The winner gets built, and the rest never touch your code."
	href={doc('chat#variants')}
	linkLabel="How variants work"
	checks={['Pictures, recordings, or live pages', 'None fit? Run another round']}
	tall
	panel={variantsPanel}
/>

<SectionHeading
	id="ship"
	beat={beat('ship')}
	title="From idea to shipped."
	quiet="Without babysitting a branch."
	description="A check goes red. Main moves. A reviewer asks for changes. Malini handles each one and tells you when it needs you."
/>

<FeatureRow
	id="merge"
	beat={beat('merge', 'Merge queue')}
	title="Press Merge. Ship the next thing."
	body="Malini pushes, marks the pull request ready, and waits for checks and review. While it waits, it fixes red checks, catches up with main, and answers reviewers."
	href={doc('workstreams')}
	linkLabel="How a merge works"
	checks={['Says Needs you only when it must', 'Merges exactly the commit that passed']}
	panel={mergePanel}
/>

<SectionHeading
	id="open"
	beat={beat('open')}
	title="Open source, so we can’t rug pull you."
	quiet="If we ever go wrong, fork it."
>
	<div class="buttons">
		<a class="button secondary small" href={GITHUB_URL}>
			<GitHubIcon size={14} />
			Star on GitHub
		</a>
		<a class="button secondary small" href="{GITHUB_URL}/tree/main/docs/adr">
			<Icon name="note" size={14} />
			Read the decisions
		</a>
	</div>
	{#snippet after()}
		<ul class="cells">
			{#each trust as item (item.title)}
				<li class="rise">
					<Icon name={item.icon} size={16} />
					<h3>{item.title}</h3>
					<p>{item.body}</p>
				</li>
			{/each}
		</ul>
	{/snippet}
</SectionHeading>

<section id="faq" class="beat" aria-labelledby="faq-title">
	<div class="wrap">
		<BeatLabel {...beat('faq')} />
		<div class="faq">
			<div class="faq-intro rise">
				<h2 id="faq-title">Good questions</h2>
				<p>
					Another question? <a href="{GITHUB_URL}/issues">Ask on GitHub</a>
				</p>
			</div>
			<div class="answers rise">
				{#each faqs as faq, index (faq.question)}
					<details>
						<summary>
							<span class="idx" aria-hidden="true">{pad(index + 1)}</span>
							<span class="q">{faq.question}</span>
							<span class="plus" aria-hidden="true"></span>
						</summary>
						<p>
							{#if typeof faq.answer === 'string'}{faq.answer}{:else}{@render faq.answer()}{/if}
						</p>
					</details>
				{/each}
			</div>
		</div>
	</div>
</section>

<section id="start" class="beat closing" aria-labelledby="start-title" data-place="closing">
	<div class="wrap">
		<div class="close">
			{#if !lit}
				<div class="glow" aria-hidden="true"></div>
			{/if}
			<div class="gl" aria-hidden="true">
				<Glow layers={CLOSING} opacity={0.14} soft={0.25} weighted bind:lit />
			</div>
			<BeatLabel {...beat('start')} />
			<div class="end">
				<div class="rise">
					<h2 id="start-title">Start with the chore you’re tired of.</h2>
					<p class="sub">
						Download Malini, connect Claude Code and GitHub, and let it build the system you wish
						already existed.
					</p>
				</div>
				<div class="close-actions rise">
					<div class="actions">
						<Download />
						<a class="button secondary" href={docHref('/docs/install')}>Install guide</a>
					</div>
					<p class="fine">Free and open source · AGPL-3.0</p>
				</div>
			</div>
		</div>
	</div>
</section>

{#snippet reportPanel()}
	<DemoCard
		workstream="ws-grip-captions"
		title="A Malini report on Grip: the earlier turns, the caption style you picked, and a recording of the change"
	/>
{/snippet}

{#snippet comparePanel()}
	<DemoCard
		workstream="ws-tony-hero"
		title="A Malini report with Tony’s hero before and after the change"
		play="sweep"
	/>
{/snippet}

{#snippet browserPanel()}
	<BrowserMock />
{/snippet}

{#snippet chatsPanel()}
	<DemoTour
		workstream="ws-tony-hero"
		title="Malini on demo data: a chat starts three workstreams, then you pick an element in one of them and give it feedback"
	/>
{/snippet}

{#snippet mergePanel()}
	<MergeQueueMock />
{/snippet}

{#snippet variantsPanel()}
	<DemoCard
		workstream="ws-og-lead"
		title="A Malini report on Open Graph images: a round where none fit, the direction you picked, and the winner before and after"
		play="sweep"
	/>
{/snippet}

<style>
	.lede {
		--rise: 3px;
		--blur: 10px;
		--duration: 1300ms;
		--delay: 150ms;
		max-width: 640px;
		margin-top: 24px;
		color: var(--fg-muted);
		font-size: 19px;
		line-height: 1.55;
		text-wrap: pretty;
	}

	.actions {
		--rise: 3px;
		--blur: 8px;
		--duration: 1300ms;
		--delay: 300ms;
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 32px;
	}

	.fine {
		--rise: 3px;
		--blur: 8px;
		--duration: 1300ms;
		--delay: 300ms;
		margin-top: 16px;
		color: var(--fg-muted);
		font-size: 13px;
		line-height: 1.55;
	}

	.other {
		--rise: 3px;
		--blur: 8px;
		--duration: 1300ms;
		--delay: 300ms;
		margin-top: 4px;
		color: var(--fg-muted);
		font-size: 13px;
		line-height: 1.55;
	}

	.other summary {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		cursor: pointer;
		list-style: none;
		-webkit-user-select: none;
		user-select: none;
	}

	.other summary :global(svg) {
		transition: rotate 200ms var(--ease);
	}

	.other[open] summary :global(svg) {
		rotate: 90deg;
	}

	.other dl {
		display: grid;
		grid-template-columns: max-content auto;
		gap: 6px 20px;
		margin-top: 10px;
		padding-left: 16px;
	}

	.other dt {
		color: var(--fg-faint);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 20px;
	}

	.other dd {
		display: flex;
		flex-wrap: wrap;
		gap: 0 16px;
	}

	.other a {
		color: var(--fg-secondary);
		text-decoration: none;
	}

	.cells {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		margin: 72px calc(-1 * max(var(--pad), env(safe-area-inset-left))) 0;
		list-style: none;
	}

	.cells li {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 40px var(--pad);
		border-top: 1px solid var(--frame);
	}

	.cells li + li {
		border-left: 1px solid var(--frame);
	}

	.idx {
		color: var(--fg-faint);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 24px;
		font-variant-numeric: tabular-nums;
	}

	.cells .idx {
		margin-bottom: 4px;
	}

	.cells li > :global(svg) {
		margin: 4px 0 8px;
		color: var(--fg-muted);
	}

	.cells h3 {
		font-size: 17px;
		font-weight: 550;
		line-height: 1.4;
		letter-spacing: -0.01em;
		text-wrap: balance;
	}

	.cells p {
		color: var(--fg-muted);
		font-size: 15px;
		line-height: 1.6;
		text-wrap: pretty;
	}

	.plans {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.brand :global(svg) {
		flex: none;
	}

	.claude :global(svg) {
		color: #d97757;
	}

	.deepseek :global(svg) {
		color: #4d6bfe;
	}

	.flush {
		padding-bottom: 0;
	}

	.poster {
		display: grid;
		grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
		gap: 32px 80px;
		align-items: center;
	}

	.reading {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.figure {
		display: flex;
		align-items: baseline;
		gap: 0.02em;
		margin: -0.06em 0 -0.1em -0.05em;
		font-size: clamp(160px, 22vw, 300px);
		font-weight: 550;
		line-height: 1;
	}

	.painted {
		background: var(--painting);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}

	.unit {
		color: var(--fg-faint);
		font-size: 0.32em;
		letter-spacing: -0.03em;
	}

	.from {
		color: var(--fg-faint);
		font-family: var(--mono);
		font-size: 12px;
		line-height: 16px;
	}

	.poster h2 {
		font-size: clamp(34px, 4.6vw, 52px);
		line-height: 1.06;
		letter-spacing: -0.035em;
	}

	.poster h2 span {
		display: block;
	}

	.quiet {
		color: var(--fg-faint);
	}

	.poster .sub {
		margin-top: 20px;
	}

	.poster .arrow-link {
		margin-top: 24px;
	}

	.stat {
		font-size: 28px;
		font-weight: 550;
		line-height: 1.2;
		letter-spacing: -0.03em;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 12px;
		margin-top: 12px;
	}

	.faq {
		display: grid;
		grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
		gap: 24px 64px;
		align-items: start;
	}

	.faq-intro {
		position: sticky;
		top: calc(var(--bar-h) + 32px);
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	h2 {
		font-size: clamp(30px, 3.4vw, 40px);
		font-weight: 550;
		line-height: 1.1;
		letter-spacing: -0.03em;
		text-wrap: balance;
	}

	.faq-intro p,
	.sub {
		max-width: 560px;
		color: var(--fg-muted);
		font-size: 18px;
		line-height: 1.55;
		text-wrap: pretty;
	}

	.faq-intro a {
		color: var(--fg-default);
		font-weight: 500;
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
		text-decoration-thickness: 1.5px;
		text-underline-offset: 3px;
		white-space: nowrap;
	}

	details + details {
		border-top: 1px solid var(--border-default);
	}

	.answers summary {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr) 16px;
		gap: 16px;
		align-items: center;
		min-height: 64px;
		padding: 16px 0;
		list-style: none;
		cursor: pointer;
		-webkit-user-select: none;
		user-select: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.q {
		font-size: 16px;
		font-weight: 500;
		line-height: 24px;
		text-wrap: pretty;
	}

	.plus {
		position: relative;
		justify-self: end;
		width: 12px;
		height: 12px;
	}

	.plus::before,
	.plus::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 0;
		width: 12px;
		height: 1.5px;
		margin-top: -0.75px;
		border-radius: 1px;
		background: var(--fg-muted);
		transition: rotate 200ms var(--ease);
	}

	.plus::after {
		rotate: 90deg;
	}

	details[open] .plus::after {
		rotate: 0deg;
	}

	summary:active .q {
		color: var(--fg-secondary);
	}

	details p {
		max-width: 600px;
		padding: 0 32px 22px 40px;
		color: var(--fg-muted);
		font-size: 16px;
		line-height: 24px;
		text-wrap: pretty;
	}

	details::details-content {
		height: 0;
		overflow: clip;
	}

	details[open]::details-content {
		height: auto;
	}

	@media (prefers-reduced-motion: no-preference) {
		details::details-content {
			interpolate-size: allow-keywords;
			transition:
				height 200ms var(--ease),
				content-visibility 200ms allow-discrete;
		}
	}

	.close {
		position: relative;
		padding: 56px 64px 64px;
	}

	.glow {
		position: absolute;
		z-index: -1;
		inset: 10% 20% 0 10%;
		background:
			radial-gradient(closest-side, #1957fa, transparent) 0 30% / 55% 80% no-repeat,
			radial-gradient(closest-side, #d94f46, transparent) 50% 60% / 50% 70% no-repeat,
			radial-gradient(closest-side, #fb8600, transparent) 100% 40% / 45% 70% no-repeat;
		filter: blur(48px);
		opacity: 0.14;
		pointer-events: none;
	}

	.gl {
		position: absolute;
		z-index: -1;
		inset: -8% 6% -18% -4%;
		color: var(--surface-root);
		pointer-events: none;
	}

	.end {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 32px 48px;
	}

	.end > div:first-child {
		flex: 1 1 520px;
		max-width: 780px;
	}

	.end .sub {
		margin-top: 20px;
	}

	.close-actions .actions {
		margin-top: 0;
	}

	@media (hover: hover) and (pointer: fine) {
		.other summary:hover,
		.other a:hover {
			color: var(--fg-default);
		}

		summary:hover .plus::before,
		summary:hover .plus::after {
			background: var(--fg-default);
		}

		.faq-intro a:hover {
			text-decoration-color: var(--fg-default);
		}
	}

	@media (max-width: 1023px) {
		.cells {
			grid-template-columns: minmax(0, 1fr);
			margin-top: 48px;
		}

		.cells li {
			padding-block: 32px;
		}

		.cells li + li {
			border-left: 0;
		}

		.plans {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.plans li:nth-child(even) {
			border-left: 1px solid var(--frame);
		}
	}

	@media (max-width: 859px) {
		.lede,
		.faq-intro p,
		.sub {
			font-size: 17px;
		}

		.poster,
		.faq {
			grid-template-columns: minmax(0, 1fr);
			gap: 32px;
		}

		.faq-intro {
			position: static;
		}

		.close {
			padding: 44px 28px 48px;
		}

		.end > div:first-child {
			flex-basis: auto;
		}
	}

	@media (max-width: 559px) {
		.plans {
			grid-template-columns: minmax(0, 1fr);
		}

		.plans li:nth-child(even) {
			border-left: 0;
		}

		.answers summary {
			grid-template-columns: minmax(0, 1fr) 16px;
		}

		summary .idx {
			display: none;
		}

		details p {
			padding: 0 24px 20px 0;
		}

		.close {
			margin-inline: -12px;
			padding: 40px 12px 44px;
		}
	}
</style>
