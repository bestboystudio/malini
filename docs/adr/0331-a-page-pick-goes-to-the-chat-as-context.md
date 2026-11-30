# 0331 - A page pick goes to the chat as context

Status: accepted

## Context

ADR 0107 made a picked element start a `thread` session with its own model and a pin on the page, apart from the chat.
Simon reversed it: "The button for picking an element should add the element context to the agent chat, instead of making an agent work on it right inside the browser."
He also asked for areas: "click and drag to select an area, because a game, for example, may have no DOM elements to choose", and for a comment on the pick with "a button to add this element with their comment to the main agent chat."
A pick that only selects an element cannot reach a canvas, WebGL, a video or a cross-origin iframe, since the page has no element there to name.
Threads also needed their own model memory, pins redrawn on every load and a long-poll for the pin's buttons, all to keep work out of the chat that Simon now wants it in.

## Decision

- **The picker selects and comments, in the page.**
  `pickerScript` in `apps/malini/src/lib/browser/platform/picker-page.ts` runs in Malini's isolated world (`MALINI_WORLD_ID`) and draws a `malini-picker` host with a closed shadow root and a full-viewport veil, so the page underneath gets no pointer or key event while you pick.
  A click picks the element under the pointer, a drag of 4 px or more picks the dragged area, Escape leaves pick mode, and the arrow keys and Return pick by keyboard.
  A comment box at the pick holds a **Comment** field and **Add to chat** (Cmd+Return); Escape or a click outside it goes back to picking.
  An element carries `cssPath`'s selector, its tag, its text up to 300 characters and its outer HTML up to 2,048; an area carries only its box.
- **The main process captures the pick.**
  `pickElement` in `picker.ts` runs `select`, then `comment`, then `end`, and crops the view with `cropArea`: the element padded by 8 px, the area as dragged, clamped to the viewport and scaled to device pixels.
  The crop goes through `BrowserViews.covered`, so on a web site gray boxes cover personal data as in the agent's screenshots, and the pick's address, text and markup go through the same `Hide` as every other browser tool answer (ADR 0330).
  `browser.pick-element` takes `BrowserTabArgs` and answers `BrowserPick | null`: the `AgentElementReference` with page coordinates and the PNG as base64.
- **The renderer adds it to the open chat's draft.**
  `addPagePickCommand` in `apps/malini/src/lib/chat/application/commands/add-page-pick.command.ts` stages the PNG with `chat.stage-attachment-bytes` and appends the reference, with that attachment's id as `screenshot`, to the `elementReferences` of the workstream's open chat draft, without sending.
  A pick at the same URL and selector, or the same rounded area, replaces the earlier one, and a draft holds at most `MAX_ELEMENT_REFERENCES` (5).
  The composer shows one **Page pick** chip per pick and no chip for its screenshot; removing the chip detaches the screenshot.
- **The agent reads each pick in a compact form.**
  `pagePicks` in `apps/malini/src/lib/chat/platform/agent/commands.ts` appends a `<page_picks>` block to the prompt: per pick its URL, selector, tag, source, text, markup, box, screenshot path and comment, with page text quoted as content.
- **Threads are gone.**
  `threads.ts`, `thread-pins.ts`, `thread-pins-page.ts`, `reveal-opened-thread.hook.ts`, `inline-model.storage.ts`, `listElementThreads`, `browser:thread-opened`, `BrowserPickArgs` and the `thread` value of `AgentSessionOrigin` are deleted.
  The last migration in `apps/malini/src/main/db/migrations.ts` turns every `thread` session into an archived `user` session, so its transcript stays readable.
  The `origin` CHECK still allows `thread`, since rebuilding `agent_sessions` for a value nothing writes buys nothing.
  ADR 0107's other decision stays: every migration runs with foreign keys off.
- **The landing page tour follows.**
  `demo-browser.ts` and `demo-tour.ts` in `apps/malini/src/renderer/demo/` pick the changelog link, type a comment, add it to the chat and send, in place of ADR 0120's thread.

## Consequences

- A pick lands where the conversation is, on the chat's model, and several picks go in one message.
- Pick mode works on any page, local, worktree file, still loading or dark, and over pages with no elements to pick.
- While the veil is up the page shows no hover states, a page listener on `window` in the capture phase registered before the picker still sees events, and the wheel scrolls the document rather than an inner scroll container.
- Enforced by `picker.test.ts` (the command order, the crop, reselect, cancel, refusals), `picker-page.test.ts` (selectors that find only the picked element), `element-reference.test.ts` and `commands.test.ts` (keys, labels and the `<page_picks>` text), `migrations.test.ts` (threads become archived chats), `tests/e2e/browser-picker.spec.ts` (an element and a canvas area reach the composer and the agent with their screenshots, Escape, chip removal), `tests/e2e/dark-pages.spec.ts` (the closed host) and `tests/e2e/demo-tour.spec.ts`.
