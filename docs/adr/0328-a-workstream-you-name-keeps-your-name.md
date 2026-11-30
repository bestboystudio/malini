# 0328 - A workstream you name keeps your name

Status: accepted

## Context

A user wrote: "I cannot rename my workstreams... I want to rename the workstream to 'Buffer application', but it is named by the first prompt I gave it."
ADR 0187 says a name you gave is never replaced, but Malini had no way to give one, and `ChatNamer` tells a placeholder from a name only by its text.
That text test cannot see whose name it is: a name you type that looks like **New workstream**, or that equals the name the namer gave from the message, would be replaced when the reply comes.
The rename must not touch the branch or the checkout folder, which hold `malini/<id>` and the id.

## Decision

- Double-click a workstream's name in the sidebar, or pick **Rename** in its row menu, and `WorkstreamNameField.svelte` in `src/lib/app/presentation/` takes the name's place with the name selected.
  **Enter** or blur saves, **Escape** or a blank name keeps the old one, and focus goes back to the row after a key.
- `renameWorkstreamCommand` in `$shared/repositories/application/commands/` sends `repositories.rename-workstream` with `{ workstreamId, name }`, declared in `src/contract/commands.ts`.
- The handler in `src/lib/shared/repositories/platform/register.ts` trims the name and turns control characters into spaces with `typedWorkstreamName`, refuses a blank one or one past 80 characters, saves it with `renameWorkstreamByUser` and emits `repositories:workstream-renamed`.
  A name taken in the repository gets ` 2`, as every workstream name does.
- A migration in `src/main/db/migrations.ts` adds `workstreams.named_by_user`, 0 or 1, and `renameWorkstreamByUser` sets it.
- `ChatNamer` in `src/lib/chat/platform/agent/naming.ts` names no workstream with `named_by_user` set, from the message, the reply or `workstreams_create`, checked again in `#renameWorkstream` right before it writes.
  Chats keep their naming.
- Only the name changes: the branch, the checkout folder and the id stay.

## Consequences

- Once you name a workstream, only you rename it, even to **New workstream**.
- The flag stays through archive and restore, since archiving keeps the row.
- The sidebar row is the only place that renames; the top bar shows no workstream name.
- Enforced by `workstreams.test.ts` ("renames a workstream to the name you type, marks it yours…"), `naming.test.ts` ("never renames a workstream you named…"), `workstream-names.test.ts` (`typedWorkstreamName`), `tests/e2e/workstream-rename.spec.ts`, which renames by double-click and by the menu, cancels with **Escape**, reloads and names a later chat, and `tests/e2e/workstream-context-menu.spec.ts`, which pins the menu's items.
