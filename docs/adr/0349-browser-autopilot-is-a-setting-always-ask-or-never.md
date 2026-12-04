# 0349 - Browser autopilot is a setting: always, ask or never

Status: accepted

## Context

ADR 0348 made an account, an API key, an OAuth app, a DNS record or an order on a web site the agent's work in Malini's browser, for every chat and every user, with no way to say otherwise.
Some users want that every time, some want to be asked, and some want web sites left to them.
The user: "when we detect potential intention or potential opportunity in guiding user through the browser, we should just ask them using Malini question asking tool and then just update setting basing on that and it should be Malini setting. And it should have three values. It should be: always / ask / never".
The agent already asks the user with `AskUserQuestion`, which Malini shows in its own panel, and every other agent setting rides `send_prompt` from `turnSettings` (0347), so the agent reads the current value on every prompt.
What was missing was a way for the agent to keep the user's answer, so the question is asked once, not on every errand.

## Decision

- `chat.browser-autopilot` in `src/contract/agent.ts` holds one of `BROWSER_AUTOPILOT_MODES`, `always`, `ask` or `never`, read by `browserAutopilotOf`: `ask` until the user or the agent picks.
- `turnSettings` in `src/lib/chat/platform/agent/service.ts` reads it for each prompt, and `send_prompt` carries it as `browserAutopilot`, which the bridge's `parseCommandLine` accepts only as one of the three; protocol 65.
- `maliniInstructions` in `packages/agent-bridge/src/claude/instructions.ts` picks the **Errands on the web** line by mode.
  `always` keeps 0348's line.
  `ask` has the agent ask before it opens the site, with one `AskUserQuestion` that names the errand and the options "Yes, always" (Recommended), "Yes, this once", "No, I'll do it" and "No, never", in that order; a prompt that sends it to the site is a yes.
  `never` has it give the user the link and the one step in `Needs:` and carry on.
  The **Secrets** line follows: lead the user to the value on `always`, ask first on `ask`, ask on the card at once on `never`.
- `settings_set` in `platform-tools.ts` is a pre-approved `malini` tool that takes `setting: browser-autopilot` and `value: always | ask | never`; the agent calls it only with what the user answered, on "Yes, always" or "No, never", so Malini never asks again.
  `answerPlatformRequest` in the main process refuses any other setting or value and writes the value through `app.set-setting`.
- `canContinue` in `session.ts` compares `browserAutopilot`, so a changed mode gives the chat's next prompt a fresh Claude Code with the matching line, as a new variant count does.
- **Settings → Agents → Browser autopilot** is a `ChoiceSwitch` of Always, Ask and Never in `BrowserAutopilotSettings.svelte`, under Variants, so the user moves it, and moves back what the agent kept.
  The row is named for the browser tab the user watches, not for the chore, after the user's pick over "Web errands".
  Its line is "Sign-ups, API keys, orders. Agents do the clicking, you do the pasting", the user's pick of three drafts shown in the real Settings window, on the brand voice's **Glad to be here** rule: the chores, then who does which half.

## Consequences

- A chat on `ask` asks once per errand until the user says always or never; a prompt that names the site skips the question.
- The agent can change exactly one setting, and only to a value the user answered; every other setting stays the user's alone.
- The bridge and the contract each hold the three values, as they do for the variant range; a change to one must reach the other.
- Enforced by `agent.test.ts` (`browserAutopilotOf`), `protocol.test.ts` (the three values and the tool in the protocol), `instructions.test.ts` (the line per mode), `browser-tools.test.ts` (the tool, its schema and its pre-approval), `service.test.ts` (the request writes the setting and refuses any other) and `tests/e2e/settings.spec.ts` ("Settings → Agents sets browser autopilot, ask until the user or the agent picks").
