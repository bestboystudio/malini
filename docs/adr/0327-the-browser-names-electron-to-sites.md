# 0327 - The browser names Electron to sites

Status: accepted

## Context

Pull request #256 made Malini's browser present a plain Chrome: `chromeUserAgent` dropped `Malini/<version>` and `Electron/<version>` from Electron's user agent, so a site that sends desktop apps elsewhere shows its web page.
Pull request #260 then sent Google sign-in a `Chrome` without a version, because Google turns away Electron.
After that, a Cloudflare managed challenge never passed: https://himalayas.app/companies/amplemarket/jobs/tech-lead stayed on "Performing security verification" with the Turnstile checkbox, in Simon's Malini and in a probe with the same session settings.
In the probe, the check passed in about 2 s with `Electron/44.11.3` in the user agent, with or without `Malini/0.1.0`, with or without the GPU, with permissions denied and with the debugger attached as `automation.ts` attaches it; it failed with every user agent that hid Electron, reduced or full Chrome version, or with `Malini/0.1.0` alone.
It also failed with that Chrome user agent and client hints made consistent through `Emulation.setUserAgentOverride`, brands `Google Chrome`, `Chromium` and full `userAgentMetadata`, so the brand list is not the signal.
Cloudflare reads the `User-Agent` header: Electron in the header with Chrome in `navigator.userAgent` passed, the reverse failed.
It binds `cf_clearance` to that header, so Electron sent only to `challenges.cloudflare.com` and `/cdn-cgi/challenge-platform/` passed the challenge and was challenged again on reload, and switching to Electron after a `cf-mitigated: challenge` response left the first challenge bound to the Chrome header.
https://www.scrapingcourse.com/cloudflare-challenge behaved the same; https://nowsecure.nl no longer challenges anyone.
In the built app, in background mode and started without Playwright, the job page loaded in about 4 s with the Electron user agent and stayed on "Verifying..." for 30 s with the Chrome one.
Started through Playwright, as the e2e harness starts it, the app stayed on the check with the Electron user agent too, so no automated test reaches a real Cloudflare check.

## Decision

- `siteUserAgent` in `apps/malini/src/lib/browser/platform/user-agent.ts` drops only the app's own token and reduces the Chrome version: `… (KHTML, like Gecko) Chrome/152.0.0.0 Electron/44.11.3 Safari/537.36`.
- `presentAsElectron` in `electron-view.ts`, which replaces `browseAsChrome`, sets it on every browser session, so every request and every page script see the same Electron user agent.
- Requests to `https://accounts.google.com/*` keep the header from `googleSignInUserAgent`, which now also drops `Electron/<version>`: `… (KHTML, like Gecko) Chrome Safari/537.36`.
- Malini does not fake Chrome in the page: no `window.chrome` members, no client hints override, no script in the main world.
- This reverses the plain-Chrome user agent of #256 and amends 0312, whose sessions are prepared with this user agent instead of a Chrome one.

## Consequences

- Cloudflare's checks pass without a click, and so does any other check that tells Electron from Chrome and wants a user agent that agrees.
- A site that treats `Electron` in the user agent as its own desktop app sends Malini there: https://teams.microsoft.com redirected to `/statics/evergreen-assets/tabs/`, a 404, where it showed its sign-in with the Chrome user agent; Notion, Linear, Figma, Slack, WhatsApp, Discord and Spotify showed the same page with either.
- Google sign-in sees the same header as before; its page scripts now read `Electron` in `navigator.userAgent`, and the sign-in still reached the account step in the probe.
- `user-agent.test.ts` fails when the site user agent hides Electron or names Malini, or when the Google header names Electron or a Chrome version.
- `tests/e2e/browser-user-agent.spec.ts` fails when a page's request header and its `navigator.userAgent` differ or do not name Electron; it serves the page itself, because a Cloudflare check never passes under Playwright.
