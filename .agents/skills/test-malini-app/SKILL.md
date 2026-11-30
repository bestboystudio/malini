---
name: test-malini-app
description: Verify a Malini change in the real Electron app and capture native evidence. Use for native validation, reproducing a bug end to end, and screenshots of the app window.
---

# Test the Malini app

Native validation means the real platform and real data in the built app: the user's own `claude` login, real repositories, a native screenshot of Malini's window, and a clean console.
Automated tiers with fakes (`tests/e2e`, vitest) are a different job; their rules live in `.agents/rules/frontend/testing.mdc`.

A screenshot of real data is evidence for the chat only: the user's repositories, workstreams, prompts and accounts are private.
Never put one in the README, `docs/`, `.github/readme/`, `apps/site`, or anything else that ships or gets published.
Product images come only from a sandbox profile whose repositories, workstreams and prompts are a throwaway demo made for that image.

## Build what you run

```sh
corepack pnpm build
```

The launcher runs `apps/malini/out/` and the bridge from `packages/agent-bridge/dist/`, never the sources, and the app build needs every workspace package built first.
After that, rebuild what you changed (`corepack pnpm --filter malini build` for the app), or the screenshot shows the old code.

## Use a sandboxed profile

The live profile is `~/Library/Application Support/malini`, and its checkouts are in `~/malini`; `pnpm dev` and the installed app both write there.
Every run gets its own profile outside the worktree, at `$P` below, which is where `launch(topic)` points the app, and keeps its checkouts in `$P/checkouts`.
The single-instance lock is per profile, so the sandbox runs beside the user's own Malini.
The real `HOME` stays, so the bridge reaches the user's `claude` login and git config.

Add real repositories through the app's own UI in the sandbox.
When the bug needs existing history, snapshot the live database before the first launch:

```sh
P=$(realpath "${TMPDIR:-/tmp}")/malini-profile-<topic>; mkdir -p "$P"
sqlite3 ~/Library/Application\ Support/malini/malini.sqlite ".backup '$P/malini.sqlite'"
```

A sealed value, such as a provider's API key or a repository's secret, opens only in the binary that sealed it: the keychain trusts the daily Malini's `Malini.app`, which `scripts/dev-bundle.mjs` builds, and this worktree's plain `Electron.app` reads "cannot be read. Save it again in Settings.".
Pass that binary as `launch(topic, { executablePath })` to run this worktree's code with the user's saved keys, and never ask the user for a key Malini already holds.
Its path is in the lock of the running Malini: `ps -p "$(readlink ~/Library/Application\ Support/malini/SingletonLock | sed 's/.*-//')" -o comm=`, which needs the command outside the sandbox.
To bring in only the keys, copy the `api_key` and `plan` of `model_providers` from the snapshot into a fresh profile's database.

The app looks for workstream checkouts in `$P/checkouts`, so the snapshot alone shows every workstream without its checkout.
Copy the checkouts in too and repoint their git metadata at the copies.
Skip each workstream's `.context` and `node_modules`: the sandbox needs neither, and copying them once grew a profile to 1.5 million files.
Clone `workstreams/.kept` as it is: an archived workstream keeps its `.context` and the files its chats showed there, and without it a restored chat's screenshots answer 404.
Copy the retired lead space too: the chats Malini archives at boot (Home and organization chats, ADR 0198) are worktrees of it, and the sweep would otherwise run in the live one.
A workstream of a repository opened from a folder keeps its link to that folder, so the loop never writes into the user's own repository.
The loop drops each copied worktree entry that still names a folder outside the profile, such as a worktree Claude Code made elsewhere: the move at launch runs `git worktree repair`, which would otherwise write into that real worktree.

```sh
A=~/Library/Application\ Support/malini; L=~/malini; C="$P/checkouts"
mkdir -p "$C/workstreams"
cp -cR "$L/repositories" "$C/"
cp -cR "$A/lead-space" "$P/"
for ws in "$L"/workstreams/*/; do
	rsync -a --exclude=.context --exclude=node_modules "$ws" "$C/workstreams/$(basename "$ws")/"
done
cp -cR "$L/workstreams/.kept" "$C/workstreams/"
find "$C/repositories" "$P/lead-space" -maxdepth 6 -path '*/.git/worktrees/*/gitdir' |
	while read -r admin; do
		g=$(cat "$admin"); ng="${g/#"$L"/$C}"; ng="${ng/#"$A"/$P}"
		if [ "$ng" != "$g" ] && [ -f "$ng" ]; then
			echo "$ng" > "$admin"; echo "gitdir: ${admin%/gitdir}" > "$ng"
		else rm -rf "${admin%/gitdir}"; fi
	done
sqlite3 "$P/malini.sqlite" "update projects set repo_path = replace(repo_path, '$L', '$C');
	update projects set repo_path = replace(repo_path, '$A', '$P');
	update workstreams set path = replace(path, '$L', '$C');
	update connected_repositories set local_path = null where local_path not like '$C%';
	update automation_definitions set trigger_mode = 'off' where trigger_mode != 'off';
	delete from agent_deliveries;
	delete from workstream_ship;"
for repo in "$C"/repositories/*/base; do
	git -C "$repo" config url."https://sandbox-never-pushes.invalid/".pushInsteadOf https://github.com/
done
```

