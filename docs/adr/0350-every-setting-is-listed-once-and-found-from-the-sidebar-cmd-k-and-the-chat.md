# 0350 - Every setting is listed once, and found from the sidebar, ⌘K and the chat

Status: accepted

## Context

Malini's settings sit in four Settings sections, Accounts, Agents, Look & sound and This Mac, and on four pages of their own, Tools, Automations, Brain and Profile.
A row's name rarely matches what a user calls it: "dark mode" is **Theme**, "sleep" is **Keep working with the lid closed**, "telemetry" is **Share usage stats**, "stop asking about the browser" is **Browser autopilot** (0349).
The user, after 0347 and 0349 added two more rows: "our settings should also be browsable. and make it good, make it forgive a lot of sloppiness by user. 1. search in settings, top of the sidebar 2. possibility to cmd+k into settings 3. allow user to just ask in chat and have agent suggest a setting of their interest".
Each row is its own component, so nothing in the app knew the whole list, and the agent knew only the two settings its instructions named.

## Decision

- `SETTINGS_CATALOG` in `src/contract/settings-catalog.ts` lists every setting once: an id, the title its row renders, one line, its place, the words people use for it, and, where Malini stores one, its key and default.
  `SETTING_PLACES` names each place and its path, Settings → Agents or Tools, and whether it is a Settings section.
  The contract holds it because the renderer, the main process and the docs read it, and the domain rules let neither import the other.
- `searchSettings` in `src/lib/app/domain/settings-search.ts` is the one ranking, pure and tested: it normalizes the query, drops the filler of a question (how, do, i, turn, off, ...), and scores each word against the title, terms, line and place of every entry, weighted title over terms over line.
  A word matches a token exact, as a prefix, inside it, as its stem, within one edit for four or five letters and two for six or more, by Damerau-Levenshtein, within those edits of the token's prefix for five letters or more, or as a subsequence.
  Entries that match every word rank first, then the most words matched, then the score, in catalog order.
- The Settings modal has a `Search settings` combobox under its heading, at the top of the sidebar; its results are a listbox that **↑**, **↓**, **↵** and the pointer drive, **Esc** clears the box before it closes the modal, and no result says "Nothing called ...".
- ⌘K lists the top five matches under **Settings**, after **Commands** and **Your repositories**, as `kind: 'setting'` entries of `commandCenterGroups`, with the setting's path beside its title.
- A setting opens through one link, `#/settings?setting=<id>`, from `settingLink`; `settingHref` in `routes-hrefs.ts` makes the same from a section's href.
  `openSettingsOverPage` reads `?setting=`, picks the section from the catalog's place, and keeps the id as `PageState.setting`; a setting on its own page sends the user to that page instead.
  `SettingsModal` scrolls the row whose heading, or Well, carries the entry's title into view and rings it for 1.8 seconds, then forgets the id when the next section link clears it.
- `MarkdownText` routes an `#/...` link in the chat through the hash router, where every other link opens outside.
- `settings_list` is a pre-approved `malini` tool that returns the catalog with each entry's path, line, terms, value (the stored value or its default) and link; the instructions tell the agent to call it when the user asks where a setting is or how Malini could behave differently, match sloppy words itself, and answer with the path and the link.
  `settings_set` stays the only write, for browser autopilot (0349).

## Consequences

- A new setting is one entry in the catalog, and the search, ⌘K, the agent and the spotlight know it; a row whose title drifts from its entry loses its spotlight, which `settings-catalog.test.ts` cannot see, so the e2e opens two rows by link.
- The catalog's terms are the search's vocabulary: a query nobody finds is fixed by a term, never by code.
- The agent sees every setting's current value, read-only, so it can say what is on before it points.
- Enforced by `settings-catalog.test.ts` (one id each, a place each, path and link), `settings-search.test.ts` (typos, synonyms, questions, ranking, the limit), `command-center.test.ts` (the Settings group and its place), `instructions.test.ts` (the Settings line), `protocol.test.ts`, `browser-tools.test.ts` and `session.test.ts` (the tool and its pre-approval), `service.test.ts` (the list, its values and the log) and `tests/e2e/settings.spec.ts` ("Settings are found from the search at the top, from ⌘K and from a link the agent gives, however sloppy the words").
