# Packaging

`pnpm dist` builds an unsigned `Malini.app` under `apps/malini/release/`.
It carries no update feed, so it never updates itself.

## What ships

`electron-vite` bundles the main process, the preload and the renderer into `out/`, dependencies inlined, so the packaged app carries no `node_modules` and pnpm's isolated layout never reaches electron-builder.
`apps/malini/package.json` therefore has no `dependencies` block, and adding one would break that.

The repository extension is imported as a module and rides inside the renderer bundle, so it needs no packaging of its own.

## The agent bridge

The bridge is the one thing electron-vite cannot bundle: it runs as a child process on Electron's own binary with `ELECTRON_RUN_AS_NODE=1`, so `selectBridgeScriptPath` (in `src/lib/chat/platform/agent/service.ts`) reads it from `resourcesPath/agent-bridge/cli.js` at run time.
`pnpm dist` builds the bridge first, and `extraResources` copies `packages/agent-bridge/dist` there with the bridge's `package.json` beside it.

The bridge's runtime dependencies, the Claude Agent SDK and `zod`, are resolved out of pnpm's symlink farm into `dist/node_modules` by `scripts/copy-runtime-dependencies.mjs`.
electron-builder drops a `node_modules` folder at the root of an `extraResources` source, so `dist/node_modules` is copied by its own entry.
The SDK's platform binaries are overridden away in `pnpm-workspace.yaml`, because the bridge always runs the user's own `claude`.

## The GitHub CLI

Malini reaches GitHub through `gh` (ADR 0014), and a Mac may not have it, so the app carries its own.
`scripts/fetch-gh.mjs` downloads the `gh` release pinned by `GH_VERSION` for macOS arm64, refuses it unless its sha256 matches `GH_SHA256`, and unpacks `bin/gh` and its `LICENSE` into `apps/malini/vendor/gh`, which git ignores.
`pnpm dist`, `release` and `test:update` run it before electron-builder, and `extraResources` copies the folder to `Resources/vendor/gh`.
At boot the main process appends `Resources/vendor/gh/bin` to `PATH`, so a `gh` the user installed still comes first.
To move to a newer `gh`, change `GH_VERSION` and `GH_SHA256` together, taking the hash from the release's `checksums.txt`.

## RTK

Malini shortens what an agent's commands print with RTK, in the Apache-2.0 `rtk-oss` build (ADR 0248).
`scripts/fetch-rtk.mjs` downloads the build pinned by `RTK_VERSION` for this machine, refuses it unless its sha256 matches its row in `RTK_BUILDS`, and puts `bin/rtk`, its `LICENSE` and a `VERSION` file into `apps/malini/vendor/rtk`, which git ignores.
`pnpm dist`, `release` and `test:update` run it before electron-builder, `pnpm dogfood` runs it after `pnpm install`, CI runs it before the package tests, and `extraResources` copies the folder to `Resources/vendor/rtk`.
The bridge gets that path in `MALINI_RTK_BINARY`, and a missing binary only means commands print in full.
RTK keeps its history in `~/Library/Caches/malini-rtk`, and the Stats panel reads it there (ADR 0311).
Malini never downloads RTK at run time, and never ships the default `rtk` build or `rtk-proxy`, which are BUSL-1.1.
To move to a newer RTK, change `RTK_VERSION` and every sha256 in `RTK_BUILDS` together, taking each hash from the release's `checksums.txt`.

## Licenses

`extraResources` ships Malini's `LICENSE` and the root `NOTICE`, which names every third-party component with its license and copyright line.
Each bundle in `out/` carries a `THIRD_PARTY_NOTICES.txt` with the license of every npm package whose code or assets it contains, generated at build time by `scripts/third-party-notices.mjs`.
The build fails when a bundled package declares no license, or when `NOTICE` has no line starting with its name: add the package there with its license and copyright line.
electron-builder moves Electron's `LICENSE.electron.txt` and Chromium's `LICENSES.chromium.html` into `Contents/Resources`.
The About panel shows the copyright, the AGPL notice, the source link, and these credits, from `aboutPanel` in `src/lib/app/platform/menu.ts`.
The SDK carries its own `LICENSE.md` inside `agent-bridge/node_modules`, `gh` its MIT `LICENSE` inside `vendor/gh`, and RTK its Apache-2.0 `LICENSE` inside `vendor/rtk`.
The sounds in `src/renderer/public/sounds` ship with their `LICENSE.md`, which credits each file and links its license, and the Apache 2.0 text beside it.
`pnpm licenses list -r` lists every dependency in the workspace with its license; anything copyleft, non-commercial, or unlicensed needs a decision before it ships.

