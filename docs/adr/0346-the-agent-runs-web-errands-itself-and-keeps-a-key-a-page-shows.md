# 0346 - The agent runs web errands itself, and keeps a key a page shows

Status: accepted

## Context

The agent's instructions made Malini's browser its browser "for every page you look at, test or capture" (0234), sent a sign-in to the user as a command they run, asked for every missing secret on a `secrets_request` card (0141), and listed "signing in or granting access" among what `Needs:` is for.
Nothing told the agent that an account, an API key, an OAuth app, a DNS record or an order on a web site is its work too.
So an agent that needed one wrote the user a list of steps for their own browser, or asked them to paste a key on a card.
The user: "I just very often run into scenario where Malini will just ask me to go and do something in the browser myself. I don't wanna fucking do it ... it's like ordering something or getting some API keys or getting some secrets or whatever ... I want Malini to be more eager to just lead this process for me."
The browser already keeps the user's sign-ins in persistent profiles (0312) and fills their details only on their own click (0329), and the secrets platform already seals a value under a free name through `secrets.keep` for a token pasted in the composer (0281).
What was missing for a key a page shows was a way into the keychain that does not pass the value through the agent, which 0141 forbids.

## Decision

- An **Errands on the web** line in `packages/agent-bridge/src/claude/instructions.ts` tells the agent that an account, an API key, a token, an OAuth app, a webhook, a DNS record, a domain, a plan, a purchase or an order is its to do in Malini's browser, "the way you run a command in the terminal", never a list of steps for the user's own browser, and never a key, a token or an account it asks the user for when it could make it.
- It hands over only the one step that is the user's and no tool can take: a password Malini does not hold, a one-time code, their personal details, a payment, a CAPTCHA or a consent in their name.
  For that step it leaves the tab open on the field or button, names that step in `Needs:` and ends the turn; the user's next message brings it back to the same tab.
- The **Browser** line covers pages the agent acts on, the **Personal data** line says to fill every other field of a form and leave a hidden one to the user, the **Secrets** line says to make a key itself where a site hands one out and to ask on a card only when no page can show it, and the `Needs:` line names a password or a code in the open tab and a payment among the user's steps.
- `replyCheckInstructions` in `reply-check.ts` passes a `Needs:` line that names one step to finish in the browser tab the agent left open.
- `browser_keep_secret` (`browser-tools.ts`) takes a `selector` and a `name` that matches a shell variable; protocol 65 carries it as the `keep-secret` browser request.
- `answerBrowserRequest` in `src/lib/chat/platform/agent/service.ts` reads the element through `BrowserPlatform.readText`, which `BrowserViews` runs as an agent turn with no masking, and `READ_PROGRAM` in `page-programs.ts` answers a field's value or an element's trimmed text, or `empty`, which the agent hears as "Reveal the value on the page first".
- `SecretsPlatform.keep(repository, name, value)` shares `keepValue` with the `secrets.keep` command: the name that already holds the value, or the first free one, sealed for the chat's repository, with `secrets:saved` emitted so every running session of the repository gets `$NAME`.
- The agent hears "Saved $NAME for owner/name, read from `selector`", never the value; the renderer and the chat never see it either.

## Consequences

- An errand that ends on a signed-in site ends with no step for the user; one that needs a password, a code or a payment ends with exactly that step, in a tab already on it.
- A key a page shows still reaches the agent through `browser_snapshot` before it is kept, as any page text does; hiding token shapes on a page, as 0330 hides personal data, is a follow-up.
- Filling the user's details stays their click (0329); the agent leaves those fields and says so.
- `browser_keep_secret` is deferred to tool search, as `browser_upload` is (0306), so most chats never load it.
- Enforced by `instructions.test.ts` (the errands line, the browser line, the secrets line), `browser-tools.test.ts` (the tool and its name rule), `protocol.test.ts` in the app (the `keep-secret` request), `views.test.ts` (a value, a text and an empty element), `service.test.ts` (the request reaches the browser and the keychain) and `register.test.ts` in secrets (`keep`).
