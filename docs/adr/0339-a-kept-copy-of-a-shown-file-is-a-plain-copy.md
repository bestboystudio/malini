# 0339 - A kept copy of a shown file is a plain copy

Status: accepted

## Context

0071 keeps a copy of every picture and recording a chat shows, as its `chat:agent-event` arrives, and 0098 made that copy an APFS clone through `/bin/cp -c`, like every other clone.
On APFS, cloning a file fires an FSEvents event on the source as well, with the `ItemCloned` flag that Node's `fs.watch` reports as a `rename`, while the source's inode, size, `mtime` and `ctime` stay the same.
The worktree watcher (`src/lib/shared/repositories/platform/watcher.ts`) reports a path whose stamp changed since its last report, and a path it has never stamped counts as changed, so a capture written before the watcher stamped it is reported 250 ms after its report shows it, although nothing touched it.
The renderer then bumps the image version of every shown file, and each `<img>` and `<video>` reloads with a new `?v=`; a recording goes through `emptied` and shows black for a frame.
`VideoPlayer` keeps its position across a reload by reading `currentTime` when `src` changes, and before metadata has loaded that reads 0, so a before-and-after recording whose `#t=` marker had not been applied yet restarted at 0.
Release v0.157.1 did not publish: `report-media.spec.ts` waited 30 s on the macOS runner for the after recording to sit at 0.45 and read 0 twice, because the reload came before the metadata, while the same test passes in 5 s on a Mac where metadata loads in 5 ms.
A plain `copyFile` fires no event on its source, and 0098 measured that Node's `copyFile` never clones on macOS, so 0071's copies were plain copies until 0098, 225 MiB across 218 archived workstreams.

## Decision

- `keepShownFile` (`src/lib/shared/repositories/platform/kept-folders.ts`) copies the shown file with `original-fs`'s `copyFile` into its `.partial` and renames it into place; `cloneFile` is gone from `src/main/fs/copy-on-write.ts`, and `cloneInto` stays for checkouts and `node_modules`, which clone into a new folder and never out of a watched worktree.
- `VideoPlayer` starts `time` at the handoff position, else the `#t=` marker, else 0, so Svelte's `bind:currentTime` sets the default playback start position before the file loads; `currentTime` reads the marker from the first frame on, a reload before metadata keeps it, and `loadedmetadata` still applies a remembered position over it.

## Consequences

- A picture or recording a report shows loads once; nothing reloads it 250 ms later, and a before-and-after recording opens at its marked moment on a slow machine too.
- A shown copy takes its own size again, as it did before 0098; 0098's other clones are unchanged.
- The watcher's first sight of a path still counts as a change, so a clone an agent or the user makes out of the worktree still reports the source once; a stamp it already holds stays quiet, as `watcher.test.ts` checks.
- Enforced by `report-media.spec.ts`, which asserts the after recording's `src` still ends in `?v=0` after the player has been scrubbed and stepped, and only changes once the file does.
