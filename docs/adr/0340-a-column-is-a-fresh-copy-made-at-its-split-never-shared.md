# 0340 - A column is a fresh copy made at its split, never shared

Status: accepted

## Context

ADR 0318 named a column's cookie store `column-<n>`, the lowest number its workstream did not use, and copied the default's cookies into it once, the first time that name was ever used.
Every workstream's first column was the same `column-1`, and a name closed and split again kept the cookies it had.
The user signed out in one column and saw another one sign out with it: "they should have isolated contexts", a column "should inherit a context from the parent", as "a context clone, not a reference".
The drop zone was a tint over the right half of the shown page, toolbar included, which proposed nothing: the user expected to "drag a browser tab on the right of another browser page and have the split view be proposed".
A reload of a page whose tab closed while it settled threw `Object has been destroyed` and toasted an error for a page that was gone anyway.

## Decision

- `splitBrowserTabs` (`src/lib/browser/domain/browser-split.ts`) takes a `freshProfile` maker, and `splitBrowserPanelCommand` gives each tab that leaves `default` the name `column-` and 24 hex digits of a random UUID.
  No two splits share a name, so `browserProfileInheritance` copies the default's cookies for every split, at the moment of the split, and nothing ever writes into another column's store.
- `isColumnProfile` knows only that scheme.
  A `column-<n>` from before 0340 keeps its store and its sign-ins, shared as it was, until its tab closes.
- `closeBrowserTabCommand` calls `browser.forget-profile` when the last tab of a column profile closes; main clears its partition with `session.clearData()` and deletes its `browser_profiles` row (`forgetBrowserProfile` in `src/lib/browser/platform/profiles.ts`).
  The default and a `column-<n>` from before are never cleared.
- `BrowserSplit.svelte` shows the split while a browser tab is dragged over the right half of the shown page: the columns take the split layout, and a dashed ghost column, titled with the arriving page, stands where it will land.
- `settled` in `src/lib/browser/platform/automation.ts` stops when the page is destroyed, and `settledPage` in `views.ts` answers an empty page for it, so a reload, a back or a forward whose tab closed ends quietly.

## Consequences

- A column starts where the default was signed in and never shares a store with any other column, in any workstream, before or after a restart.
- A column's cookies are a copy of cookies, not of an account: a site that ends its session on the server at sign-out ends it for every tab that held the same session.
  The user signs in again in the column that stays.
- A closed column's sign-ins are gone; the next split copies the default again.
  Each partition folder stays on disk, emptied, since Electron has no way to delete a session.
- Only cookies are copied, as in 0318.
- Enforced by `browser-split.test.ts`, `profiles.test.ts` and `views.test.ts` in `src/lib/browser`, and `tests/e2e/browser-split.spec.ts`, where the drag previews the split, a logout in a column leaves the default signed in, a split after a close is signed in as the default again, and a column of another workstream signs out alone (amends 0318).
