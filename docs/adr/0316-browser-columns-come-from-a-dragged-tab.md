# 0316 - Browser columns come from a dragged tab, signed in apart without profiles

Status: accepted

## Context

ADR 0312 shipped named browser profiles, a `profile` argument on every agent browser tool, and a deck that swapped the per-tab panels for one **Browsers** panel of columns.
The user rejected it: "UX should be working as before, many columns shouldnt be a default UX".
They asked that columns come only from "dragging a browser tab into right side of the browser panel container".
They also said "profiles are complex for users, they shouldnt be seeing them".
The browser "should always be using a default profile, and another column browser should be using its own profile inherited from a default one".
The separate cookie store per column still serves the first ask: one site signed in as several accounts at once.

## Decision

- Every browser tab is its own inspector panel again, `malini.browser.tab:<panel>`, as before 0312.
  The deck, **Side by side**, the profile menus, `browser.profiles` and the agent's `profile` argument are gone; the agent bridge protocol and `chat-<sessionId>` tab ids are as before 0312.
- A saved tab is `{ tabId, profile, panel }` in `malini.browser.tabs:v1:<workstreamId>`; a bare id, or an entry without `panel`, is its own panel in `default`.
- The inspector tab strip lets a workstream's own panels be dragged, with the panel id as `application/x-malini-inspector-panel` (`INSPECTOR_PANEL_DRAG_TYPE` in `$shared/extensions/inspector-panel`).
  `watchBrowserTabDragsHook` keeps the dragged browser panel in `browserDragStore`, and every page shows its snapshot while a drag runs, so the native view never covers the drop zone.
- `BrowserSplit.svelte` renders a panel's tabs as columns and, during a drag of another browser panel, a drop zone over its right half.
  A drop runs `splitBrowserTabs` (`src/lib/browser/domain/browser-split.ts`): the dragged panel's tabs join the end of the shown panel, and each one in `default` takes the lowest `column-<n>` its workstream does not use.
  A column's close button closes that tab; closing the panel tab closes every column.
- The same move works without a pointer: a tab's context menu, on a right-click, the ContextMenu key or Shift+F10, offers **Move beside** the shown browser page.
  The shell takes these items through `tabActions`, which `WorkstreamPage.svelte` fills from `browserTabActions` in the browser api, and a menu the keyboard opened returns focus to the tabs as it closes, inside the same key press, so the tab keeps its keys (0314).
- Column profiles keep 0312's partitions, `persist:malini-browser-profile-<name>`, and its `browser_profiles` table, which now records which profiles inherited.
  `browser.navigate` carries the tab's profile, and before a profile's first page `browserProfileInheritance` (`src/lib/browser/platform/profiles.ts`) copies every cookie of `default` into it once, through `copyCookies` in `electron-view.ts`.
- In a toolbar narrower than 24rem, **Pick an element** and **Open in your browser** hide, so the address keeps its room.

## Consequences

- A person sees one browser tab per page until they drag one beside another, and never sees a profile.
- A column starts signed in where the default was, then keeps its own sign-ins; a later sign-in in `default` does not reach it.
- Only cookies are copied, so a site that keeps its sign-in in local storage or IndexedDB starts signed out in a column.
- `column-<n>` names are shared by every workstream, so the first column of any workstream has the same sign-ins.
- Enforced by `browser-split.test.ts`, `profiles.test.ts`, `views.test.ts` and `browser-pages.storage.test.ts` in `src/lib/browser`, and `tests/e2e/browser-split.spec.ts`, where a dragged tab opens beside the shown page signed in as the default, a column signs in apart, its sign-in comes back after it closes, and Shift+F10 then **Move beside** splits from the keyboard.
