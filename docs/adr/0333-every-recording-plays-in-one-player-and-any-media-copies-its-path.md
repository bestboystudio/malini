# 0333 - Every recording plays in one player, and any media copies its path

Status: accepted

## Context

0332 gave `VideoPlayer` chapters, a speed menu and a key map, but a recorded before and after still played in `VideoCompare`, with its own bar, its own slow-motion speed cycle and no keys.
The user asked that "whenever we have video playing, I want the experience to be consistent".
The played part of the timeline was white, which the user found "blends with the current video indicator", and asked for the brand blue on it and on the dot.
A right-click offered **Copy path** only on a picture in chat text, through `ImageContextMenu` in `ChatMessageList.svelte`.
The user wanted "to always be able to copy path of some video", and named the Media gallery, where nothing answered a right-click.

## Decision

- `VideoCompare.svelte` is deleted.
  `VideoPlayer` takes `before: { src, path }` and then draws the Before recording to the left of the After one in one frame, `data-testid="video-compare"`, with **Before** and **After** labels and twice the frame ratio.
  The Before `<video>` is always muted and follows the After one: it plays and pauses with it, takes the same speed, and is seeked back when it drifts more than 2 frames while playing or at all while paused.
  The hover preview shows both frames side by side.
- `ReportStage` renders a recorded comparison through `ReportMedia` with `before`, paused at the `#t=` marker of the After recording.
- `markdownImages` in `transcript-gallery.ts` gives the After entry of a recorded comparison a `before` id, so **Maximize** and the chat gallery show the pair in the same player.
- `nextVideoSpeed` and `SLOW_SPEEDS` are deleted; the comparison takes the speed menu and the keys of 0332, which this amends.
- `MediaTimeline` fills the played part and the thumb with `bg-brand`; the agent's marker is white.
- `MediaContextMenu.svelte`, renamed from `ImageContextMenu`, is mounted once in `WorkstreamPage.svelte`.
  It opens on a right-click on any element with `data-workstream-image`: a picture in the chat, report pictures and recordings, each half of a comparison, the gallery's pictures, recordings and thumbnails, and every Media tile.
  It offers **Copy image** for a picture and **Copy path**, the absolute path, for every file.
  Its anchor goes into the open dialog and measures its own offset, so a dialog moved with `translate` still gets the menu at the pointer.

## Consequences

Every recording in a workstream has one bar, one speed list, one key map and one resume rule, and a comparison gains chapters, the hover preview and **Maximize**.
The comparison loses its frame counter and its jump-to-marker button; `,` and `.` step a frame, and the marker shows on the timeline.
A new surface that shows a workstream file gets the menu only when it sets `data-workstream-image` to the file's path; nothing checks that.
What must stay true: the Before recording never plays sound, so a comparison still plays one sound.
`apps/malini/tests/e2e/report-media.spec.ts` covers the comparison: the marker start, scrubbing and frame steps on both recordings, the speed, a rewritten file, play and pause, **Copy path** on each half and the gallery.
`apps/malini/tests/e2e/media-gallery.spec.ts` covers **Copy path** on a Media tile, and `image-gallery.spec.ts` covers **Copy image**.
