# 0323 - Toasts and failed setup steps count as errors

Status: accepted

## Context

A user hit three errors in a row: two inspector toasts for `.malini/workspace.json` and a failed bun install.
Logdash recorded none of them, so they surfaced only as screenshots the user sent.
A toast lives in the renderer, and `app.report-toast` wrote it only to the local diagnostics log.
A failed install is a result with status `failed`, not a throw, so the command failure observer never saw it.
A throw with verdict `expected` is never sent (0270), yet the user still sees that step fail.
The user asked to be "as defensive about errors on users' end as possible" and picked seeing every error the user sees as the first layer of self-healing.

## Decision

- `installToastRecording` in `src/lib/shared/errors/toast-recorder.ts` sends the stack where each toast showed, as `stack` in `ReportToastArgs`.
- Once `app.report-toast` has stored a valid payload, `register.ts` passes its level and stack to `UsageData.toastShown` in `src/lib/app/platform/usage-data.ts`.
- For an error or warning toast, `toastShown` maps the stack with `stackSites` in `src/main/diagnostics/throw-site.ts`, drops the toast plumbing (`packages/hyper-ui/src/components/toast/` and the recorder), keeps five sites and reports:
  - scope `toast`, headline `<level> toast: <module>`, such as `warning toast: provision-workstream`;
  - kind `toast-<module>`, the call site's file name before its first dot, at most 40 characters, or `toast` when no site is found.
- The renderer build emits hidden source maps without the source text (`sourcemap: 'hidden'` and `sourcemapExcludeSources` in `electron.vite.config.ts`), and `stackSites` reads each chunk's `.map` the way it reads the main bundle's (0263).
- A frame the dev server serves, as in the dogfood window, names its file with no line, since the served module's lines are not the source's.
- The toast's text, route and workstream never go; the text stays in the local diagnostics log as before.
- Every command in `SETUP_STEPS` in `src/lib/app/platform/usage-steps.ts` whose outcome is `failed`, a throw or a result with status `failed`, reports:
  - scope `setup step`, headline `setup step failed: <step>`, followed by `<name> <code> (<kind>)` for a throw;
  - kind `setup-<step>`, such as `setup-sync_base`, with the throw's sites and closed facts.
- A throw at level `error` already goes as `<command> failed` through the command failure observer, so it sends no second line.
  A throw with verdict `expected` goes here, which amends 0270 for setup steps only.
- Each line also sends `malini_desktop_error` with the three properties of 0272 and no user id, and a repeat in the same launch adds to its repeat count instead of a new line.

## Consequences

- Every toast and failed setup step a user sees reaches Logdash with the file and line that raised it, so a fix can start from the log instead of a screenshot.
- The release health card counts more: setup states the user fixes, and toasts whose cause a command line already named.
- The packaged app is about 3.9 MB larger for the renderer's source maps.
- Moving a toast call to another file changes its fingerprint and kind, and a toast raised inside a shared helper is named by the helper's file.
- `src/lib/app/platform/usage-data.test.ts` fails when a toast line carries its text or a folder, misses its call site past the plumbing, counts an info or success toast, or when a failed setup step sends twice or not at all.
- `src/lib/shared/errors/toast-recorder.test.ts` fails when a toast reaches main without the stack where it showed.
