# Agent conventions for Malini

Malini is a desktop-first product.
The shipping surface is the Electron app in `apps/malini`: `src/main` is the Node main process, `src/preload` is the typed bridge, `src/contract` is the shared command and event contract, `src/lib` holds the domain slices, and `src/renderer` is the Svelte 5 entry point.
Aliases: `$main` (node only), `$lib` (`src/lib`), `$shared` (`src/lib/shared`), `$contract` (`src/contract`), `$hyper-ui`.
There is no backend service and no cloud.
`apps/site` is the public site and its LLMs-first docs, markdown in `apps/site/content/`, served at bestboy.dev/malini (ADR 0031); a feature changes its docs page in the same pull request.
Its look copies `docs/design.md` in `bestboyhq/platform`, the design every Bestboy site shares (ADR 0042).
Its landing page embeds the real renderer, built from `apps/malini/src/renderer/demo` with a demo `window.malini` on made-up data (ADR 0119).
Its Chats card tours that renderer with a camera, a scripted cursor and a demo browser (ADR 0120).
A docs section can lead with that renderer on `?play=docs` from a `<!-- demo <workstream> <height>` directive in its markdown, its text folded below it (ADR 0175).
Its Worker passes Logdash web analytics through `/malini/_ld/`, and the site counts visits and downloads there (ADR 0059).
Its changelog, `/malini/changelog`, is prerendered from GitHub Releases, and the release's `publish` job redeploys the site so the page lists it (ADR 0342).
The app makes thirteen outbound calls of its own (ADR 0129, ADR 0142, ADR 0157, ADR 0165, ADR 0166, ADR 0195, ADR 0217, ADR 0218, ADR 0233, ADR 0305).
Usage counts, yesterday's loop counted on the Mac, each install's first-use steps with where its first repository came from, the tool installs and sign-ins around them, every step and block from the picker to the first merge with how each run ends, the days it runs, and error names with their kind, each error or warning toast by the line that showed it and each failed setup step among them, a fingerprint, the lines in Malini's source they passed through, how often they repeat, the closed facts of a failed git or gh command with a word-only template of a git message Malini does not know, and the build, the Mac and the moment around them, never what a command was given, go to Logdash, from `src/lib/app/platform/usage-data.ts`, each error counted again as `malini_desktop_error` with its version and no id (ADR 0058, ADR 0143, ADR 0156, ADR 0194, ADR 0213, ADR 0218, ADR 0242, ADR 0243, ADR 0255, ADR 0263, ADR 0266, ADR 0270, ADR 0272, ADR 0323); first-use markers belong only to installs first opened after ADR 0194, and every marker is stored in `settings` as sent only once it is delivered.
Signed in to Bestboy, on any terms, each count carries the account as `sha256(<site>:<user.id>)`; signed out it carries `sha256(<site>:install:<uuid>)`, one random ID per install, made only while the switch is on and deleted when it turns off, `malini_desktop_stats_off` goes once, with no id, when the switch turns off, and a count waits for `/api/me` once its last answer is an hour old, or five minutes after a failed one (ADR 0209, ADR 0219, ADR 0243).
Only a packaged build and the `pnpm dogfood` window send, to the public bestboy.dev site committed in `usage-data.ts`, which `MAIN_VITE_LOGDASH_SITE` overrides; error names also need `MAIN_VITE_LOGDASH_API_KEY` in `apps/malini/.env` (see `.env.example`) or the release job, a plain `pnpm dev` sends nothing, and the e2e harness and the vitest main project turn it off with `MALINI_USAGE_DATA=off` (ADR 0245).
Malini keeps the user's `claude` current by running `claude update` at launch, every six hours and as the model picker or Settings, Accounts opens, plus the package manager upgrade or `claude install` it asks for, calls Claude Code and those tools make and not Malini (ADR 0220); `MALINI_CLAUDE_UPDATES=off` stops it, and the vitest main project and every launcher set it.
Update checks go to GitHub Releases, from `src/lib/app/platform/updates.ts`, only in a packaged build that carries `app-update.yml`; `pnpm dev`, the e2e harness and `pnpm dist` never check.
Your stats go to your Bestboy profile at bestboy.dev, from `src/lib/stats/platform/`, only after you turn on **Publish my stats**; the account is optional, and `MALINI_BESTBOY_ORIGIN` points an unpackaged build at a local platform.
A project you turn on in Profile goes to bestboy.dev with `PUT /api/projects`, from `src/lib/stats/platform/projects.ts`, signed in to Bestboy and without **Publish my stats**: only its link, its runs per day and the start of its `CHANGELOG.md`, never the repository's name (ADR 0233).
The extension marketplace is read from bestboy.dev, from `src/lib/extensions/platform/marketplace.ts`, only while Tools, Marketplace or Profile is open or something is installed, and a package goes up with your Bestboy token only when you press **Publish** (ADR 0142, ADR 0146).
Provider model lists come from models.dev, from `src/lib/shared/providers/platform/models-dev.service.ts`, at launch and at most hourly as the model picker or Settings, Accounts opens; `MALINI_MODELS_DEV_URL` points an unpackaged build at a local catalog (ADR 0157).
Saving an OpenCode key sends one-token messages to opencode.ai's Go endpoint, from `src/lib/shared/providers/platform/opencode-plan.ts`, to learn whether the key runs Go or Console, and stores that plan so the picker lists only its models; `MALINI_OPENCODE_PROBE_URL` points an unpackaged build at another origin (ADR 0165).
That Go key's usage is read from `https://opencode.ai/zen/go/v1/usage`, from `src/lib/shared/providers/platform/opencode-usage.ts`, when a chat opens with an OpenCode model picked or its usage panel opens, at most once a minute, and only on the Go plan; the same `MALINI_OPENCODE_PROBE_URL` covers it (ADR 0195, ADR 0196).
A ChatGPT plan reaches `auth.openai.com` and `api.openai.com`, from `src/lib/shared/providers/platform/chatgpt/`, only after you press **Continue with ChatGPT**, and the token never leaves the main process, whose proxy on `127.0.0.1` Claude Code calls; `MALINI_CHATGPT_ISSUER` and `MALINI_CHATGPT_RESOURCE` point an unpackaged build at a fake (ADR 0166).
A DeepSeek or OpenCode chat reaches its provider from the main process too, through `src/lib/shared/providers/platform/key-proxy.ts` on `127.0.0.1`, which swaps in the saved key on each request, so Claude Code and its commands hold only that proxy's launch secret (ADR 0217).
A GitHub CLI that is missing or cannot run makes Malini download the pinned `gh` release zip from `github.com/cli/cli` at launch, from `src/main/process/gh-install.ts`, check its sha256 and put it in `<appData>/vendor/gh`, once per launch, and **Try again** repeats it (ADR 0218, ADR 0242).
A Claude Code the check finds missing, never one it cannot check, makes Malini download the latest release from `downloads.claude.ai/claude-code-releases` at launch, from `src/lib/shared/providers/platform/claude-install.ts`, check its sha256 against the release manifest and run its `claude install`, once per launch, and **Try again** repeats it (ADR 0218, ADR 0242).
A widget with an `http` source sends one request to the site its file names, from `src/lib/widgets/platform/widget-sources.ts`, only while its board is on screen, following no redirect; with `oauth`, from `src/lib/widgets/platform/widget-oauth.ts`, it reads that site's OAuth metadata when the agent saves it, registers Malini with the sign-in server the metadata names and trades the code for a token there when you press **Connect**, and renews the token there as it reads; the token, sealed in `widget_connections`, goes only to the widget URL's own site (ADR 0305).
Everything else on GitHub is reached through the `gh` CLI.

