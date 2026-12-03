# 0332 - Recordings get chapters, a full key map and a resume point

Status: accepted

## Context

0264 gave every recording one shared sound and speed, with speeds of 1×, 0.5× and 0.25× only, since agent clips were a few seconds long.
The user judged `VideoPlayer` against a list of what a good player does: hold for 2×, arrows for volume and a 5 second skip, a frame preview on hover, chapters with titles, a resume point, double-click and `i` for picture in picture, and a spinner after 300 ms.
The player met none of them in full.
The user asked for "a comprehensive 360 pass", "with clean timeline, chapters and sleek UIX", for heavy users of the player, and showed a segmented chapter timeline and a frame preview with the time and the chapter title.
Once ← and → skipped inside a recording, the gallery's ← and → still browsed past pictures but not past recordings, and the user said: "when I'm switching left and right, I'm moving within the video now. So switching between the videos should be vertical probably so the hotkeys don't collide."
A `<track kind="chapters">` would need the `malini-image://` protocol to answer cross-origin reads and logs a console error for every recording without a sidecar file.

## Decision

- Chapters come from a WebVTT file beside the recording, with the same name and `.vtt`, through `videoChaptersPath` in `apps/malini/src/contract/workstream-images.ts`.
  The main process reads it with `repositories.read-video-chapters`, through the same `media` lookup as the recording, so the kept copy of 0071 serves it too.
  `parseVideoChapters` in `apps/malini/src/lib/shared/repositories/platform/video-chapters.ts` takes each cue's start and its text without tags as one chapter, refuses a file without the `WEBVTT` header or over 256 KB, and returns `[]` when no file is there.
  `image-protocol.ts` keeps `.vtt` files with the kept media.
- The agent instructions in `packages/agent-bridge/src/claude/instructions.ts` ask for that file on a recording longer than 20 seconds, one cue per step.
- `MediaTimeline` in `packages/hyper-ui/src/components/media-timeline/` draws one segment per chapter with a 3 px gap, the buffered range, the hover range, the agent's marker and a thumb, and renders a `preview` snippet over the pointer.
  It replaces `VolumeSlider`, which is deleted, as the volume track too.
  `VideoPlayer` renders the preview as a muted second `<video>` seeked to the pointer, with the time and the chapter title.
- `VIDEO_SPEEDS` is 0.25× to 2× in steps of 0.25, picked from a menu; `stepVideoSpeed` moves one step for `<` and `>`.
  `VideoCompare` keeps the slow-motion cycle of `nextVideoSpeed`, which goes back to 1× from any other speed.
- `VideoPlayer` takes keys on its own root and from `ImageGallery`, which passes a video's keys first.
  Space and K play or pause, a held Space or a held press on the picture plays at 2× until released, ← and → skip 5 seconds, J and L 10, Option with an arrow a chapter, `,` and `.` a frame, ↑ and ↓ change the volume, M mutes, 0 to 9 seek to a tenth, Home and End to the ends, F and a double-click maximize or minimize, I opens picture in picture and `?` shows the list in `VideoShortcuts.svelte`.
  A key in a text field, a menu or the volume track stays with that control.
- The gallery browses on the vertical axis: ↑ and ↓ show the previous or next item, on a picture and on a recording alike, and ← and → never leave the item.
  `ImageGallery` gives `VideoPlayer` an `onbrowse` while it holds more than one item, which takes ↑ and ↓ from the volume, and the key list reads "Previous or next image" there.
  Its thumbnails stand in a column at the right of the stage, between an up and a down button, an empty column of the same width keeps the stage centered, and the next item slides in from below.
- Skips that follow each other within 700 ms add up in one bubble, volume and speed changes show a notice for 800 ms, a spinner shows once a recording waits for 300 ms, and a `role="status"` region reads each out.
- `video-positions.store.svelte.ts` keeps a resume point per recording in `localStorage` under `malini.chat.video-positions:v1`, the newest 200, saved on pause, on seek, every 5 seconds and when the player goes away.
  `resumePoint` in `apps/malini/src/lib/chat/domain/video-playback.ts` keeps it only for a recording of 30 seconds or more, past its first second and before its last 5 seconds.
  The handoff of 0264 through **Maximize** still wins over it.

## Consequences

A long recording reads like a course video: a chapter title under the pointer, a jump list, and the place you stopped.
Short clips look as before, since a clip under 30 seconds keeps no resume point and one without a `.vtt` file has one segment.
The agent must write the `.vtt` file for chapters to appear; nothing makes chapters from the recording itself.
In the gallery a recording has no volume keys, only M and the volume track, since ↑ and ↓ belong to browsing there.
Picture in picture and real fullscreen leave the Malini window, so no automated test reaches them; F and a double-click maximize in the gallery instead of fullscreen.
What must stay true: a player still never binds `muted`, `volume` or `playbackRate`, and a key the player handles is `preventDefault`ed so the gallery never acts on it twice.
`video-chapters.test.ts` covers the parser, `video-playback.test.ts` the resume rules and the chapter lookup, `media-timeline.test.ts` the segment math, and `instructions.test.ts` the agent line.
`apps/malini/tests/e2e/report-media.spec.ts` and `image-gallery.spec.ts` cover chapters, the hover preview, the keys, hold for 2×, the speed menu and the resume point, and `image-gallery.spec.ts` covers ↑ and ↓ browsing past pictures and recordings while ← and → stay put.
