# 0318 - Main names what takes focus from the composer's window

Status: accepted

## Context

After 0313, 0314 and 0315 shipped, Simon still lost the composer's focus several times a minute, and typing did not bring it back.
Type-to-compose runs on a renderer `keydown`, so focus had left Malini's renderer `WebContents` for a sibling view, for no view, or for another app.
Logdash counted zero `composer_focus_lost` errors over three days while the same event delivered six other errors, because the guard returns while the editor stays `document.activeElement`, which a window or `WebContents` blur keeps.
0313 left that class to the main process, and only the main process can tell which `WebContents` holds focus.
`page-stills.ts` adds a `WebContentsView` to the user's window for every stale report still, outside `createElectronView` and its 0315 guards, so it is the first suspect, but no field data names it.

## Decision

- `guardComposerFocus` listens to a trusted `blur` on `window` while the editor is `document.activeElement`.
- One task later, while `document.hasFocus()` is false and the editor is still active, it calls `app.report-focus-loss` with `blurredAt` and `userMayHaveLeft`.
- `userMayHaveLeft` is true while a modifier key is held, while the pointer is not over the page (`:hover` on the root element), or within 1 s of a trusted press or shortcut.
- `focusHolder` in `apps/malini/src/lib/browser/platform/focus-holder.ts` names the holder from `BrowserWindow.isFocused()`, `webContents.getFocusedWebContents()`, the window's devtools, the still contents `page-stills.ts` made, and 0315's user hold on a browser view.
- The holder is `renderer`, `devtools`, `user_view`, `still`, `view`, `none` or `app`.
- `focusThief` blames `still`, `view` and `none` always, `app` only when `userMayHaveLeft` is false, and nothing else.
- `viewChanges` keeps the last 32 view changes with their time: `still_added`, `still_shot` and `still_removed` from `shoot()`, and `view_front`, `view_back`, `view_shown`, `view_hidden`, `view_removed` and `view_closed` from every browser view's `PageView`, wrapped in `register.ts`.
- A blamed loss goes to `usage-data.ts` as the error `composer focus lost: window_to_<thief>`, with kind `window_to_<thief>`, and the closed facts `view_change` and `view_change_ms`: the last change at or before `blurredAt` and the milliseconds between.
- The command answers with the cause and that change, and the guard logs it as a `ComposerFocusLost` console error with `windowFocused: false` and the editor's state.
- Nothing takes focus back yet; this only names the thief.

## Consequences

- A packaged build and the dogfood window count each focus loss outside the page by thief, so Logdash `malini_desktop_error` by `kind` names what takes the composer's focus while the user types.
- `window_to_none` with `view_change` names the view change that left the window with no focused `WebContents`.
- A switch to another app with no modifier, no press and the pointer resting on the page counts as `window_to_app`, such as a trackpad swipe to another Space; an app that takes focus while the pointer is away or a modifier is held passes, as the `ponytail:` note in the guard says.
- The e2e window is never key (0007), so no spec can make the renderer blur, as 0315 said for views.
- `focus-holder.test.ts` fails when the holder, the blame or the change before a blur is wrong.
- `usage-data.test.ts`, "logs each focus loss outside the page with the view change before it and nothing else", fails when the kind or a closed fact goes missing or more than those facts are sent.
