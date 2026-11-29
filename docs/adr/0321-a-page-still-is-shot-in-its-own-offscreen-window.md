# 0321 - A page still is shot in its own offscreen window

Status: accepted

## Context

0224 shot each page still in a hidden `WebContentsView` on the main window.
After 0319 shipped, the renderer error log on Simon's Mac held 32 composer focus losses, 31 of them `window_to_still`, each 5 to 14 ms after `still_added`.
With hardware acceleration on, the hidden view never painted: `captureFrame` polled for 3 s and gave up, no still was written, and `<appData>/page-stills` did not exist.
So every mount of a report shot its pages again, about every 5 s, and each shot took the composer's focus.
e2e never saw it, because the background window turns hardware acceleration off (0007) and software compositing paints hidden views.
A detached offscreen `WebContentsView` paints nothing, and an offscreen `BrowserWindow` joins `BrowserWindow.getAllWindows()`, which `getMainWindow`, `sendToWindows` and the `browser-window-created` listeners in `window.ts` read as the main window.

## Decision

- `shoot()` in `apps/malini/src/lib/browser/platform/page-stills.ts` makes a `BaseWindow` with `show: false` and `focusable: false` for each still, 1280 × 800.
- The page loads in a `WebContentsView` with `webPreferences.offscreen: true` on that window's `contentView`, on the default session as before, and the view's bounds set its 1280 × 800 viewport.
- After the capture, the page's `WebContents` closes and the window is destroyed.
- `pageStills` no longer takes the main window, so a still cannot reach it.
- A shot that paints nothing or fails to load writes an empty file in the still's place, and `still()` answers `null` for it, without a shot, until the page file is newer.
- `serveWorktreeFiles` answers a page with no still with `204 No Content` instead of `404`, so the `<img>` fails without a console error, and `MediaGallery.svelte` then shows the page's file icon in place of a broken image.
- The view changes `still_added`, `still_shot` and `still_removed` and `holds` stay, so 0319 still names a still that takes focus.
- This amends 0224 in where the still is shot; the rest of 0224 stands.

## Consequences

- Stills paint with hardware acceleration on and off, at 1x, so a report's tiles show their stills and a fresh still is read from disk instead of shot again.
- A page that hangs costs one 15 s shot, not one on every mount; a page that failed once under load stays without a still until it changes, as the `ponytail:` comment in `page-stills.ts` names.
- Nothing a still loads can take focus from the main window: the still's window is never shown, cannot become key, and holds no view of the main window.
- A `BaseWindow` is not a `BrowserWindow`, so `getAllWindows()`, `browser-window-created` and `activate` do not see it.
- Each still starts its own window and page, as each `WebContentsView` did before; a reused window would keep the app alive on Windows and Linux after the main window closes.
- `window_to_still` in the renderer error log and in Logdash should read zero for new entries; one that does not points at a still again.
- `page-stills.test.ts` fails when a still is shot outside a hidden, unfocusable window, in a view that is not offscreen, or is not closed after, and when a fresh still or a page that failed is shot again before its page changes.
- e2e still cannot see focus leave the window (0319), and its stills paint in software, so "variants preview as pictures, looping recordings and live HTML pages" in `tests/e2e/report-media.spec.ts` checks only that stills load.