## Rule 1 - A claim of "done" requires native evidence.

Nothing is done on the strength of a unit test, a scorecard, or a component rendering in isolation.
It is done when the flow completes in the built app or the `pnpm dev` window, proven by a screenshot of that window and a clean console for the interaction.
Capture the app's own window only, never the full screen: `shot` in the `test-malini-app` skill takes it with Electron's `capturePage()`, which works inside Malini's sandbox.
If you defer something, say so with the reason.
Do not report it closed.

## Rule 2 - Never validate the product with fake data.

Manual and native validation always uses the real platform and real user data.
Fakes exist for the automated tiers only.

## Rule 3 - Test system behavior, never rendering.

Never assert on class strings, colors, spacing, motion timing, or a `.svelte`/`.css` file's text for any of those.
Design-token discipline is lint: `packages/eslint-plugin-hyper-ui` enforces it on every file at edit time.
Accessible names, roles, and `aria-current` are behavior; assert them by role and name in Playwright.
Behavior, wiring included, is tested end to end against the fake bridge; unit tests cover only pure functions and the main process on real SQLite, and never mock malini's own modules (`.agents/rules/frontend/testing.mdc`).

## Rule 4 - The main process is the platform, the renderer never touches Node.

`contextIsolation` and `sandbox` stay on.
The renderer reaches the main process only through the typed API that `src/preload` exposes on `window.malini`.
Only infrastructure services call it, through `invoke` and `onPlatformEvent` in `$shared/port`.
No `remote`, no `nodeIntegration`, no raw `ipcRenderer` outside the preload.

