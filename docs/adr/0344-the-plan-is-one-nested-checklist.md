# 0344 - The plan is one nested checklist

Status: superseded by 0345

## Context

0268 put a repository's plan on a day rail: one row per day from today through the week after next, outcomes under their day, **Earlier** and **No date** around them, and the Plan widget drew the next outcome, the next three or the days by its size.
0269 hung a note on every outcome and dependency in the pane beside the plan, and 0299 gave outcomes a tick and made the rail type like a list.
Simon: "our planning in the repository page is by date and it's quite weird ... this is definitely not the default experience we should have. We should have default experience of text editing with checklists that can be nested and dragged and reordered and sorted by completed ... the list will be very big, so it should be virtualized, but the completed items should be above the top edge ... which we should have gradient, so it gently fades out ... we should drastically simplify our current experience ... This applies to our widgets too."
Of three prototypes, bare, with workstream state, and with a day chip, he picked the bare one, and asked that a tick "patiently check and only then move it upwards with animation", with checkboxes "more squared and sexy, following similar feel as our switch".
This supersedes 0268's rail and 0269, and amends 0299.

## Decision

- The order you see is the order you made.
  `initiatives` gets a `position` column, filled once from the old rail order, and `initiative_dependencies` keeps its own.
  `initiatives.create` and `initiatives.add-dependency` take `after`, the id of the row the new one goes behind; without it the row goes last.
  `initiatives.move` takes an `index` among the repository's outcomes, `initiatives.move-dependency` an `index` and the outcome that takes the step, `initiatives.indent` nests an outcome with no dependencies under the outcome before it, and `initiatives.outdent` lifts a dependency out as the outcome behind its parent.
- A tick moves the row behind the last done row of its level, and an untick puts it first among the open ones, in `platform/initiatives.repository.ts`.
  An outcome's `done` settles from its steps: all steps done ticks it, a reopened step reopens it, and ticking an outcome ticks every step.
- `plan.json` lists outcomes and dependencies in that order.
  `mergeById` keeps the local order when the remote order still equals the base, so a reorder on one Mac is not undone by another Mac that changed nothing.
- `dueOn` and `note` stay in the tables and in `plan.json`, read, written and merged as before, so a plan from an older Malini loses nothing.
  Nothing shows or edits them; the pane beside the plan is the scratchpad alone.
- The renderer sorts done first as a view, never in the data: `checklistRows` in `domain/checklist.ts` puts done outcomes first, each outcome's done steps first under it, and keeps `position` order inside each block.
  The fold is the first open outcome.
- `Checklist.svelte` renders one list for the page and the widget.
  Rows are a fixed height, 32 px on the page and 28 px in the widget, placed by `translateY(index * height)`, and only the rows in view, eight more above and below, and the rows mid-motion exist in the DOM.
  A mask fades the top 48 px, 32 px in the widget.
  The list opens scrolled so the done block sits above the top edge with its last row under the fade, and when the done block grows the scroll grows with it, so the open rows stay still and the ticked row glides up under the fade.
- A tick waits 700 ms in a brand-blue state, `Check.svelte`, before `initiatives.update` or `initiatives.update-dependency` runs, and a second click in that time cancels it.
  An untick, and any tick under reduced motion, runs at once, and so does a tick still waiting when the list unmounts or the page unloads.
  A row whose index changed glides 320 ms; a row that appears or leaves does not.
- Return adds a row after the current one: a sibling, or the last dependency when the outcome has dependencies.
  Tab nests the row under the outcome above, Shift+Tab lifts it out, Backspace on an empty row deletes it, ↑ and ↓ move between rows, ⌥↑ and ⌥↓ move a row among its siblings, ⌘Return ticks it, and Escape leaves.
  The grip drags an outcome with its dependencies to another place among the outcomes, or a dependency into any open outcome, on the sidebar's `$shared/shell/reorder`: the other rows make way as the row moves, it settles into its gap on release, Escape puts it back, and nothing lands in the done block.
  A dependency indents 16 px, the sidebar's step from a repository to its workstreams.
- The Plan widget shows the same list at every size, and its title still opens the page.
  The day rail, its notes pane, the progress ring, the row menu and the size-specific widget layouts are deleted, with `planOrder`, `rail`, `noteTarget` and their tests.

## Consequences

- Planning is typing: a new outcome is Return, a dependency is Tab, done is one click, order is a drag.
  The done history stays one scroll up, under the fade, and a plan of thousands of rows costs the DOM a screen of them.
- A tick is not instant: it waits 700 ms, which is also the time to take it back.
- Dates and notes are kept but unseen; an outcome dated on another Mac shows no day here, and a note written before this change waits in the database.
- A plan file from before this change reads as before, and a Malini from before this change reads a file from after it, since the order is the array order it always wrote.
- Enforced by `src/lib/initiatives/domain/checklist.test.ts` (the view order, the fold, the draft positions and where a drop can land), `src/lib/initiatives/platform/register.test.ts` (`after`, `move`, `move-dependency`, `indent`, `outdent`, and the tick that moves a row and settles its outcome), `src/lib/initiatives/platform/plan-file.test.ts` and `plan-sync.test.ts` (order in the file and across two Malinis), `src/main/db/migrations.test.ts` (the `position` backfill), and `tests/e2e/initiatives.spec.ts`, where the built app types outcomes with Return, nests with Tab, ticks and waits for the box, deletes with Backspace, moves with ⌥↓, drags with the grip and sees the same list in the Plan widget.
