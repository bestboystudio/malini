# 0351 - A recording you switch to in a report starts over with the shared sound

Status: accepted

## Context

0264 made sound and speed one setting for every recording, and kept a report recording silent until the user touches it, so a report never plays sound the user did not ask for.
0317 keeps every report panel mounted and only hides the ones not shown, so a hidden recording pauses where it was and plays on from there when its tab shows again.
With several recorded variants, the user unmuted one, switched to the next, and heard nothing, though the shared setting said sound on.
Switching back resumed a variant in the middle.
The user asked that variants "should be using global video volume setting (as every player)", and that "switching to particular variant should set its play time to 0 so it starts fresh and not in the middle".

## Decision

- `ReportStage.svelte` sets `switched` once the user picks one of its tabs, by click or by ← and →, and passes it as `audible` through `ReportMedia` to `VideoPlayer`.
- `VideoPlayer.svelte` mutes only while the shared setting is muted, or while it is neither `audible` nor touched; `audible` now counts whenever it turns true, not only at mount.
- `VideoPlayer.svelte` seeks to 0 each time `autoplay` turns from false to true after mount, so a recording shown again by a variant switch, a choice in another card or the browser's strip starts from the beginning.
- The recording a report opens on still autoplays silently and keeps the resume rule of 0332, and a recording with a Before, which never autoplays, keeps its place.

## Consequences

- One click on a tab is enough to hear the next variant at the shared volume; a report that nobody switched still plays no sound (amends 0264).
- A choice made in another card or in the browser restarts this card's recording, and it stays silent unless the user picked a tab in this card too, so a click in one card does not start sound in another.
- A user who prefers reduced motion gets no autoplay, so a switch leaves the paused recording where it was.
- "sound and speed set on one recording carry to every recording, and stay after a reload" in `apps/malini/tests/e2e/report-media.spec.ts` fails when a switched-to variant plays muted under an unmuted setting, or when a variant shown again does not start from the beginning.
