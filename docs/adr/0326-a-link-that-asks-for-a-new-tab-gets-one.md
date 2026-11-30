# 0326 - A link that asks for a new tab gets one

Status: accepted

## Context

`setWindowOpenHandler` in `electron-view.ts` denied every new window and loaded its URL in the same tab, so a `target="_blank"` link, a Cmd-click or a `window.open` replaced the page the user was on.
A sign-in popup lost its opener that way: the page that opened it never heard back, and the popup page stayed in the tab.
A right-click on a page showed nothing, since Electron has no context menu of its own, so there was no way to open a link elsewhere, copy its address or inspect an element.
Users asked for both to work as in Chrome.
In Electron 44 the handler gets the `disposition` Chrome would use, `foreground-tab`, `background-tab` or `new-window`, and `createWindow` gets the guest `WebContents` Chromium already made, opener included, for `noopener` links as well.
The renderer owns which tabs exist and where they sit, so the main process can make the page but cannot place the tab.

## Decision

- The handler allows the window with `createWindow` and `outlivesOpener: true`, and the new tab adopts the guest: `createElectronView` takes it as `webContents` of the new `WebContentsView`, so `window.opener` and `postMessage` work.
  The guest inherits the opener's session and its security preferences, and `createElectronView` puts the same navigation guards on it as on any tab.
- `BrowserViews.openTab` gives the new tab a random id in the opener's workstream and profile, copies the opener's bounds, places it behind, and emits `browser:tab-opened` with `openerTabId` and `background`.
  The agent's own tabs emit it with `openerTabId: null` and `background: false`.
- `background` is true only for `background-tab`, Cmd-click and middle-click, so the renderer adds the tab without revealing it; `foreground-tab` and `new-window` reveal it.
- The renderer stores the opener's panel as `opener` on the new `BrowserTab`, its panel carries `after`, and `reconcileInspectorPanelPreferences` puts a new panel after that panel and after the panels opened from it before, as Chrome orders tabs.
- A page that calls `window.close()` emits Electron's `close` and then `destroyed`; the view reports that as `closed`, and `BrowserViews` drops the tab and emits `browser:tab-closed`.
- While an agent tool acts on the tab, a link that asks for a new tab loads in the same tab, as before, so the agent sees where its click went, and a right-click opens no menu.
- A right-click builds the menu from `pageMenu` in `page-menu.ts`, a pure function from the context menu params and the history to groups of `{ label, enabled, action }`; `electron-view.ts` turns the groups into an Electron `Menu` with separators and runs each action.
  The groups are spelling, link, image, editing, search, navigation and Inspect Element, and a new item is a new group or item there plus its action.
- Open Link in New Tab and Open Image in New Tab open background tabs and need `isAllowedNavigation`, Open Link in Default Browser only shows for `http` and `https`, and Search Google opens a front tab.
- `menu.popup` is skipped under `MALINI_BACKGROUND_WINDOW=1`, as the tray is, so a test run never shows a menu.

## Consequences

- OAuth popups, `target="_blank"` links and Cmd-clicks behave as in Chrome, in the same profile and workstream.
- A page can now add tabs to the inspector without the agent or the user asking; each one is a tab you can close, and a page that closes itself takes its tab with it.
- `browser:tab-opened` has two more facts, so an automation can tell a tab a page opened from one an agent opened.
- `page-menu.test.ts` fails when an item, its label, its enabled state or its action changes.
- `views.test.ts` fails when an opened tab leaves its opener's profile or bounds, when an adopted page is loaded again, or when a closed page leaves its tab behind.
- `inspector-panel-preferences.store.test.ts` fails when a new panel stops landing after its opener.
- `tests/e2e/browser-links.spec.ts` fails when a `_blank` link does not open a front tab, a Cmd-click or a middle-click takes the front, a popup loses its opener or its tab, a right-click menu lists the wrong items, or Open Link in New Tab does not open a tab behind the page.
