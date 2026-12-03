# 0334 - Media is an inspector panel that lists the `.context` folder

Status: accepted

## Context

0229 made **Media** a gutter action that opened `MediaGallery.svelte`, a modal grid of the files under `.context`, and 0264 sent its pictures and recordings to the chat's gallery.
The user found it "quite confusing", "because it's like a tab in our sidebar, but then it opens the pop-up", and said "it should probably be in the sidebar".
Of three prototypes in the inspector, a grid, a list and a viewer, the user chose the list.
The gutter's file count lived on `InspectorPanelAction`, and Media was the only action that had one.

## Decision

- `MediaGallery.svelte` is renamed `MediaPanel.svelte` and is no longer a modal.
  It fills an inspector panel: the filter tabs of 0229 with the `.context` label, then one row per file, newest first.
  A row shows a 72 px thumbnail, the subfolder and the name, then the kind, the length of a recording or a sound, and the age, which updates every minute.
  A recording plays muted while the pointer is on its row, unless the system asks for reduced motion.
  A sound plays and pauses in its row, which is a toggle button with `aria-pressed`.
  Pictures and recordings open `ImageGallery`, and pages and PDFs open a browser tab at `worktreePageUrl`, as in 0264.
  Any other document opens in a file tab, as a chat attachment does, through `openWorkstreamFileCommand`, since the user asked that a `.md` file "open like a normal file, not in right panel".
  Every row sets `data-workstream-image`, so `MediaContextMenu` (0333) offers **Copy path** on it.
- `mediaInspectorPanel` in `apps/malini/src/lib/chat/presentation/media-inspector-panel.ts` registers the panel `malini.workstream.media-panel` for each workstream, once.
  It has `order: 25`, `after` the Files panel, and `defaultVisible: false`, so it lands next to **Files** and stays closed until opened.
  `WorkstreamPage.svelte` puts it first in `builtInPanels`, and drops the `media` action and the modal.
- `InspectorPanel` takes an optional `count`, which the Media registration reads from `contextMediaCountQuery`.
  `gutterRows` carries it on a panel row, and `ExtensionGutter.svelte` shows it in place of the closed **+**, named as files.
  A panel with a count is listed right under **Changes**, above the actions, so the Media row keeps its place above **Browser**.
  A closed panel with a count of zero has no gutter row, so Media still shows only once `.context` holds media.
  `count` is removed from `InspectorPanelAction` and `GutterAction`.
- The inspector's **+** menu lists a closed Media panel as **Open Media**, with the other closed panels.

## Consequences

Media opens, closes, keeps its place and remembers being open per workstream like every other inspector panel, and it sits beside the chat instead of over it.
An extension panel cannot set `count`: it is not in `ExtensionPanelManifest`, so only built-in panels show one.
`apps/malini/src/lib/shared/extensions/inspector-gutter-row.test.ts` covers the count on a panel row, its place above the actions, and the closed panel with nothing to count.
`apps/malini/tests/e2e/media-panel.spec.ts` covers the flow in the app: the count, the panel tab, the rows with their kind, length and age, hover play, a sound that plays and pauses, **Copy path**, the filters, the viewer, a page in a browser tab, a document in a file tab, a new file, closing the tab, and no row for a `.context` with no media, then the row between **Changes** and **Browser**.
`apps/malini/tests/e2e/inspector-tab-strip.spec.ts` covers **Open Media** in the **+** menu.
