# 0341 - A merge plays its own sound

Status: accepted

## Context

0080 gave two moments a sound: an agent that finishes and an agent that needs you.
A merge made no sound at all, since system notifications are silent and the top bar only changes its status.
Merging a workstream is the end of its work, so it is the moment most worth hearing.
The user asked to "let ppl customize workstream merge sound too".

## Decision

- A third setting, `sounds.merged`, picks what plays when Malini merges a workstream's pull request.
  Unset, it is `service-login` from the KDE Ocean theme, a sound neither other moment plays by default; `none` turns it off.
- `acceptShipChangeCommand` in `src/lib/pull-requests/application/commands/` plays it when `pull-requests:ship-changed` carries `merged`, which `land` in `ship-moves.ts` emits once per landed workstream.
- Settings → Sounds shows it as a third row, **Merged**, with the same list as the other two: the 17 bundled sounds, your own sounds, **No sound**, **Record a sound…** and **Choose a file…**.
  Removing your sound sends this moment back to its default, like the other two.
- The demo renderer sets `sounds.merged` to `none`, so the landing page stays silent when its demo merges.

## Consequences

- Each new moment needs only a `SoundSignal`, a default in `DEFAULT_SOUND_CHOICES` and a row in `SoundChoices.svelte`.
- It plays whether Malini or someone on GitHub merged the pull request, since the shipping rule lands a workstream once it reads its pull request as merged.
- Enforced by `src/lib/shared/sounds/domain/sounds.test.ts` (the default), `tests/e2e/merge-queue.spec.ts` (a queued merge plays it) and `tests/e2e/sounds.spec.ts` (picking your sound for it, and its default after that sound is removed).
