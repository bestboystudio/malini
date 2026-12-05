# 0352 - Arrow keys skip a recording by one second

Status: accepted

## Context

0332 gave `VideoPlayer` a YouTube-style key map in which ← and → skip 5 seconds and a held arrow skips again on every key repeat.
The recordings in Malini are mostly the agent's own: variants and before and after clips a few seconds long.
On a 6-second variant, one press of ← skipped almost all of it.
Three key repeats of a held ← showed "15 seconds" while the recording had stopped at 0:00, since the count added every skip, also one that could not move.
The user asked that a press "should rewind a second, and holding should stack seconds", because "they usually arent that long".

## Decision

- `SKIP_SECONDS` in `VideoPlayer.svelte` is 1, so ← and → skip 1 second, and each key repeat of a held arrow skips 1 more.
- `skip` adds a skip to the count only when the position moved, so the count stops at the start or the end of the recording.
- The count reads `1 second` in the singular and `N seconds` otherwise.
- J and L still skip 10 seconds, and Option with an arrow still skips a chapter.
- `VideoShortcuts.svelte` lists ← and → as **Skip 1 second**.

## Consequences

- A short recording can be stepped through second by second, and a held arrow moves at the Mac's key repeat rate.
- A long recording needs J and L, the timeline or a held arrow to cross it quickly.
- "a recording with a chapters file splits its timeline, names the chapter under the pointer, and takes the player keys" in `apps/malini/tests/e2e/report-media.spec.ts` fails when an arrow skips more or less than 1 second, when a held arrow does not stack, or when the count goes on past the start.
