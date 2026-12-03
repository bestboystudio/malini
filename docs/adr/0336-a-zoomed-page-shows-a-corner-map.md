# 0336 - A zoomed page shows a corner map

Status: accepted

## Context

A browser page zooms with a trackpad pinch up to 3x, and then shows only a part of itself.
The user asked for "on-demand minimap in eg. top right corner showing where my viewport sits in rest of the window", and picked the corner map prototype.
The page is a native `WebContentsView`, so the renderer cannot draw over it.
The shared page preload in `apps/malini/src/preload/page/` runs only on `http` and `https` pages, but agents also open worktree pages on `malini-worktree://`.
A sandboxed preload cannot `require` a chunk, and electron-vite's `isolatedEntries` crashes when stdout is not a terminal.

## Decision

- `followMinimap` in `apps/malini/src/lib/browser/platform/minimap.ts` gives each browser view a second `WebContentsView` above it, made only once its page zooms.
  It loads a `data:` page with a clear background and a 10 px radius, 124 px wide and 10 px in from the page's top right corner.
- The map shows while the page scale is above 1, stays while hovered or dragged, and fades out 1.5 s after the last change.
- Its picture is tiles of `page.capturePage()`: one at scale 1 once the page is still, and zoomed patches 250 ms after the view stops, each placed at the visual viewport in document pixels.
  It keeps the newest 24, and a navigation or a new page width clears them.
- One preload, `out/preload/minimap.js`, from `apps/malini/src/preload/minimap/`, runs in both places.
  With `--malini-page-map` in its arguments it draws the map; otherwise, in the top frame, it reports `visualViewport` on `malini:page-viewport` and moves the view on `malini:minimap-pan` and `malini:minimap-wheel`.
- `prepareMinimap` registers it on every browser session with `registerPreloadScript` and no `matches`, so it also runs on worktree pages.
  The main process takes a viewport report only from a top frame and checks every number.
- Drag and wheel move the visual viewport with a hidden probe element and `scrollIntoView`, since a synthetic wheel does not pan it.
  **Reset** and a double-click set the visual zoom limits to 1 and back to 3.
- Its channels and types live in `apps/malini/src/contract/minimap.ts`, apart from `$contract/browser`, so each preload builds as one bundle with no shared chunk.
- A focus on the map view gives the focus back to the page, so the focus tracker does not count it as a theft.

## Consequences

Agent prototypes on worktree pages get the map too.
Each zoomed tab adds one small renderer process, made on its first zoom and closed with its page.
The map is a picture taken while you move, so a page that changes keeps its old look in the map until the next capture.
A preload that imports code shared with another preload makes a chunk, and both then fail in the sandbox.
`tests/e2e/browser-pinch-zoom.spec.ts` and the dark page specs fail when that happens, and the pinch spec also checks the map's place, drag, wheel, fade and **Reset**.
