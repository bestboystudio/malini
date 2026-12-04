# 0346 - The repository hover card is its scratchpad

Status: accepted

## Context

0288 took **Notes** out of the inspector and left the scratchpad on the repository page alone, since Simon said "I don't think I'll ever click on notes".
Since then the sidebar row of a repository carried a note glyph with the number of ideas on its scratchpad, and its hover card listed the first five of them, read-only.
Simon: "this save icon with 2 is confusing", and "i guess we should get rid of it, and in hovercard just render a mini editable notepad quickly".
A hover card closed as soon as the pointer left it, closed when any other overlay opened, and closed on every Escape, so nothing in it could be typed into.
This amends 0288.

## Decision

- The sidebar row shows no idea count.
  `ScratchpadIdeasCount`, `ScratchpadIdeasPreview`, `ideasLabel` and `scratchpadIdeas` are deleted.
- The repository's hover card in `Sidebar.svelte` renders `Scratchpad` with `compact`, the same component and the same `scratchpadsAggregate` as the repository page, so a line typed in the card shows on the page at once and the other way round.
  `compact` on `ScratchpadEditor` trims the page's rhythm to the card, drops the bottom padding and never takes focus on mount, so hovering a row steals no focus.
  The card is 384 pixels wide, scrolls past 360 pixels of notes, and keeps a 28 pixel gutter with **Move into a new workstream** in 32 pixels of left padding.
- Both editors report the spot they show: the caret's position on every selection change while focused, and the position at the middle of the visible notes when a scroll of their scroll container ends.
  `scratchpadSpotsStore` keeps the last spot per repository, and `scratchpad.spots` in `settings` keeps the last 200 as `[[repository, position], …]`, read once through `app.list-settings` by `loadScratchpadSpotsCommand` before an editor mounts and written through `app.set-setting` by `rememberScratchpadSpotCommand` on every change, the way the media panel keeps its place.
  An editor that mounts with a spot scrolls that spot's block to the middle on the next frame, since the hover card's portal moves its layer into the body after the editor mounts, and that move resets the scroll.
  So the card opens where the page was last read or edited, and the page opens where the card was, also after a restart.
- hyper-ui's `HoverCard` pins itself while an `input`, a `textarea` or a contenteditable inside it holds focus, so the pointer may leave and the backdrop of 0335 takes the next click outside.
  Focus leaving the card to anything outside it closes it.
  While the card holds focus, an exclusive overlay that opens does not close it, and a press on that overlay's layer does not either, so the editor's slash menu works.
  ProseMirror marks every Escape as handled, so the card cannot tell a consumed Escape by `defaultPrevented`; instead the editor stops the propagation of an Escape that closed its slash menu, and any other Escape reaches the card and closes it.
  Escape returns focus to the trigger's `data-hovercard-focus` control when it has one, the row's link, and otherwise to the trigger's first control.

## Consequences

An idea is written from any chat without leaving it, and the sidebar row is only its name, its clock count and the new workstream button.
A hover card that holds a text field now stays until Escape, a click outside or focus leaving it, as a pinned card does.
`apps/malini/tests/e2e/scratchpad.spec.ts` checks that the card edits the same scratchpad as the page, that its slash menu opens and closes without closing the card, that Escape then closes it and returns focus to the row's link, and that the card opens at the line last used on the page and the page at the line last used in the card.
A spot survives a restart, and `scratchpad.spec.ts` relaunches on the same profile to check it; a repository that drops out of the 200 kept opens at the top.
A popup inside a hover card that wants to keep an Escape must stop its propagation itself; nothing checks that.
