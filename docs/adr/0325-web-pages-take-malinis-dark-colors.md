# 0325 - Web pages take Malini's dark colors

Status: accepted

## Context

Simon's words: "The browser can be entirely white and burn your eyes. Apply dark mode to the websites displayed in Malini, but not in different dark colors than the ones Malini has. They should not be far off."
A browser tab is a `WebContentsView` in a sandboxed session (0312), and a page's own scripts must never reach Malini's IPC.
Chromium's auto dark mode, `Emulation.setAutoDarkModeOverride` or the `WebContentsForceDark` feature, inverts colors with its own palette, takes no background or text color, and needs a debugger attached to every tab.
Dark Reader's dynamic theme rewrites a page's CSS to a background and a text color it is given, and it skips nothing it can read.
Four gaps showed on real sites: cross-origin style sheets the page cannot read, black logos drawn on transparent `<img>` files (https://en.wikipedia.org's wordmark), icons drawn with `mask-image` in one rule and `background-color` in another (Wikipedia's menu and search), and Malini's own picker, whose open shadow root Dark Reader restyled, its accent `#3e9df3` turned `#0a559a`.
Ivory and cream page backgrounds, https://job-boards.greenhouse.io/anthropic and https://news.ycombinator.com, came out olive or brown, because Dark Reader calls a light color neutral only when its HSL saturation is under 0.12, and `#faf9f5` has 0.33.

## Decision

- `darkreader` 4.9.135, resolved under the two-day `minimumReleaseAge`, runs in `apps/malini/src/preload/page/`, a frame preload that `dark-pages.ts` in `browser/platform` registers on every browser session with `registerPreloadScript`, for `http` and `https` pages only, in the isolated world with `sandbox` and `contextIsolation` on.
- electron-vite builds it as `out/preload/page.js` beside `index.js`, `tsconfig.page.json` checks it in `pnpm check`, and its license goes in `NOTICE` under "Browser page bundle".
- The renderer sends `browser.page-colors` with `--color-surface-100` and `--color-fg-default` while Malini's theme is dark, `#2f2c29` and `#d2cecb`, and `null` while it is light; main passes them to each page on `malini:dark-page` and paints the view's base color with the same background, so a page never flashes white.
- A page that is dark on its own, a body or root background under 0.18 relative luminance or `color-scheme: dark` with Dark Reader's styles off, keeps its own colors.
- The default is on for a web site and off for a local address: `localhost`, a loopback or private IP, a single-label host, or `.local`, `.test`, `.internal`, `.lan` and `.home.arpa`.
- The toolbar's **Dark pages** button flips it per origin through `browser.set-dark-page`, kept as the `dark-pages` choice in `browser_site_choices` (0330).
- Dark Reader's fetch goes to main on `malini:dark-page-resource`, which fetches the URL with the page's session, `credentials: 'omit'` and `cache: 'force-cache'`, returns only `text/css` and `image/*` up to 8 MB, and refuses a local URL for a page that is not local.
- `patches/darkreader@4.9.135.patch` measures a background's color by chroma, `(1 - |2l - 1|) * s`, under the same 0.12, so a near-white tint maps to Malini's neutral surface and a real pastel keeps its hue.
- The same patch skips a shadow host whose tag starts with `malini-`, beside Dark Reader's own Surfingkeys skip, so `malini-picker` and `malini-pins` keep their colors; the autofill suggestion's shadow root is closed, so Dark Reader never sees it.
- `dark-images.ts` samples each loaded `<img>` at 32 by 32 pixels, through main's fetch when the image is cross-origin, and inverts it with `invert(<lightness of the text color>) hue-rotate(180deg)`, 0.81 for `#d2cecb`, when at least 10% of it is clear and at least 70% of the rest is darker than 0.4 lightness, Dark Reader's own image thresholds.
- It gives an element or its `::before` or `::after` whose `mask-image` is a `url()` and whose background is darker than 0.4 lightness the background `currentColor`, rescanning the page a second after it changes.
- Page stills, worktree pages and `chrome-error://` pages are left alone: the preload matches only `http` and `https`, and a local page is off by default.
- `shot` in the `test-malini-app` skill paints each shown browser view from that view's own `capturePage()`, because the window's capture holds only the still the renderer keeps behind it.

## Consequences

- A white site reads in Malini's own surface and text colors, within a few steps of `#2f2c29`, and follows the theme as it changes, with no reload.
- Main's resource fetch is not an outbound call of Malini's own: it asks only for what the open page names, without cookies, as the page would.
- Dark Reader's per-site fixes ship only in its extension, so a site that needs one shows its rough edges; a saturated brand bar keeps its hue, Hacker News's orange with light text at a 2.8 contrast, and an opaque image keeps its colors.
- Frames inside a page are not darkened, and the mask rescan reads every element's computed style, about 20 ms on a 10,000-element page.
- A Dark Reader bump must carry the patch over, and pnpm fails the install while the patch names a version that is not installed.
- `tests/e2e/dark-pages.spec.ts` fails when an ivory page misses Malini's surface by more than 6 steps or its text by more than 3, when a dark logo, same-origin or cross-origin, is not inverted or a light one is, when a split mask icon is not drawn in the text color, when Dark Reader adds a style to the picker's shadow root, when a page with its own dark theme or a local page changes, or when the switch does not hold across a reload and a restart.
- `dark-pages.test.ts` fails when a local address defaults to dark or a web site to light, or when a choice is lost across a restart.
