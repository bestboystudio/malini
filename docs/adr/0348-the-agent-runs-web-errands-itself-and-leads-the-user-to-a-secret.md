# 0348 - The agent runs web errands itself, and leads the user to a secret

Status: accepted

## Context

The agent's instructions made Malini's browser its browser "for every page you look at, test or capture" (0234), sent a sign-in to the user as a command they run, asked for every missing secret on a `secrets_request` card (0141) with no word on how the user gets to it, and listed "signing in or granting access" among what `Needs:` is for.
Nothing told the agent that an account, an API key, an OAuth app, a DNS record or an order on a web site is its work too.
So an agent that needed one wrote the user a list of steps for their own browser, or asked them for a key with nothing open.
The user: "I just very often run into scenario where Malini will just ask me to go and do something in the browser myself. I don't wanna fucking do it ... it's like ordering something or getting some API keys or getting some secrets or whatever ... I want Malini to be more eager to just lead this process for me."
A first cut added a `browser_keep_secret` tool that sealed a value a page shows into the keychain without the agent reading it.
The user: "I didn't mean that agents should be saving secrets from pages. Agents should still ask user to paste the secret, but agents should navigate in the user in the browser for user, so the user can avoid chores."
The browser already keeps the user's sign-ins in persistent profiles (0312) and fills their details only on their own click (0329), and the secrets card already takes a value that never passes through the agent (0141).

## Decision

- An **Errands on the web** line in `packages/agent-bridge/src/claude/instructions.ts` tells the agent that an account, an API key, a token, an OAuth app, a webhook, a DNS record, a domain, a plan, a purchase or an order is its to do in Malini's browser, "the way you run a command in the terminal", never a list of steps for the user's own browser.
- It hands over only the one step that is the user's and no tool can take: a password Malini does not hold, a one-time code, their personal details, a payment, a CAPTCHA, a consent in their name, or the copy of a secret the page shows.
  For that step it leaves the tab open on the field, button or value, names that step in `Needs:` and ends the turn; the user's next message brings it back to the same tab.
- The **Secrets** line says to lead the user to a missing secret: open the site that hands it out, signed in as they are, take every step up to the page that makes or shows the value, and only then ask for it with `secrets_request`, with the tab open on the value so the user only copies it into the card.
  The agent never reads the value; 0141 stands.
- The **Browser** line covers pages the agent acts on, the **Personal data** line says to fill every other field of a form and leave a hidden one to the user, and the `Needs:` line names a password or a code in the open tab, a payment and the copy of a secret from that tab among the user's steps.
- `replyCheckInstructions` in `reply-check.ts` passes a `Needs:` line that names one step to finish in the browser tab the agent left open.
- No bridge tool, protocol or main-process change: the instructions carry the whole decision, and the first cut's tool is gone.

## Consequences

- An errand that ends on a signed-in site ends with no step for the user; one that needs a password, a code, a payment or a key ends with exactly that step, in a tab already on it.
- A key a page shows still reaches the agent through `browser_snapshot`, as any page text does; hiding token shapes on a page, as 0330 hides personal data, is a follow-up.
- Filling the user's details stays their click (0329); the agent leaves those fields and says so.
- Enforced by `instructions.test.ts`: the errands line, the hand-over list, the secrets line and the absence of `browser_keep_secret`.