Rewrite those paths before the first launch: `projects.repo_path` is absolute, and a new workstream otherwise branches off the user's live repository.
A repository opened from a folder keeps that folder in `connected_repositories.local_path`, which wins over the copy; clearing it makes the sandbox use its own clone.
Turn every automation trigger off and drop queued prompts, or the sandbox runs the user's automations and delivers their prompts in the copies.
Empty the merge queue too: a snapshot keeps the user's queued pull requests, and the sandbox would mark them ready, push to them and merge them on GitHub.

Block pushes from the copies: each copy tracks the user's real branch on GitHub, so a **Draft**, a **Merge** or an agent's push from a copy lands there.
The `pushInsteadOf` rewrite sends every push from the copies to an unreachable host, while fetches still reach GitHub.
It also fails Malini's origin check, so **Draft**, **Merge** and a prompt that continues a merged workstream stop with "workstream origin no longer matches the selected GitHub repository".
Continuing a merged workstream deletes its branch on GitHub, so continue only one whose branch GitHub already removed (`git ls-remote origin refs/heads/<branch>` prints nothing), or ask the user first.
Send prompts and commit only in workstreams created inside the sandbox; a flow that has to push unsets the rewrite for that run.

## Drive and capture

`scripts/malini.mjs` exports `launch(topic, { foreground, executablePath, temp })`.
It returns the Playwright `page`, the Electron `app`, `errors` (console and page errors), `shot(name)`, and `close()`.
`shot` waits for transitions to settle, then captures Malini's own window with Electron's `capturePage()` into `.context/<name>.png`, at 1x so a Retina capture costs a reader a quarter of the tokens.
The window's own capture holds only the still the renderer keeps behind a browser tab, so `shot` paints each shown tab from that tab's own capture.
It needs no screen recording permission, so it runs inside Malini's sandbox, where `screencapture` cannot.

Write the flow as `$P/flow.mjs`, importing the launcher by its absolute path, and run it with `node`:

```js
import { launch } from '<worktree>/.agents/skills/test-malini-app/scripts/malini.mjs';

const malini = await launch('model-picker');
try {
	await malini.page.getByRole('button', { name: /^Model: / }).click();
	await malini.shot('model-picker-open');
} finally {
	console.log(malini.errors);
	await malini.close();
}
```

The window shows the theme the user is in: `launch` reads `MALINI_THEME`, which Malini sets for its agents, and follows the system without it.

`launch` sets `TMPDIR` to `$P/tmp`, and the model that names chats and services reads that folder as its working directory, so a name can borrow "malini profile" from the path.
To judge a name the way a user's Mac makes it, pass `{ temp: mkdtempSync(join(tmpdir(), 'tmp.')) }`, a folder whose path carries no words, like `/var/folders/…/T`, and remove it after `close()`.

Locate by role and accessible name, and wait on the state the user would see, never on a timeout.
Playwright's `click()` may scroll the transcript to reach its target, which unpins it the way a user scrolling up would; when the flow depends on scroll position, click at the target's box with `page.mouse.click`.

The window runs in the background by default: it sits behind every other app with one pixel on screen, never takes focus or clicks, and `shot` still captures all of it.
The user keeps working while you test.
Pass `{ foreground: true }` only when the user asks to watch.

## Done

- Every state the change touches has a screenshot, and you have read each one back.
  Inspect it like a picky designer: clipping, alignment, overflow, truncation, stray scrollbars, wrong copy.
  Fix what looks off, even when it is not yours.
- `errors` is empty for the interaction.
- The screenshots are embedded in your final reply.
- Every app you launched is closed.
  Stop only the processes you started, by their PID; a pattern kill takes the user's own Malini down with yours.
- The profile you made is removed: `rm -rf "$P"`.