## Releases

Every push to `main` runs `apps/malini/scripts/version.mjs`, which reads the Conventional Commit subjects since the last `v*` tag.
A breaking change (`!` or a `BREAKING CHANGE:` footer) bumps the major, a `feat` the minor, a `fix` or `perf` the patch; anything else releases nothing.
The first release is `0.1.0`, and `package.json`'s version is a placeholder CI overwrites.
`.github/workflows/pr-title.yml` keeps PR titles in that shape, since a squash merge makes the title the subject.

The `release` job signs with the Developer ID certificate and notarizes the app and the disk image, while the tests still run.
The hardened runtime gets `build/entitlements.mac.plist`: electron-builder's defaults plus `com.apple.security.device.audio-input`, so recording a sound can ask for the microphone, and `NSMicrophoneUsageDescription` says why.
It then opens the signed build once with `scripts/packaged-smoke.mjs` and waits for it to boot to Repositories.
The `update` job runs `pnpm --filter malini test:update` on its own runner at the same time, when a file the test covers changed since the last release (ADR 0081).
Once the release passes and no check or test of the push failed, the `publish` job runs `gh release create` with the dmg, the zip and `latest-mac.yml`.
It then starts `site.yml`, so the site's changelog, prerendered from GitHub Releases, lists the new release (ADR 0342).
They need the repository secrets `CSC_LINK` (the base64 `.p12`), `CSC_KEY_PASSWORD`, `APPLE_ID` and `APPLE_APP_SPECIFIC_PASSWORD`.
The bundle takes the product name from `productName` in `apps/malini/package.json`, `Malini`, while every file a release publishes keeps the lowercase identifier: `electron-builder.yml` spells out `artifactName` for both targets (ADR 0033).
The dmg is named `malini-arm64.dmg`, without a version, so `releases/latest/download/malini-arm64.dmg` always serves the newest release; the README's download button links there.
The zip is named `malini-<version>-arm64-mac.zip`, and `latest-mac.yml` points the update feed at it.
`pnpm --filter malini release` builds the same artifacts locally, signed with the keychain's Developer ID and notarized only when `APPLE_KEYCHAIN_PROFILE` is set.

## The disk image

The dmg mounts as `Malini` and opens on `build/background.png` and its 2x twin, which `pnpm --filter malini generate:dmg-background` renders from `build/background.html` in Electron.
To change the window, edit the HTML, rerun the command, and commit all three files.
Finder draws an icon's label in black over any background, so the white pills sit where it puts the labels of the icons at (130, 220) and (410, 220).
The window is the image's size with the title bar inside it, so the bottom 33 points never show.
Finder shows `.background.tiff` and `.VolumeIcon.icns` to anyone who shows hidden files, so `dmg.contents` parks both at y 1000, below the window.
That takes the `position` type electron-builder 27 adds, and `patches/` adds it to the schema of electron-builder 26 until then.

## Updates

`electron-builder.yml` publishes to GitHub Releases and bakes the feed into the app as `app-update.yml`.
`src/lib/app/platform/updates.ts` checks on launch, every hour and on wake, and downloads in the background; Squirrel.Mac verifies the Developer ID signature and installs the update when Malini quits.
It keeps checking once an update is staged, and stages a newer release over it, since `main` can ship several releases a day.
The app menu offers only Check for Updates…; every update status shows at the bottom of the sidebar and never in a dialog.
A check you asked for shows there as checking, downloading, up to date or failed with Retry, a check of its own stays silent, and once an update is staged Restart to update checks once more and installs the newest release.
Squirrel cannot replace an app outside an Applications folder, so a packaged Malini started elsewhere offers to move itself there.

`pnpm --filter malini test:update` builds 0.0.1, 0.0.2 and 0.0.3 under their own name and app id, serves them from a local feed, and proves both paths: quitting 0.0.1 with 0.0.2 staged installs 0.0.2, and Restart to update, once the feed has moved on to 0.0.3, installs and relaunches 0.0.3.
In between, 0.0.2 picks Check for Updates… against a slowed, then failing, then newer feed, and the sidebar shows checking, up to date, failed with Retry, and the download of 0.0.3.
0.0.1 carries the lowercase product name, the way every release before the rename shipped, and 0.0.2 the capitalized one, so the run also proves that an installed lowercase bundle takes the renamed update in place and that 0.0.2 opens the data folder of 0.0.1 and decrypts a secret 0.0.1 sealed.
The builds carry `MALINI_BACKGROUND_WINDOW` in `LSEnvironment`, so the relaunched app stays behind every window too.
It needs a Developer ID identity in the keychain, because Squirrel installs only signed updates.