## Rule 5 - Never put the app in front of the user.

The user keeps working on this machine while agents test.
Every app an agent launches runs in background mode (`MALINI_BACKGROUND_WINDOW=1`): one pixel at the screen edge, behind every window, never focused, no Dock icon, no GPU, and it quits once the process that launched it is gone, or is killed 15 seconds later (ADR 0258, ADR 0259).
The e2e harness and `.agents/skills/test-malini-app/scripts/malini.mjs` set it; any other launcher must set it too.
Never run `pnpm dev` or `pnpm start`, and never pass `{ foreground: true }`, unless the user asks to watch.
`apps/malini/tests/e2e/window.spec.ts` fails when a test run's window covers more than one pixel column of any display.

## Layout

Code lives in vertical domain slices under `apps/malini/src/lib/<domain>/`.
A slice holds its renderer layers (`domain`, `application`, `infrastructure`, `presentation`) and its main-process code (`platform/`).
Other domains see it only through `<domain>.api.ts` (renderer) and `<domain>.platform.ts` (main process).

| Domain                 | What it owns                                                                                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`                  | shell, sidebar, layouts, pages, routes; may use every other domain                                                                                                                            |
| `chat`                 | transcript, composer, prompt queue, sessions and runs, checkpoints                                                                                                                            |
| `pull-requests`        | pull request state, shipping and its GitHub reader, top-bar status                                                                                                                            |
| `automations`          | automations, triggers and Thens, runs and their runner, event log, reconciler, Automations page                                                                                               |
| `skills`               | skill usage and on/off switches in Claude settings, an automation's skills                                                                                                                    |
| `extensions`           | marketplace and installs, extension runtime, host adapters, inspector, opened files                                                                                                           |
| `browser`              | browser tabs in the inspector and the agent's browser tools                                                                                                                                   |
| `stats`                | resource readout, stats panel, what keeps running, share cards, your public profile                                                                                                           |
| `scratchpad`           | a repository's scratchpad, on its page and in its sidebar hover card: a notepad with checkbox lists, ideas that move into new workstreams, Share internally through a private plan repository |
| `secrets`              | secrets by name: the keychain adapter, requests on a card in the chat, Tools                                                                                                                  |
| `brain`                | the second brain: its repository and workstream, capture to the log, landing on main                                                                                                          |
| `widgets`              | the inspector's widget board: widget files, their sources and readings, the chat's widget card                                                                                                |
| `$shared/repositories` | shared domain: repositories, clones, workstreams and their lifecycle                                                                                                                          |
| `$shared/providers`    | shared domain: model catalog, model ids, provider auth, capabilities                                                                                                                          |
| `$shared/sounds`       | shared domain: the sounds Malini plays, your picks and your own recordings                                                                                                                    |

`src/main` is node bootstrap only:

```
apps/malini/src/main/
  index.ts            boot: opens the database, builds MainContext, calls registerModules
  context.ts          MainContext: db, commands, events, appDataRoot, resourcesRoot, isDev, appVersion
  ipc/registry.ts     CommandRegistry: define('<domain>.<verb>', handler), typed by $contract
  events.ts           EventBus: emit(channel, payload), subscribe(channel, fn), typed by $contract
  modules.ts          boot order: one register<Domain>(context, deps) call per domain platform
  storage-name.ts     runs first: keeps the data folder and keychain item at lowercase malini (ADR 0033)
  db/                 driver (node:sqlite), migrations, open, rows
  git/ docker/ process/ fs/ errors.ts   shared node plumbing for the platform folders
