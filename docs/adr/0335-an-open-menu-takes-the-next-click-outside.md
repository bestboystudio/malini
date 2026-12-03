# 0335 - An open menu takes the next click outside

Status: accepted

## Context

`DropdownLayer`, the base of every dropdown, select and row menu, drew a backdrop only when its caller passed `backdrop`, and only `StatsReadout` did.
It closed on a `pointerdown` that its document listener saw outside the panel.
A press on the live browser page, on the window's drag region or inside an iframe never reaches the renderer's document, so the menu stayed open there.
A press that did reach the document closed the menu and also acted on what was under it, such as opening another workstream.
`Popover` and a pinned `HoverCard` had backdrops, but the live browser page still drew over them.
The user asked that "every context menu or dropdown we open should have backdrop behind it, otherwise i cant easily click outside to close it".

## Decision

- `DropdownLayer` draws a backdrop over the whole window by default.
  A submenu, `nested`, draws none, so its parent menu stays usable.
  `backdrop={false}` opts out where the text field under a popup must keep its clicks: the chip preview in `InlinePromptEditor` and the `AutomationPicker` while a slash query is typed.
- A press on a menu's own backdrop closes it, focus goes back to its trigger, and the press and its `contextmenu` do nothing else.
  A press on another overlay's backdrop is left to that overlay.
- The backdrops of `DropdownLayer`, `Popover` and a pinned `HoverCard` register with `overlaySurface({ anchored: true })`, so the browser panel shows the page's still while one is open and the press lands on the backdrop.
- `[data-overlay-backdrop]` is `no-drag` in `apps/malini/src/renderer/src/styles/base.css`, so a press over the title bar reaches it.
- When a press on the backdrop closes the menu, the backdrop stays until the menu's exit ends, so the `contextmenu` that follows a right-click press lands on it too.
  Any other close, such as a picked item or Escape, turns its pointer events off at once, so the next click reaches the window.

## Consequences

Closing a menu and then acting takes two clicks, as in macOS menus.
While a menu is open, a browser page shows as a still, and a video or animation in it seems to stop until the menu closes.
A second click in the 140 ms exit of a menu that a backdrop press closed does nothing.
A new popup that sits on a text field the user keeps typing in must pass `backdrop={false}`; nothing checks that.
`apps/malini/tests/e2e/menu-backdrop.spec.ts` checks that a row menu hides the live page, that a click on another row only closes the menu, and that a right-click outside the sidebar options opens no other menu; `report-media.spec.ts` right-clicks again right after **Copy path**.
