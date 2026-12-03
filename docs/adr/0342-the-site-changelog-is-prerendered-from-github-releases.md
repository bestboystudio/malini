# 0342 - The site's changelog is prerendered from GitHub Releases

Status: accepted

## Context

Malini had no public changelog: the only list of what changed was the hover on **Restart to update**, which shows up to ten releases a Mac missed, and the raw GitHub Releases page.
Grip has one at bestboy.dev/grip/changelog, written by hand in a data file.
Malini ships about five releases a day (ADR 0008), 180 by v0.158.1, so a hand-written list would lag behind every day.
Each release's notes are GitHub's generated list of the merged pull request titles, the Conventional Commit subjects the app's update hover already shows.
Git tags could rebuild them, but CI checks out one commit without tags, and a lightweight tag carries no publish time.
The site deploys on pushes to main, before that push's release exists, so a page built from releases alone would always miss the newest one.

## Decision

- `apps/site/src/routes/(site)/changelog/+page.server.ts` reads every release from `api.github.com/repos/bestboyhq/malini/releases`, 100 a page, at build time, with `GITHUB_TOKEN` when it is set.
  A failed or malformed answer fails the build, so the site never deploys an empty changelog.
- `changelogDays` in `apps/site/src/lib/changelog.ts` drops drafts and prereleases, keeps each `feat`, `fix` and `perf` line as **New**, **Fix** or **Faster**, the same labels as the update hover, and groups releases by their UTC publish day, newest first.
  A release whose notes have no list, the first one, shows its note as one line.
- The page is `/malini/changelog`, in Grip's layout: the day on the left, each release with its version as an `#v<version>` link and its changes on the right.
  The site's Resources menu and footer link it, and **Changelog** in the app's **Help and feedback** menu opens it.
- The `publish` job in `ci.yml` runs `gh workflow run site.yml` after `gh release create`, with `actions: write`, so the site rebuilds once the release exists.
  `site.yml` takes `workflow_dispatch` for it, and it and the `checks` job pass `GITHUB_TOKEN` to the build.

## Consequences

- The changelog needs no upkeep: a merged `feat`, `fix` or `perf` title is its line, so a title is copy a reader sees on the site.
- Building the site needs GitHub's API, so `pnpm build` and the site's tests fail offline; without a token they share GitHub's 60 requests an hour, two a build.
- A page is one deploy behind until the release job finishes, and a release that never publishes never shows.
- `apps/site/tests/changelog.test.ts` fails when grouping, labels or the draft filter break, and `site.test.ts` fails when `/malini/changelog` loses its canonical URL, its sitemap entry or Logdash.
  `tests/e2e/report-a-problem.spec.ts` fails when the Help menu stops opening the page.
  Nothing checks that the `publish` job still starts `site.yml`.
