# 0317 - A variant switch never shows a blank frame

Status: accepted

## Context

0224 mounts a page variant's frame only while its tab shows, so a hidden variant runs no page.
It also mounted nothing else for a hidden page: no still, no element at all.
Each switch built a new iframe, which painted empty, then loaded, then ran the page from the start.
The user saw it: "Whenever I'm switching between the variants, they are blinking in the chat. And it looks really cheap."
In their chat with three page variants, every switch left only the shown panel mounted, and its new frame loaded one to two frames after the click.
The same report also showed its tabs at 26 px with 30 × 19 px thumbnails, and the user found them "really small".
This amends 0224: a hidden variant still runs no page, and now it keeps its still ready.

## Decision

- `ReportStage.svelte` mounts `ReportMedia` in every panel, the shown one and the hidden ones, and toggles only `invisible`.
  `playing` stays `visible && (running || not a page)`, so a hidden page variant renders its still and never its frame.
- `ReportMedia.svelte` at `size="hero"` keeps one `<img>` of a page's still under its live frame.
  The iframe mounts with `opacity-0` and shows once its `load` event fires; only then does the still turn `invisible`.
  The frame renders at one fixed place after the still, so a still that fails to load never remounts it.
- A report's variant tabs are 36 px high, `text-sm`, with 45 × 28 px thumbnails and concentric corners: `rounded-lg` outside and `rounded-sm` inside a 4 px inset.
- The browser's **Variants** strip in `BrowserPanel.svelte` matches them: 36 px buttons, `text-sm`, and `lg` arrow buttons with 16 px chevrons.

## Consequences

- A switch shows the new variant's still in the same frame as the click, and its live page takes over once it has loaded, so no frame between them is empty.
- A hidden page variant now loads its still at hero size, an image request that the tab's thumbnail usually already made.
- A still that differs from the live page, such as one captured mid-way through an entrance motion, shows for the moment before the page loads.
- Report tabs wrap onto a second row in a narrow chat column sooner than before.
- "variants preview as pictures, looping recordings and live HTML pages" in `tests/e2e/report-media.spec.ts` fails when a hidden page variant has no loaded still, and still fails when a hidden variant runs a page.