```

Command names are `<domain>.<verb-kebab>` (`chat.send-prompt`), event channels `<domain>:<event-kebab>` (`chat:agent-event`).
Both are declared once in `$contract` and checked on both sides by `pnpm check`.
Every event channel has one description and the `facts` an automation sees of it in `$contract/event-catalog.ts`; `pnpm --filter malini generate:contract-reference` turns them into `$contract/contract-reference.generated.ts` and `apps/site/content/reference/events.md`, and `pnpm check` fails when either is stale.
A channel's catalog entry also lists the `values` its state fields can hold, and a new trigger on any other value is refused (ADR 0201).

`.agents/rules/frontend/layout.mdc` has the full tree and `.agents/rules/frontend/cross-domain-imports.mdc` the import rules.
`@malini/desktop/domain-boundaries` enforces both at `error`.

## Running

```sh
corepack enable pnpm           # once; package.json pins pnpm 12 and pnpm 10 cannot self-switch to it
pnpm install
pnpm dev                       # electron-vite dev: main, preload and renderer with HMR
pnpm dogfood                   # the user's daily Malini: runs this checkout of main and applies every merge as it lands; Resume continues the turns a restart cuts
pnpm --filter malini test:e2e   # builds, then Playwright launches the app
pnpm dist                      # unsigned .app under apps/malini/release/
pnpm --filter malini test:update   # signed builds update themselves from a local feed
pnpm --filter @malini/site build   # the static site under apps/site/build/malini
pnpm --filter malini dev:demo   # the renderer in a browser on demo data, as the landing page embeds it
pnpm --filter @malini/site generate:og-image   # re-renders the site's Open Graph image from its hero
pnpm --filter @malini/site generate:readme-hero   # retakes .github/readme/hero.webp and hero-light.webp from the site's hero, its loupe looping
```

Commit subjects and PR titles are Conventional Commits.
A squash merge makes the title the commit subject, and a `feat`, `fix` or `perf` on `main` ships a release (`docs/packaging.md`).

## Dependencies

`pnpm-workspace.yaml` sets `minimumReleaseAge` to two days: pnpm will not resolve a version published more recently, so a bump lands only once a release has survived that long.
Shared versions live in the catalog there, each hold-back with its reason next to it.
Bump with `pnpm update -r` and read `pnpm outdated -r`; anything still listed is held on purpose or too young.

## Typing

Every package extends `tsconfig.base.json` at the root: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`.
Plain JavaScript (`.mjs` scripts, the eslint plugin) is checked too, through `checkJs` and JSDoc types.
No `any`, no `@ts-ignore`, no `@ts-expect-error` in product code; a guard beats a non-null assertion.
`pnpm check` runs every package's check.

## Decisions

`docs/adr/` records why Malini is built the way it is, one architecture decision per file.
A change that makes or reverses one is done only once its ADR is written with the `adr` skill.

## Rules

The full rule set is in `.agents/rules/`.
Read the rule for the area you touch.

