# 0329 - The browser fills your details when you pick it

Status: accepted

## Context

Simon asked for forms that fill themselves, as in his default browser: "When I apply for a job I want all my data filled in."
He also set the limit: "Malini may get access to information it should not have. Forms may contain sensitive data."
Malini's browser runs pages next to an agent that reads them, so a value Malini puts in a page is a value the agent can read, and a value Malini learns from a page is a value it now keeps.
Chrome's model fits both asks: you keep your details in settings, the browser offers them in a field and fills only when you pick it, and it asks before it saves what you submit.
Passwords and payment cards need their own vault, sync and unlock, and stay out of this decision.

## Decision

- Malini keeps one profile of 16 fields, `AUTOFILL_FIELDS` in `apps/malini/src/contract/autofill.ts`: full, first and last name, email, phone, company, job title, two address lines, city, region, postal code, country, website, LinkedIn and GitHub, each at most 200 characters.
- Settings, Autofill edits it; `browser.save-autofill-details` seals it as one JSON row in `browser_autofill` with the `safeStorage` sealer the secrets use, and a locked keychain refuses the save as `keychain-locked`.
- Only the main process holds the values: `Autofill` in `apps/malini/src/lib/browser/platform/autofill.ts`.
- The page side is `apps/malini/src/preload/page/autofill.ts`, in the shared page preload that dark pages registers, so it runs in Electron's isolated world in the main frame only.
- `fieldKind` in `apps/malini/src/preload/page/autofill-fields.ts` reads a field's `autocomplete` token first, then its labels, name, id and placeholder; a password, `cc-*`, `one-time-code` or a field whose words name a password, code, card or ID is never a kind.
- A trusted click or ArrowDown in an empty recognized field shows a **Fill in my details** suggestion under it, in a closed shadow root styled from `PAGE_PALETTE`, naming the fields it fills and none of their values.
- An IntersectionObserver v2 keeps the suggestion disabled until it has been visible for 100 ms, so a page cannot cover it and trick a click.
- Picking it, with a click, Enter or the page menu's **Fill In My Details**, asks main for the values over `malini:autofill-fill`; main answers only the main frame, never while an agent acts on the tab.
- The page sets each empty, visible and enabled field of that form with the native setter of the isolated world and dispatches `input` and `change`, so a React-style controlled input takes the value.
- On a `submit` of an https page that is not local, an IP or an intranet name, the page sends main the recognized fields you typed in with trusted input, unless the form holds a password or another sensitive field.
- Main keeps those values in memory for that page only when they differ from the saved ones, the site is not in `browser_autofill_never_sites` and no agent worked on the document since it loaded.
- It emits `browser:autofill-offered` with the tab and an offer id only, kept out of the event log, and the renderer reads the masked values through `browser.autofill-offer`.
- A bar above the page asks **Save these details?** with **Save**, **Not now** and **Never on this site**; `browser.answer-autofill-offer` drops the offer on every answer, Save merges the values into the saved ones, and Never adds the site, which Settings, Autofill lists with **Ask again**.
- `BrowserViews` gets `personalValues: () => autofill.savedDetailValues()`, so 0330 hides the saved details from the agent on every page.

## Consequences

- A job form fills in one pick, and the details you type on a new form become one Save away.
- A page never reads a saved value before you pick the suggestion, and an agent can neither fill nor teach the details, nor read them in a snapshot, a screenshot or a script result.
- A form inside an iframe, a form sent without a `submit` event and a field the classifier does not know get no help.
- Passwords and cards remain out of scope; adding them is a new decision with its own vault.
- `autofill-fields.test.ts` fails when a sensitive field gets a kind, `autofill.test.ts` when a value is stored unsealed, offered for an http, local or intranet page or kept after Not now, and `tests/e2e/browser-autofill.spec.ts` when a token form, a labels-only form or a controlled input is not filled, Save does not store, Not now stores, or a password field is offered or captured.
