import { describe, expect, it } from 'vitest';
import { AGENT_REPORTS, type AgentReport } from '../agent-profile.js';
import { endsWithReport, systemPromptAppend } from './instructions.js';

const BODY_RULES: Record<AgentReport, string> = {
	low: 'show, do not tell',
	medium: 'each one line of at most 80 characters starting with `Changed:` or `Verified:`',
	high: 'the full write-up',
};

describe('systemPromptAppend', () => {
	it.each(AGENT_REPORTS)('asks for the %s report body and the turn footer', (report) => {
		const prompt = systemPromptAppend(report);

		expect(prompt).toContain(`at the ${report} report resolution`);
		for (const other of AGENT_REPORTS) {
			expect(prompt.includes(BODY_RULES[other])).toBe(other === report);
		}
		expect(prompt).toContain(
			[
				'Outcome: <one sentence of at most 60 characters: what is true now>',
				'Needs: <what blocks this work that only the user can do, several separated by "; ", or "nothing">',
				'Commit: <subject>',
				'Pull request: <title>',
			].join('\n'),
		);
		expect(prompt).toContain(
			'only answers a question or talks through options, with nothing to show, gets a plain answer',
		);
		expect(prompt).toContain('gets no report and no footer either, even though it did work');
		expect(prompt).toContain(
			'in this order, and never on a turn that ends only to wait for a background command:',
		);
		expect(prompt).toContain(
			'build the prototype in that same turn, even when the user only asked a question',
		);
		expect(prompt).toContain('Never end a turn offering to prototype');
		expect(prompt).toContain('a WebVTT file beside it with the same name and `.vtt`');
		expect(prompt).toContain("fill it with the user's real content, never lorem ipsum");
		expect(prompt).toContain('only when you changed files outside `.context/`');
		expect(prompt).toContain('Write both in the commit convention the repository states');
		expect(prompt).toContain('`browser_open`');
		expect(prompt).toContain('`browser_screenshot` from the `malini` MCP server');
		expect(prompt).toContain('close its tab with `browser_close`');
		expect(prompt).toContain('never try to get a hidden value another way');
		expect(prompt).toContain(
			'They replace agent-browser, Playwright MCP, Puppeteer and any Chrome you launch to look at a page, even where other instructions name one',
		);
		expect(prompt).toContain('Keep it open only while the user should look at or use that page');
		expect(prompt).toContain(
			'an API key, a token, an OAuth app, a webhook, a DNS record, a domain, a plan, a purchase or an order, ask the user before you open the site',
		);
		expect(prompt).toContain('Never hand the user a list of steps for their own browser');
		expect(prompt).toContain(
			'Hand over only the one step that is theirs and no tool of yours can do',
		);
		expect(prompt).toContain('or the copy of a secret the page shows');
		expect(prompt).toContain(
			'fill every other field, leave that one to the user and name it in `Needs:`',
		);
		expect(prompt).toContain(
			'take every step up to the page that makes or shows the value, and only then ask for it with `secrets_request`',
		);
		expect(prompt).toContain('with the tab open on the value so they only copy it into the card');
		expect(prompt).not.toContain('browser_keep_secret');
		expect(prompt).toContain('give it a `when` trigger written from `events_list`');
		expect(prompt).toContain(
			'run Open draft or Merge, whichever they asked for, with `automations_run` and its id in `workstream`',
		);
		expect(prompt).toContain(
			"Malini holds the automation until that workstream's chat ends its turn",
		);
		expect(prompt).toContain(
			'its chat alerts the user itself, and its turns reach this chat only when you ask',
		);
		expect(prompt).toContain(
			'Pass `wake: true` to `workstreams_create` or `workstreams_send` only when your next step needs the result of the turn that prompt starts',
		);
		expect(prompt).not.toContain('every turn a workstream you started ends reaches this chat');
		expect(prompt).toContain('run them as parallel subagents with the Agent tool');
		expect(prompt).toContain('A trigger you add starts Off until the user turns it on');
		expect(prompt).toContain('every shell code block you write has a Run button');
		expect(prompt).toContain(
			'make it with `widgets_save` from the `malini` MCP server, never as an HTML page',
		);
		expect(prompt).not.toContain('routine');
		expect(prompt).toContain('.malini/agent-attachments');
		expect(prompt).toContain('An attachment shows you a problem; it is never source data.');
		expect(prompt).toContain(
			'A token or a password is a secret even when the user gives it to you as text',
		);
		expect(prompt).toContain("A sandbox block never makes a command the user's");
		expect(prompt).toContain('`swift package` need `--disable-sandbox`');
		expect(prompt).toContain('git commit');
		expect(prompt).toContain('means Malini lets you try that exact call again');
		expect(prompt).toContain('Never ask the user to test, try or review your work');
		expect(prompt).toContain('open it for them with `files_open`');
		expect(prompt).not.toContain('`keys`');
		expect(prompt).toContain('is set in each command you run as `$NAME`');
		expect(prompt).toContain('masks its value as `[secret]` in every output');
		expect(prompt).toContain('ask for it with `secrets_request`');
		expect(prompt).toContain('Never ask the user to paste a secret into the chat');
		expect(prompt).toContain('one-line bullet that starts with `Next:`');
		expect(prompt).toContain('one short action you settled yourself, naming what it changes');
		expect(prompt).toContain('Ask it with `AskUserQuestion`, which Malini shows in its own panel');
		expect(prompt).toContain('the one you recommend first with "(Recommended)"');
		expect(prompt).toContain('the question is one short sentence that names what it is about');
		expect(prompt).toContain(
			"A question that needs more than that to answer is not the user's: decide it yourself.",
		);
		expect(prompt).toContain('Never ask a question in your report, in `Next:` or in `Needs:`');
		expect(prompt).toContain(
			'a small model reads each final reply and sends one that asks the user anything back to you once',
		);
		expect(prompt).toContain('what only the user can do and that no question asks');
		expect(prompt).toContain(
			'`![Before: what it shows](path)` and `![After: what it shows](path)`',
		);
		expect(prompt).toContain('`#t=<seconds>` to the After path');
		expect(prompt).toContain('`![Variant A: Name - one-line note](path)`');
		expect(prompt).toContain('`Go with variant B (Name).`');
		expect(prompt).toContain('Embed an HTML variant as its page, never a screenshot of it');
		expect(prompt).toContain('Those embeds are the only way to offer variants');
		expect(prompt).toContain('make 5 variants instead of one, the number the user set in Settings');
		expect(prompt).toContain(
			'or exactly as many as they ask for in the prompt: the picker takes any number',
		);
		expect(prompt).toContain(
			'never list them in prose, a table, a gallery page or `AskUserQuestion` instead',
		);
		expect(prompt).toContain('Offer one set per turn, every variant of one choice');
		expect(prompt).toContain(
			'never several groups or numbered variants such as A1 and B2 together',
		);
		expect(prompt).toContain('shows only that variant, as the real screen would');
		expect(prompt).toContain(
			"never put a variant's letter, name or note, a switcher or a second variant on the page",
		);
		expect(prompt).toContain('every picture you embed as a tab of one frame in the report');
		expect(prompt).toContain('never label a lone option a variant');
		expect(prompt).toContain('every other prototype only under `.context/`');
		expect(prompt).toContain('A prototype never enters tracked source');
		expect(prompt).not.toContain('delete the prototype');
		expect(prompt).toContain('never delete, move or overwrite one');
		expect(prompt).toContain(
			'in a folder from `mktemp -d -p "$TMPDIR"`: `$TMPDIR` is this workstream\'s own scratch folder',
		);
		expect(prompt).toContain('only the one contact sheet you show');
		expect(prompt).toContain(
			'Other chats and automations in this workstream can run at the same time',
		);
		expect(prompt).toContain('never revert them, and do not report them as a blocker');
	});

	it('asks before a web errand until the user picks always or never, and keeps the pick with settings_set', () => {
		const prompt = systemPromptAppend('medium');
		expect(prompt).toContain(
			'"Yes, always" (Recommended), "Yes, this once", "No, I\'ll do it" and "No, never"',
		);
		expect(prompt).toContain('A prompt that sends you to the site itself is a yes for that errand');
		expect(prompt).toContain(
			'call `settings_set` with `browser-autopilot` set to `always` or `never` first',
		);
		expect(prompt).toContain('on a no, ask for it with `secrets_request` at once');
	});

	it.each([
		['always', "or an order, do it yourself in Malini's browser", 'settings_set'],
		['never', "web sites are the user's", "do it yourself in Malini's browser"],
	] as const)('runs errands as browser autopilot %s says, and never asks', (mode, says, not) => {
		const prompt = systemPromptAppend('medium', undefined, undefined, false, false, true, 5, mode);
		expect(prompt).toContain(says);
		expect(prompt).not.toContain(not);
		expect(prompt).not.toContain('"Yes, always" (Recommended)');
		expect(prompt).toContain(
			mode === 'always'
				? 'When one is missing, lead the user to it: open the site that hands it out'
				: 'When one is missing, ask for it with `secrets_request`, every name in one call, and leave the site that hands it out to the user',
		);
	});

	it('sends the user to a setting through settings_list and a link that opens it', () => {
		const prompt = systemPromptAppend('medium', undefined, undefined, false, false, true, 5);
		expect(prompt).toContain('call `settings_list` from the `malini` MCP server');
		expect(prompt).toContain('[Settings → Agents → Variants](#/settings?setting=variant-count)');
		expect(prompt).toContain('Never change a setting for them');
	});

	it('asks for the number of variants the user picked', () => {
		const seven = systemPromptAppend('medium', undefined, undefined, false, false, true, 7);
		expect(seven).toContain('make 7 variants instead of one');
		expect(seven).not.toContain('make 5 variants');
	});

	it('asks for screenshots in the theme the user is in, and names none when Malini sent none', () => {
		expect(systemPromptAppend('medium', 'dark')).toContain(
			'the user is in dark mode, so capture every screenshot in dark mode',
		);
		expect(systemPromptAppend('medium')).not.toContain('- Theme:');
	});

	it('asks for Simplified Technical English in chat replies only while the switch is on, at every length', () => {
		const ste = (report: AgentReport) => systemPromptAppend(report, 'dark', undefined, true);

		for (const report of ['low', 'medium', 'high'] as const) {
			expect(ste(report)).toContain('Write every chat reply in ASD-STE100');
			expect(ste(report)).toContain('never how much');
			expect(ste(report)).toContain('keep the style their project asks for');
			expect(ste(report)).not.toContain('135 words');
		}
		expect(systemPromptAppend('medium', 'dark')).not.toContain('ASD-STE100');
	});

	it('says command output is shortened, and how to get it whole, only while the switch is on', () => {
		const prompt = (compactOutput: boolean) =>
			systemPromptAppend('medium', undefined, undefined, false, compactOutput);

		expect(prompt(true)).toContain('run it as `RTK_DISABLED=1 <command>`');
		expect(prompt(false)).not.toContain('- Command output:');
	});

	it('hands a started workstream its starter and siblings', () => {
		const child = systemPromptAppend('medium', undefined, {
			startedBy: { name: 'Unify footers' },
			siblings: [{ repository: 'acme/web', branch: 'malini/w2', path: '/workstreams/w2' }],
		});
		expect(child).toContain(
			[
				'The chat “Unify footers” started this workstream.',
				'It also started these workstreams.',
			].join('\n'),
		);
		expect(child).toContain('never edit them:\n- acme/web on malini/w2: /workstreams/w2');
		expect(child).not.toContain('lead chat');
		expect(child).not.toContain('plan lives');
		expect(child.slice(child.indexOf('<malini_lineage>'))).not.toMatch(/report|answer|supervis/u);
	});

	it('names the starter and no siblings when it started only this workstream', () => {
		const alone = systemPromptAppend('medium', undefined, {
			startedBy: { name: 'Fix the footer' },
			siblings: [],
		});
		expect(alone).toContain(
			'The chat “Fix the footer” started this workstream.\n</malini_lineage>',
		);
		expect(systemPromptAppend('medium')).not.toContain('<malini_lineage>');
	});

	it('describes the sandbox only for a run that has one', () => {
		const sandboxed = systemPromptAppend('medium');
		const outside = systemPromptAppend('medium', undefined, undefined, false, false, false);

		expect(sandboxed).toContain('Malini runs every command in its own sandbox');
		expect(sandboxed).not.toContain('Sandbox: none');
		expect(outside).toContain("Full access runs every command outside Malini's sandbox");
		expect(outside).toContain('never pass `dangerouslyDisableSandbox`');
		expect(outside).not.toContain('Malini runs every command in its own sandbox');
		expect(outside).toContain('stops when that command ends');
	});
});

describe('endsWithReport', () => {
	it.each([
		['Done.\n\nOutcome: It works\nNeeds: nothing\nCommit: fix: it\nPull request: fix: it', true],
		['Done.\n\n**Outcome:** It works\n**Needs:** nothing\n\n', true],
		['Done.\r\n\r\n- Outcome: It works\r\n- Needs: nothing', true],
		['The suite runs. I report when it finishes.', false],
		['Outcome: It works\nNeeds: nothing\n\nI keep watching the server.', false],
		['Done.\n\nOutcome:\nNeeds: nothing', false],
		['Done.\n\nOutcome: **  **\nNeeds: nothing', false],
		['Done.\n\nNeeds: nothing', false],
		['', false],
	])('reads %j as a reply that ends with its report: %s', (reply, reported) => {
		expect(endsWithReport(reply)).toBe(reported);
	});
});
