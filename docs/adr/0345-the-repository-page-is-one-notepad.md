# 0345 - The repository page is one notepad

Status: accepted

## Context

0268 gave a repository page a plan beside its scratchpad, 0299 made that plan type like a list, and 0344 made it one nested checklist of outcomes and dependencies, drawn again in a Plan widget on every board.
Simon, after the tick animation shipped: "we shipped a wrong user experience because we are giving someone an opinionated list of things and this is never what our product should be. It should be really just a notepad, like a rich text editor ... with better extensions, with like checkbox extension stuff like that. Because otherwise people are getting cooked and I think we should just get rid of the task list and make our rich text editing experience a lot better."
The scratchpad already is that editor, TipTap with headings, lists, quotes and code, and `@tiptap/extension-list` already ships the task list it lacked.
Of dropping the plan with its sharing or keeping **Share internally** on the notes, he picked "Drop the plan, keep sharing".
This supersedes 0344 and 0299, amends 0293 and 0294, and restores 0019's page.

## Decision

- The `initiatives` domain is deleted: its page half, the Plan widget, the 17 `initiatives.*` commands, the 3 `initiatives:*` events, `plan.json`, the `plan` widget origin and source kind, `widgets.pin-plan`, and `tests/e2e/initiatives.spec.ts`.
  A repository page is its scratchpad alone, one centered column under the repository bar, from `RepositoryPage.svelte`.
- The scratchpad gets `TaskList` and `TaskItem` with `nested: true` in `scratchpad-editor/scratchpad-extensions.ts`.
  `[] ` at the start of a line makes a task item, a click on the box ticks it, Tab nests it under the task above, and Shift+Tab lifts it out.
  ⌘↵ and the gutter button still move a paragraph, a heading with its section, a list item or a task item into a new workstream.
- **Share internally**, in the repository bar from `ScratchpadSyncSwitch.svelte`, shares the scratchpad.
  It keeps 0293's private repository, `<owner>/<name>-malini-plan`, made and kept in step by `gh` as before, and 0293's bare clone under `<appData>/plans/<owner>/<name>.git`.
  The file is the repository's `README.md`: the notes as CommonMark, `- [ ]` and `- [x]` for task items, two spaces per nesting level, so GitHub renders them on the repository's front page.
  `scratchpad/platform/scratchpad-markdown.ts` turns the stored TipTap JSON into that text and back.
- A sync merges line by line with `git merge-file --union`: the README at `scratchpad_syncs.synced_commit` is the base, `origin/main` is theirs, the database is ours.
  A clash keeps both versions, so nothing is lost, and the local document is replaced only when the merged text differs from its own.
  Malini pulls every 30 s while the page is open and every 10 min in the background, and pushes after each save.
- 0294's ask stays, as `refs/malini/plan-requests/<login>`.
  The toast reads "<login> wants to share a scratchpad. Only collaborators of <repository> see it", and **Share** turns sharing on and opens the repository page, since there is no widget to pin.
- The commands are `scratchpad.sync-state`, `scratchpad.set-sync`, `scratchpad.sync`, which returns the notes after the sync, `scratchpad.share-requests` and `scratchpad.dismiss-share-request`.
  The events are `scratchpad:synced`, with the repository and the GitHub logins of the teammates who edited there, `scratchpad:share-requested` and `scratchpad:share-accepted`.
- The migration renames `initiative_syncs` to `scratchpad_syncs` and `initiative_share_requests` to `scratchpad_share_requests`, so every share stays on.
  It appends each repository's plan rows to its scratchpad as a checkbox list, outcomes with their dependencies nested and ticks kept, then drops `initiatives`, `initiative_dependencies` and `initiative_dependency_workstreams`, and removes the `plan` widget placements.

## Consequences

- A repository page gives no shape to the work: whoever wants a checklist types one, and whoever wants prose writes it.
- No row knows which workstream serves it, so no tick lands on a merge; a merge is a line someone types.
- A plan from before this change reads on as a checklist in the notes, and a `plan.json` left in a plan repository stays as history, read by nothing.
- A shared README merges by line, so two people who edit the same line both keep their words, side by side, until one of them tidies.
  A blank paragraph has no line in CommonMark, so a teammate's edit normalizes the blank lines of the local document.
- Enforced by `pnpm check` on the contract and the generated event reference, `src/lib/scratchpad/platform/*.test.ts` on real SQLite and bare git with a fake `gh`, `src/main/db/migrations.test.ts` for the plan rows that become a checklist, and `tests/e2e/scratchpad.spec.ts`, where the built app types a checkbox list, nests it with Tab, shares it as the README and reads a teammate's edit back.