| Area                               | Rule                                       |
| ---------------------------------- | ------------------------------------------ |
| Agent behavior, git, scratch files | `agent-behavior.mdc`                       |
| Parallel subagents                 | `agent-parallel-subagents.mdc`             |
| Where code lives                   | `frontend/layout.mdc`                      |
| Renderer conventions               | `frontend/default.mdc`                     |
| Cross-domain imports               | `frontend/cross-domain-imports.mdc`        |
| Domain layer                       | `frontend/layers/domain-layer.mdc`         |
| Application layer                  | `frontend/layers/application-layer.mdc`    |
| Infrastructure layer               | `frontend/layers/infrastructure-layer.mdc` |
| Presentation layer                 | `frontend/layers/presentation-layer.mdc`   |
| Platform layer                     | `frontend/layers/platform-layer.mdc`       |
| Renderer shell and runes           | `frontend/electron-vite.mdc`               |
| hyper-ui                           | `frontend/hyper-ui.mdc`                    |
| Events                             | `frontend/eda.mdc`                         |
| Tests                              | `frontend/testing.mdc`                     |

**Rule 0, everywhere: no comments in code.**
If a comment feels needed, the code is wrong.
Rename, extract, or restructure.
The one prose exception is a single-line `ponytail:` comment, described below.
Every lint rule runs at `error`.

## Code: lazy senior developer

Lazy means efficient, not careless.
The best code is the code never written.
Lazy means less code, not less effort: understanding, root cause, and verification still get full effort.

Understand the problem first.
Read the task and the code it touches, and trace the real flow end to end.
Then stop at the first rung that holds:

1. Does this need to be built at all? (YAGNI)
2. Does it already exist in this codebase? Reuse the helper, util, or pattern that is already here.
3. Does the standard library do this? Use it.
4. Does a native platform feature cover it? Use it.
5. Does an already-installed dependency solve it? Use it.
6. Can this be one line? Make it one line.
7. Only then: write the minimum code that works.

Bug fix = root cause, not symptom.
A report names a symptom.
Grep every caller of the function you touch and fix the shared function once.
One guard there is a smaller diff than one per caller, and a fix on only the path the ticket names leaves sibling callers broken.

Rules:

- No abstractions or boilerplate that nobody asked for.
- No new dependency if you can avoid it.
- Deletion over addition. Boring over clever. Fewest files possible.
- Shortest working diff wins, but only once you understand the problem.
  The smallest change in the wrong place is not lazy, it is a second bug.
- Complex request? Ship the lazy version and question it in the same response: "Did Y, it covers X. Need full X? Say so."
- Two stdlib options of the same size? Pick the one that is correct on edge cases.
- Mark deliberate simplifications that cut a real corner with a known ceiling (global lock, O(n²) scan, naive heuristic) with a `ponytail:` comment.
  Name the ceiling and the upgrade path.

Never lazy about:

- Understanding the problem. A small diff you do not understand is laziness dressed up as efficiency.
- Input validation at trust boundaries, error handling that prevents data loss, security, and accessibility.
- Calibration that real hardware needs. A clock drifts, a sensor reads off.
- Anything explicitly requested.
- Tests. Lazy code without its check is unfinished.
  Non-trivial logic leaves ONE runnable check behind: the smallest thing that fails if the logic breaks (an assert-based self-check or one small test file, no frameworks, no fixtures).
  Trivial one-liners need no test.

## Code conventions

Runes-only Svelte 5.
Design tokens only, from `@malini/hyper-ui` (`$hyper-ui` alias): import the folder module `$hyper-ui/components/<kebab-name>`, never a `.svelte` path inside it.
Icons are `<Icon name="…" />` from `$hyper-ui/icons`; a glyph the pack lacks is drawn with the `draw-icon` skill.
Every domain has the layers `domain` / `application` / `infrastructure` / `presentation` in the renderer and `platform` in the main process.
US English everywhere, including identifiers.
"Our brand voice" is Bestboy's, and every line of copy a user reads, in the app or on the site, speaks it (ADR 0154).
Before you write, rewrite or judge any, read and follow the `deadpan-copy` skill in the private `bestboyhq/brand`: `gh api repos/bestboyhq/brand/contents/skills/deadpan-copy/SKILL.md --jq .content | base64 -d`.
Tabs, single quotes, 100 columns (`pnpm format`).
Never edit a `*.generated.ts` file; edit its source and rerun the generator.
