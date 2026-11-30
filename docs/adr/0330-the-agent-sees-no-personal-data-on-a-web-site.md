# 0330 - The agent sees no personal data on a web site

Status: accepted

## Context

People sign in to their bank in Malini's browser, or fill in a form for a third-party service, while an agent works in the same tabs.
Every browser tool answer goes to the model provider, so an email, a phone number or an address on the page left the Mac with it.
Simon asked for it: "We should always hide addresses, emails, stuff like that. It would be cool if Malini provided a browser that is obsessive about not disclosing this data by default."
What the user sees must stay as it is, so the page itself cannot change; only what the agent reads can.
A local dev server is the opposite case: it is the user's own app, usually on made-up data, and the agent needs to see it whole to check it.

## Decision

- Every agent method of `BrowserViews` in `apps/malini/src/lib/browser/platform/views.ts` runs through `agentTurn` or `hiddenTurn`, which take a `Hider` for the answer and mask the error message too, so no browser tool answers without masking.
- `hidePersonalData` in `personal-data.ts` replaces emails, phone numbers, Luhn-valid card numbers and mod-97-valid IBANs with markers such as `[email hidden]`, in plain text, JSON escapes and URL encoding, and the same marker again is a no-op.
- Before and after each turn, `personalFields` in `personal-page.ts` reads, in Malini's isolated world, the value of every field whose `autocomplete`, `type`, name, id, placeholder or label marks a name, an email, a phone, an address, a birthday, an ID, a card, a username or a password, in open shadow roots and child frames; the tab keeps up to 500, so the address after a GET submit stays masked.
- The values saved for autofill, from `Autofill.savedDetailValues()`, are masked as `[your details hidden]` on every page, local or not, switch on or off; values under 4 characters are never matched.
- A screenshot gets a gray box over each match: `personalBoxes` measures fields and `Range.getClientRects()` of matching text in the isolated world, through iframes up to 6 deep, boxes an iframe it cannot reach whole, and `paintBoxes` paints them into the bitmap in the main process at the image's device scale, for the view, the full page and one element, before the file is saved.
- When the page does not answer that measurement within 2 s, `browser_screenshot` fails with `UNMEASURED` and saves nothing.
- `hidesByDefault` turns masking on for every web origin and off for `localhost`, `*.localhost`, `.local`, `.lan`, `.internal`, `.home.arpa`, `.test`, single-label hosts, private and link-local IPs and `malini-worktree:` files.
- The toolbar's eye button in `BrowserPanel.svelte`, **Hide personal data from agents**, flips it for the page's origin through `browser.hides-personal-data` and `browser.set-hides-personal-data`, stored in the new `browser_site_choices (site, choice, value)` table with choice `hides-personal-data`, read through `siteChoice` in `site-choices.ts`.
- The agent hears it in two places: a line in `packages/agent-bridge/src/claude/instructions.ts` says hidden values are the user's choice and must not be worked around, and a screenshot answer with boxes says "Gray boxes cover the personal data on it, hidden by the user's choice."

## Consequences

- A page with personal data reaches the agent masked by default, and the user decides per site when the agent needs to see it.
- `browser_site_choices` is generic per-origin storage: the next per-site browser switch adds a choice name instead of a table, and dark pages keep theirs there as `dark-pages`.
- Masking matches text, so a script in `browser_evaluate` can still split, encode or compute a value past it, a canvas or an image that draws the text shows it, and a closed shadow root or a CSS-transformed iframe can sit outside the boxes; the `ponytail:` comments in `views.ts` name the evaluate and full-page ceilings.
- A page pick, which the user starts, is masked too, since ADR 0331 sends it to the agent through the chat.
- Every screenshot on a masked page costs one more isolated-world read per frame, and a page that does not answer gets no screenshot instead of an unmasked one.
- `personal-data.test.ts` fails when a pattern, a saved value or a local-address rule stops matching, or when prose such as dates, versions, prices and IPs gets masked.
- `personal-page.test.ts` fails when a box lands off its device pixels or past the image.
- `site-choices.test.ts` and `migrations.test.ts` fail when the choice stops surviving a restart or the table goes missing.
- `agentTurn` and `hiddenTurn` take the `Hider` as a required argument, so `pnpm check` fails when a call leaves it out; a new method that calls `inTurn` or `guarded` directly is caught only in review.
- `tests/e2e/browser-personal-data.spec.ts` fails when a web page's email, phone, address field or console line reaches the agent's snapshot, script result, console or screenshot, when a local address hides them, or when the switch stops showing them after a restart.
