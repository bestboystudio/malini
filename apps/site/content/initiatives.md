---
title: Initiatives
description: An initiative is an outcome and the dependencies it needs, each served by workstreams, in one nested checklist on its repository's page.
---

You start loads of workstreams a day.
None of them says what it is for.
An initiative does: one outcome, and what has to happen first.

## What an initiative is

An initiative is an outcome, such as "Launch the new pricing".
It has dependencies, in the order you put them: what has to happen for the outcome to happen.
A dependency has zero or more workstreams linked to it.

An initiative belongs to the repository whose page you name it on.
A launch that needs work in `grip` and `platform` gets an initiative on each page.

Raw ideas still go on a repository's [scratchpad](/malini/docs/workstreams.md#the-sidebar).
An initiative is for an outcome you already know you want.

## The checklist

A repository's page opens on its plan: one checklist, with only that repository's initiatives.
Click the repository in the sidebar to get there.

Outcomes are the rows, their dependencies are nested under them, and the list is in the order you made.
Type in **Name an outcome** at the bottom and press Return to add an outcome.
The field stays, so you can type the next one right away.

The list edits like text.

- Return on a row adds a row after it, and Return on an outcome with dependencies adds one more dependency.
- Tab nests the row you type under the outcome above it, and Shift+Tab lifts a dependency out as an outcome.
- Backspace on an empty row deletes it.
- ↑ and ↓ move between rows, ⌥↑ and ⌥↓ move a row among its siblings, and ⌘Return ticks it.
- The grip at the left of a row drags it, and the other rows make way as in the sidebar: an outcome moves with its dependencies, and a dependency can move into another outcome.

Done rows sit above the top edge, under a fade.
Scroll up to read them.
The list draws only the rows on screen, so a plan of thousands of rows stays quick.

## Dependencies and when they are done

Add dependencies with the **+** on an initiative's row.
A dependency is done by one rule:

- With no linked workstream, you tick it by hand.
- With linked workstreams, it is done once every one of them has merged.
  Until then it shows the workstream that needs the most from you: waiting on you, failed, running, then idle.
- A workstream archived without a merge, or deleted, stops counting.
  When none is left, the tick is yours again.

A linked workstream that waits on you shows its last `Needs:` line.
Malini reads each workstream's state live, the way a chat's **Workstreams** card does, so a merge shows as soon as it lands.

An initiative is finished once all of its dependencies are done, and ticking it done ticks them all.
Tick the box beside an initiative to finish it yourself, and tick it again to undo it.
An initiative with some dependencies done shows a dash, and one finished by merges alone shows a box no tick undoes.
A tick waits a moment, so a second click takes it back, and then the row glides up into the done rows above the top edge.
A finished row dims, its box fills, and a thin line crosses its words.

## Share internally

A plan lives on your Mac until you turn on **Share internally**, in the repository page's top bar or the [Plan widget](/malini/docs/widgets.md#the-plan-widget).
Hover it to see where the plan goes and who sees it.
Once it is shared, the top bar shows the people who edited the plan beside the switch.
Sharing is per repository and off until you turn it on.

A shared plan never goes into the repository itself.
It goes to a private repository of its own, named after it with `-malini-plan`, such as `acme/web-malini-plan`, whether `acme/web` is public or private.
So a private repository that turns public later takes no plan with it.

- Turning sharing on makes the plan repository when it is not there yet.
  In a repository of another person's account, only they can make it, so Malini asks them for you.
- The plan is one file, `plan.json`, on `main`.
  Each change is a commit that names it, such as `Rename Launch`, so the plan's history is the repository's history.
- Malini fetches, merges and pushes the file with git.
  Two people who edit different fields both keep their edit, and a deleted row stays deleted.
  Anyone can edit the file by hand, and Malini drops what it cannot read.
- When a linked workstream's pull request merges, Malini ticks its dependency.
- The tick on an initiative goes in the file too.

Only collaborators of the code repository see the plan.
When you can manage the plan repository, Malini keeps its people in step with the code repository: it invites new collaborators with the access they have there, removes people who left, and cancels invitations they no longer need.
It checks at most every 10 minutes while sharing is on.
Malini checks that the plan repository is still private before each sync, and turns sharing off once it is public or gone.

Malini syncs every 30 seconds while the plan is on screen, and after each edit.
A change someone else pushed shows as a line at the bottom of the window, such as who closed which initiative or dependency.
The scratchpad stays on your Mac.

Turning sharing off stops it, and the plan repository keeps its file and history.

### Ask the owner

When only the owner can make the plan repository, turning sharing on asks their Malini instead, and the switch reads **Asked** and their login, such as **Asked casey**.
The ask is a hidden git ref in the code repository, `refs/malini/plan-requests/<your login>`, which names who asked and holds no plan.
No clone, branch list or pull request shows it.

The owner's Malini looks for asks at launch, every 10 minutes and each time its window loads, in every GitHub repository it lists whose plan is not shared.
When they are an admin of that repository, a toast says who wants to share the plan and who would see it, with **Share** and **Not now**.

- **Share** turns sharing on, invites you, deletes the ask and puts the Plan widget first on their board.
- **Not now** keeps the toast away, and a dot beside their switch stays until they share.

Your Malini then accepts the invitation to that one plan repository by itself, turns sharing on and tells you the owner said yes.
It accepts no other invitation.
Turning your switch off while you wait takes the ask back.
The owner sees nothing until they run Malini.

## Start workstream

The send button on a dependency, **Start workstream**, starts a workstream for it in the background, in the initiative's repository, and links it.
The first prompt is the dependency, with the initiative's name, so the agent knows what the work is for.
Nothing opens, so you can start the next one right away.

## Edit

Click a title to edit it in place: leaving the row saves, and Escape leaves it.
Deleting an initiative deletes its dependencies and their links, and keeps the workstreams.

## Where it lives

Initiatives live in Malini's database on this Mac, each under its repository's full name.
Until you turn on **Share internally**, they are not in git, they do not sync, and nothing about them leaves the Mac.
