---
title: Chat
description: How a Malini chat runs Claude Code - queue or steer prompts, pause on limits and outages, keep working with the lid closed, plan mode, agent access, model and effort per prompt, model presets, undo, edit, and fork.
---

Every chat runs your own Claude Code, through the Claude Agent SDK, inside the chat's workstream.
It keeps running between prompts, so your MCP servers stay connected.
It restarts after 10 idle minutes, when you change the access, mode, report, skills or context window or switch Claude accounts, and when `CLAUDE.md`, your Claude Code settings, `.mcp.json` or the MCP servers in `~/.claude.json` change.

## Work a chat starts

A chat starts workstreams with [`workstreams_create`](/malini/docs/agent-tools.md#work-it-started-runs-on-its-own), in its own repository or in another one Malini has.
Each is a [workstream](/malini/docs/workstreams.md) with one repository and one prompt, so everything a chat delegates is work you can see and checks gate every merge.

- A workstream a chat starts runs on its own, like one you started.
  Its row lights up, plays the sound and sends a notification when it finishes, needs you or fails, and its approvals and questions wait in its own chat.
- Its first prompt says **Prompt from** and names the chat; nothing else on screen links the two.
- Its turns stay out of the chat that started it.
  Only when that chat's agent asked to hear back, with `wake: true`, does the report of the turn its prompt started arrive there, as a prompt.
- The agent in that workstream reads the checkouts of the other workstreams the same chat started.

## Queue or steer

<!-- demo docs-queue 560
<kbd>↵</kbd> waits its turn. <kbd>⌘↵</kbd> cuts in
- Press <kbd>↵</kbd> to queue the draft
- Type anything, then <kbd>⌘↵</kbd>
- Click the square to stop
-->

- **↵** sends a prompt, or queues it after the current run.
  Edit, reorder, or delete what is queued; **↵** saves an edit and **⇧↵** adds a line.
- An [automation](/malini/docs/automations.md#run-an-automation) run from the chat, by you or the agent, shows as a line under the inspector until it finishes, never among the messages or above the composer.
- **⌘↵** steers: it interrupts the turn and sends the prompt now, while background commands keep running.
- Steering or stopping keeps what the agent already wrote, marked **Run cancelled**.

A run stays open while its background commands and subagents run, and you can stop each one.
A background command runs as long as the agent's timeout for it, at most 12 hours, so a dev server lasts the working day; then Claude Code stops it and tells the agent.
A prompt sent while a run only waits on them takes the run over, and they keep running, unless you changed the access, mode, report or skills: then Claude Code restarts and they stop.
A turn that ends with its report while only background commands run, such as a dev server, shows that report at once and ships its commit.
Its chat, tab, top bar and sidebar row then read as done, not running, while the commands go on.
A turn that ends with no report while a command it started runs, such as a test suite the agent waits for, is not done: the chat keeps working and tells you nothing until the agent goes on and reports.
A prompt you send during that wait gets its answer, and the chat still works until a turn reports, then tells you once.
A command that an earlier turn reported and left running never keeps a later turn working, so a question about a running dev server gets its answer as done.
When the agent goes on once one of them ends, the end of that turn counts as a turn too: it reports, ships its commit, and hands the chat what waited for it.
Whatever closes that run later, stopping it, quitting, a crash, merging main into the workstream or archiving it, leaves it done, and Malini does not resume it on the next start.

## Your draft keeps the cursor

What you type lands in the composer.
A run starting or ending, a chat loading, a question, a secret request or a file the agent opens never takes the cursor from a draft.

- A question or an automation's request that arrives while the draft has text waits in a row under it, **1 question needs you**, until you press **Answer**.
- A file the agent opens while you type opens as a tab beside the chat, not in front of it.
- **↵** pressed while a chat still loads sends once it is ready.
- When a document, a menu or a dialog you opened closes, the cursor is back in the composer.
- **↵**, **⌫** and the arrows edit the draft after a click elsewhere; a control you reached with **Tab** keeps them.

## Limits and outages

Claude Code already tries again up to 10 times when Claude's API is overloaded, fails, limits requests or can't be reached.
When a turn still stops on a limit or an outage, Malini pauses it instead of failing it, and the chat shows the reason with a **Paused until** strip under it that says the time.
The reason names the chat's provider, such as Claude or DeepSeek, and so do the divider and the error below.

- A usage limit on your plan waits until the limit resets.
- A rate limit, an overloaded or failing API, or a lost connection tries again after 1, 2, 4, 8, 15 and 30 minutes, and fails after that.
- An error Malini does not recognize tries again once, after a minute.

The turn then goes on where it stopped: Malini sends your prompt again if Claude had not replied yet, and otherwise asks Claude to continue, which the chat shows as a divider, such as **Claude is back. Well rested**.
**Resume now** goes on at once, and a prompt you send replaces the pause.
An automation whose turn pauses keeps running, so a merge that waits on it loses no attempt.
A turn that only you can fix fails, and the chat shows the error with a **Run failed** strip under it: **Sign in** signs Claude Code in again, and **Try again** goes on once you fixed what the error says, such as billing, the model, or a prompt too long.
A turn that a crash, a force quit, a quit that could not pause it or **Restart agent process** cut short shows a **Run interrupted** strip, and the chat stays idle, not failed.
**Try again** goes on.
When the agent process stops answering mid-run, an **Agent process died** strip above the composer restarts it, and a chat whose agent session cannot start shows its error with an **Agent session unavailable** strip and **Retry session**.
An API key, your own endpoint, Amazon Bedrock or Google Vertex AI pause the same way, because Claude Code reports their errors in the same kinds; only a Claude plan says when its limit resets.

## Run a command from the chat

Every shell code block the agent writes has a **Run** button next to **Copy**.
It runs the command at once, in your shell, in the workstream's folder, with the same tools on your `PATH` as your terminal; the agent is not asked, and its run need not end first.
Its output opens inside the code block, under the command, as it prints, with how long it has run and its exit code once it ends.

- The command gets a terminal, so a sign-in, a password prompt or a question waits for you.
  Click the output and type: each key goes to the command, **↵** answers, and what you type shows the way a terminal echoes it.
- **Stop** sends Control-C, then ends the command if it is still running a few seconds later.
- **Run** hides while the command runs; once it ends, **Run** runs it again and replaces its output, and **×** clears it.
- The agent reads what you ran with your next prompt: each command, how it ended, and the end of its output, so "it failed, why?" gets an answer from the real output.
- Archiving the workstream or quitting Malini stops what still runs.
  A code block keeps its last output when Malini restarts, until you clear it or delete the chat.
- Full-screen programs such as `vim` or `top` do not draw; run them in your own terminal.

## Compact the conversation

Every chat and automation compacts on its own once its context fills the context window, 280K tokens instead of the model's full window, which is 1M for Opus, and the context gauge counts against it.
**Settings → Models → Context window** moves it from 100K to 1M; the mark on the slider is the recommended 280K.
A chat takes a new window with its next prompt, after any run in progress ends, and Malini's window wins over one you pick with `/autocompact` or in your Claude Code settings.
Type **/** and pick **/compact** to have the chat's Claude Code summarize the conversation so far and free up context.
Type instructions after **/compact** to say what the summary should keep.
Right after any compaction, Malini puts every message of the chat back into the agent's context, word for word: each prompt you wrote and each reply the agent gave, without the turns you undid, the newest 256 KB of them.
The summary still covers tool calls and their output, which the agent can read again.
On 16 long chats, the 280K window with every message put back cost about 76% of Claude Code's own window, and a compaction kept 86% of what mattered instead of 70%.
**Settings → Models → Optimize context** does both, and stays on until you turn it off.
Turned off, Malini sets no window and puts nothing back: Claude Code compacts at its own window, or the one you pick with `/autocompact` or in your Claude Code settings, and the agent keeps only the summary.
A compaction shows in the chat as a step, whether you asked for it or Claude Code ran out of room, and the context gauge drops once it ends.

## Trim command output

Command output is most of what an agent reads, so **Settings → Models → Trim command output** shortens it before the agent reads it.
The output of common commands, such as `git status`, `git log`, `grep`, `ls` and `gh pr checks`, reaches the agent as a short summary, and the exit code stays the same.
A chat spends fewer tokens on each command and goes further before it compacts.
The command stays as the agent wrote it: the chat shows it, and your rules, auto mode and the approval card check it, before Malini adds the filter on its way to run.
Malini filters a command only when it can put the filter in front and keep the rest as written, so `cat` still prints the whole file and your own `lint` script still runs.
A command it cannot filter, or one whose filter fails, runs unfiltered.
For one command, the agent gets the full output when it writes `RTK_DISABLED=1` in front of it.
It applies to chats and agent automations, not to the **Run** button or to workstream installs.
The filters are those of the open-source [RTK](https://github.com/rtk-ai/rtk) (Apache-2.0), built into Malini, so a note in the output can start with `[rtk]`.
It is on until you turn it off, and the next prompt of every chat follows it.
The Stats panel's **Kept out of context** card counts what it trimmed in the last 90 days, on your Mac: the tokens your agents did not read, and the commands that saved the most.

## Plan first

Plan mode writes the plan, then **Implement plan** starts the work, with a model of its own if you like.

## Model and effort per prompt

Pick Fable, Opus, Sonnet, or Haiku from Claude, a DeepSeek model, a model from OpenCode, on whichever OpenCode plan your key is on, or a GPT model on [your ChatGPT plan](#chatgpt-plan), and an effort from Low to Max, for every prompt.
The picker lists models, not providers: each model once, at its newest version, so Opus 5.5 shows and Opus 4.8 does not, while Gemini 4 Neon and Gemini 4 Argon both show, and everyone sees the same list whatever they connected.
Each row shows the icon of the provider that runs it.
A model that more than one provider runs has a chevron: point at it, or press →, to see who runs it, such as Claude and OpenCode for Opus 5.5, or ChatGPT and OpenCode for GPT-6 Luna, with what each one needs, and pick one.
The row names the model the provider you picked runs, so a family two providers sell at different versions shows the one you will get.
Type in it to filter by model or provider, and press Enter to pick the first match.
Typing also finds every earlier version a provider still sells, under **Earlier versions** with the month each came out and the icon of the provider that runs it, so `opus` finds Opus 4.8 and Opus 4.5, and `hy` finds OpenCode's Hy3.
An earlier version you pick runs like the newest one, and stays in the list right under its family.
**Save Opus 5.5 · Max as a preset** under **Presets**, at the bottom of the model menu below the models, keeps the model with its effort, and the preset shows there as **Opus 5.5 Max**.
Picking a preset sets both its model and its effort in the chat, and you can still change the effort afterwards.
Hover a preset and click the **×** at the end of its row to remove it.
Every chat keeps its own model, effort, access and report, so what you pick in one chat never changes another.
A new chat starts with the model, effort, plan mode and report you picked last, in any chat, and with the access you last picked in its workstream.
Picking another model in a chat that already ran sends your next prompt to a new chat with that model.
Turning plan mode on or off picks the planning or implementation model from **Settings → Models**, and **Implement plan** starts with the implementation model.
An automation's chat shows the model, effort and plan mode its automation ran with, so a reply you send there runs the same way unless you change it.
Send with a model that is not connected and the prompt still lands in the chat, with a strip under it that asks for what it needs: a DeepSeek or OpenCode API key, with a link to get one, a Claude sign-in, or a ChatGPT sign-in.
Connecting runs the prompt, and **Cancel** or Escape puts it back in the composer.
It waits under its strip while you switch chats or restart Malini, the sidebar marks its workstream **Needs you**, and an edited prompt rewinds its checkpoint, then waits the same way.
You can also save either key in **Settings → Providers**; Malini seals it with your Mac's keychain, your Windows account or your Linux keyring, and never shows it again.
The key never leaves Malini: Claude Code talks to a server Malini runs on your computer that only Malini's own runs can call, and that server adds the key and talks to DeepSeek or OpenCode.
OpenCode sells Go, a subscription, and Console, credits per request, and one key covers either: saving it sends OpenCode one-token messages that answer Go or Console.
A Console key lists Console's models.
A Go key lists Go's models and Console's too: a model Go sells runs on your subscription, and a model only Console sells, such as Gemini 4 Neon, uses your Console credits.
The picker puts those under **On Console credits**, marks an earlier version **Credits**, and the menu a model runs on names OpenCode's **Your Go plan** or **Console credits**.
**Check again** beside the model count asks again after you change plans, and the card names the plan only for Go: **Key saved. Your Go plan.**
DeepSeek's and OpenCode's models, and Claude's earlier versions, come from [models.dev](https://models.dev), which Malini reads at launch and at most once an hour as you open the picker or **Settings → Providers**, so a new model shows up without an update.
Each model says whether it reads images and how much context it holds; Malini lists only models that can use tools, and lists OpenCode's free models only on Go, since OpenCode keeps them to its own apps on Console.

## ChatGPT plan

A ChatGPT plan runs GPT models in Claude Code, with Claude Code's tools, subagents and plan mode, and no Codex.
Pick a GPT model, choose **ChatGPT** where the model shows who runs it, and send.
The first send asks you to sign in: **Continue with ChatGPT** opens your browser on OpenAI's own sign-in, and the prompt goes once you are back.
Go, Plus and Pro plans can sign in; on a Free plan, OpenAI's page offers **Upgrade** instead of **Continue**.
**Settings → Providers** signs in and out too, and lists the models your plan runs, which Malini reads from OpenAI after you sign in and at most once an hour after that.
A read that fails goes again the next time you open the picker or **Settings → Providers**.
A plan does not run every GPT model: send with one it lacks and Malini keeps your prompt and says "Your ChatGPT plan does not include this model." until you pick another.
Malini keeps your ChatGPT sign-in encrypted on your computer, and it never leaves Malini: Claude Code talks to a server Malini runs on your computer that only Malini's own runs can call, and that server talks to OpenAI.
With a GPT model picked, the context card shows your ChatGPT account with "Using ChatGPT plan" and **Manage usage**, which opens your usage on chatgpt.com, since ChatGPT does not tell apps how much of the plan is left.
When you hit the limit, the turn [pauses](#limits-and-outages) the way a rate limit does, since ChatGPT does not say when the limit resets, and the context card says "You hit your ChatGPT usage limit." until a run goes through again.
Each run counts against your ChatGPT plan, not an API bill, so the context card shows no cost for it.
An automation on a GPT model runs on your plan too, once you pick ChatGPT for it and turn on its trigger.
Some of Claude Code needs Anthropic's servers and does not run on ChatGPT: web search, and Anthropic's prompt caching, which OpenAI's own caching replaces.
The thinking you see is OpenAI's summary of the model's reasoning.

## Claude accounts

Point at the gauge in the composer for the usage of the provider your model runs on, with **Manage providers** next to its name.
For Claude, that is the account Claude Code is signed in to, with its plan and its five-hour and weekly usage, then every other Claude account you used on this computer, each with its highest usage next to **Switch**.
Every other provider you connected sits on one line below, with its highest usage, such as "Weekly · 99%", or its plan: Claude when Claude Code is signed in, each account on its own line and the one in use checked, ChatGPT once you sign in to it, and DeepSeek or OpenCode once its key is saved.
Usage comes from the account's runs, so a fresh account shows it after its next run.
OpenCode's usage, five-hour, weekly, and monthly, shows once the key is on the Go plan with Usage: Read allowed, read from OpenCode while its model is picked or when you point at the gauge, at most once a minute.
With an OpenCode Go model picked, the composer shows that same reading as the "X% used" chip.
A key without Go, or without Usage: Read, shows nothing.
The same accounts sit in **Settings → Providers**, and **Accounts…** in Malini's menu bar icon opens it.
**Add account** signs in to another account through your browser, and **Switch** moves to an account you used before.
After that, Malini keeps the account you leave signed in, encrypted on your computer, so switching back takes one click, and your browser opens only when Claude asks you to sign in again.
A switch applies to Claude Code everywhere, in your terminal too, and each chat moves to the new account with its next prompt.
Until then, pointing at the chat's gauge names the account it last ran on.

## Agent access

- **Auto**, the default, uses Claude Code's auto mode.
- **Sandboxed** edits the workstream and runs commands without asking, and asks for anything else.
- **Full access** never asks.

Whatever the access, every command runs in [the sandbox](#the-sandbox).

When the agent asks, the chat shows what it wants to do, with a **Permission request** strip under it: deny it, or approve once, or always for the chat, the workstream, or everywhere.
The request stays in the chat, and its strip then says what you picked.
Malini's own tools ask only outside the chat's own work: archiving a workstream the chat started, or running an automation in its workstream or one it started, goes through without asking, unless the automation opens the first draft or merges.
A push to a draft that is already open goes through without asking too.
See [how often Malini's tools ask](/malini/docs/agent-tools.md#you-decide-how-often-it-asks).
**Settings > Agent access** lists everything you always allow, and **Revoke** takes it back.

When auto mode blocks a call, the chat asks you instead of failing it, with the reason auto mode gave.
**Allow once** lets Claude retry that exact call.
**Always allow** also adds a permission rule for it to your Claude Code settings, so auto mode lets it through from then on.
For a `git`, `gh`, `npm`, `pnpm`, `yarn` or `bun` command, the rule covers its verb, such as `Bash(git restore:*)`, so every later `git restore` goes through; any other command is allowed only as written.
**Keep blocked** leaves the block in place, and the agent carries on without it.

When auto mode cannot check a call because Anthropic's safety check is down, the chat does not ask you right away.
Malini lets Claude retry the call up to three times over about a minute, so a short outage never reaches you, and each attempt shows as a **not checked** row.
If the check stays down, the chat trusts edits the way **Sandboxed** does: edits inside the workstream go through, and everything else asks, saying auto mode couldn't check the call.
Other chats skip the retries while the check is known to be down, and each chat tries auto mode again after five minutes.
**Keep blocked** on such a call leaves it blocked, and the agent carries on without it.
Calls that wait in other chats show as one **calls waiting** row above the composer, which says auto mode's safety check is down, and **Answer** shows them one at a time, the way the requests of the automations a chat ran show.

A hook of yours that rewrites a command, such as RTK's, makes auto mode refuse the call once, since its review no longer covers what runs.
Malini lets Claude send the rewritten call again at once, and it never counts as an outage.
Each such call costs one more model call, so a turn gets three of these retries, subagents included.
After that, the chat asks about each rewritten call, and the card names the hook as the cause.
Turn the hook off, or leave auto mode, to stop the cards.

A chat also answers for the automations it runs.
When an automation it ran in another workstream asks for permission or asks a question, the request takes this chat's composer slot, named after the automation.
A workstream it started asks in its own chat instead, like any other.
Several requests wait in one queue and show one at a time, with **‹ 1 of 3 ›** to move between them.
**Open transcript** goes to the asking chat when you want its context.
**Later**, or Escape, folds the queue into a **requests need you** row above the composer, so you can write to this chat, and **Answer** brings it back.
A request takes the composer slot right away, even over a draft, which waits underneath, and a new one brings the queue back after **Later**.

### The sandbox

Every command an agent runs, in a chat or an automation, runs in a sandbox Malini writes for it, and so does the install Malini runs when it sets up a workstream.
A package that turns out to be malicious gets the sandbox, not your computer.
macOS, Linux and Windows each have one; [the sandbox on Linux](#the-sandbox-on-linux) and [the sandbox on Windows](#the-sandbox-on-windows) name what differs there.

In the sandbox, a command:

- writes only to the workstream, its git folders, temporary folders, package caches, and the folders you open for it;
- cannot read or write your files in Documents, Desktop, Downloads, Pictures, Movies, Music, Mail, Messages, iCloud Drive, Photos, Safari, Calendars, Reminders, Contacts and other apps' containers;
- never writes git hooks, the git config, the files that point git at another folder, `.claude/settings.json`, `.mcp.json`, Codex, Cursor and Cargo config, or the programs in `~/.local/bin`, `~/.cargo/bin`, `/opt/homebrew/bin` and `/usr/local/bin`, which run outside the sandbox later;
- cannot read credentials such as `~/.ssh`, `~/.aws`, `~/.config/gcloud`, your browsers' profiles and cookies, or the secrets Malini sets in other chats;
- cannot open or script other apps, read the clipboard, take screenshots, or stop a process an earlier command started;
- reaches localhost, the sockets you open for it and, unless an automation has the internet off, any site and your keychain, where `gh` keeps its sign-in.

Electron, Playwright with its Chromium, file watchers and terminals run inside it, so `pnpm test:e2e` does too.
Electron and Chrome keep their own sandbox off there, since the two cannot nest, and `swift build` and `swift test` run with `--disable-sandbox` for the same reason.
An agent starts a server in the background and stops it through Claude Code, since a later command cannot reach it.
What a command leaves running, with `&`, `nohup` or `disown`, stops when that command ends, so a server that should outlive it starts in the background.

Tools keep state of their own outside your files, and the sandbox opens general tool state by folder without a card: `~/Library/Logs/<tool>`, `~/.local/state/<tool>`, the caches, the temporary folders, a dot folder at the top of your home, and `~/Library/Application Support/<tool>` when the folder matches the program's name.
Malini records each one in Settings, Agent access, and every later command keeps it.
When a command needs anything else the sandbox blocks, Malini reads what it blocked from the macOS log, and the chat asks you to open just that.
What Chrome and Electron look up and do without stays out of what the agent hears, so a command that worked never sends it to ask you.
After a command that worked, the agent hears each block once per chat; after one that failed, it hears every block that command hit.
The card lists each folder or socket the sandbox blocked while that command ran, such as Docker's, and what opening it lets a command do; what other commands hit stays off it.
**Allow once** opens it for that command, and the same card comes back the next time it asks.
**Always allow** keeps it open for the chat, the repository or every repository, until you revoke it in Settings, Agent access.
The command still runs in the sandbox, and a folder you open keeps its git hooks, git config, `.claude/settings.json`, `.mcp.json` and program folders such as `~/.cargo/bin` closed, so `brew install` and `cargo install` wait for you to run them outside.
Malini never offers your files in those folders, your credentials or a folder that holds them, its own data, the workstream or a folder every app shares.
A Chrome that a command starts in the sandbox needs `--no-sandbox`, and opening folders does not change that, so the agent hears it and uses Malini's browser to look at pages.
An agent that asks to leave before it tries a command in the sandbox runs it there first, without a card, since what you opened may be all it needs.
Its row says `ran in the sandbox`, whatever the agent wrote about it.

When Malini sees nothing it can open, it keeps the command in the sandbox without asking, and the agent carries on with the rest of the task.
Under the turn's report, **Kept in the sandbox** lists each such command with **Run outside**.
It runs the command in the workstream outside the sandbox, where it can read and change anything on your Mac, shows its output there, and the agent reads that output with your next prompt.
A chat you let out before with **Allow for this chat** runs every command outside without asking until you revoke it in Settings, Agent access.
**Full access** runs it outside without asking.
A command inside the sandbox cannot let itself out.

### The sandbox on Linux

On Linux the sandbox is [bubblewrap](https://github.com/containers/bubblewrap), 0.8 or later, which the deb and the rpm install with Malini.
It holds the same line as the macOS one.
The workstream, the caches and the temporary folders are writable, git hooks, git config, `.claude` and `.mcp.json` stay read-only, and your credentials, keys, keyring, browser profiles and documents are not in the sandbox at all.
A command there also reaches no key agent, session bus, secret service, display server or container daemon, and it cannot signal a process outside its own command.

Three things work differently from macOS:

- An automation with the internet off reaches nothing over the network, its own localhost included, since Linux gives Malini one switch for both.
- A process a command leaves in the background ends with that command, so a server has to run in the command that uses it.
- Malini reads what the sandbox refused from the command's own output, which carries refused writes, so a card offers the folder a command could not write.
  A read or a socket the sandbox blocked asks to run the command outside instead.

When Malini cannot open a sandbox on a computer, it says so rather than running commands outside one.
**Settings → Agent access** gives the reason and the fix under **Sandboxed**, and Sandboxed asks before every command until then.
The AppImage and the tarball meet this on Ubuntu 23.10 and later, which holds back the user namespaces bubblewrap needs: install the deb, which ships the AppArmor profile that allows them, or run `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.

### The sandbox on Windows

On Windows the sandbox is srt-win, from Anthropic's [sandbox runtime](https://github.com/anthropics/sandbox-runtime), which ships with Malini.
Commands run in Git Bash as `srt-sandbox`, a hidden Windows account, so a command gets only what that account may touch.
The workstream and the folders you open for it are writable, git hooks, git config, `.claude` and `.mcp.json` stay read-only, and your credentials and documents stay closed.
A command there cannot stop a process of yours.

The sandbox needs setting up once on each PC, in **Settings → Agent access → Sandbox**.
**Set up** asks Windows for your permission once, then adds:

- `srt-sandbox`, a hidden Windows account that runs the commands;
- firewall rules that keep that account off the internet unless a chat allows it;
- read access for it to the tool folders in your profile, never Documents, Desktop, Downloads or sign-ins;
- write access for it to each checkout a chat runs commands in.

The first setup makes the tool folders in your profile readable one by one, and the card counts them.
Until it is done, and when the card says the sandbox needs **Update** or cannot open, Sandboxed asks before every command.
**Remove** takes it all off again, and uninstalling Malini takes off the folder access it gave.

Five things work differently from macOS:

- Every app on the PC that uses Anthropic's sandbox runtime shares the `srt-sandbox` account. **Replace** shows when another app set it up with other settings, and it and **Remove** change it for that app too.
- With the internet on, a command reaches sites through a proxy Malini runs on this PC. A tool that goes through Windows' own networking instead, such as the `curl` in System32 or cargo, cannot get out, and a proxy your PC needs is not used.
- The first command in a big workstream waits while Windows opens the workstream to the account.
- A repository without `.claude` or `.mcp.json` shows an empty folder of that name while chats run commands in it.
- Malini reads what the sandbox refused from the command's own output, as on Linux, so a card offers the folder a command could not write.
  A read or a socket the sandbox blocked asks to run the command outside instead.

## Reports

<!-- demo ws-tony-hero 680
Every turn ends in a report. Proof included
- Drag the **Wipe** divider
- Click **Diff**
- Click **Ship** on the next step
-->

Every turn ends with a report: **Done** or **Waiting on you**, with the commit and pull request titles.
The agent decides what is not yours and asks the rest in the question panel, each option with what it leads to and its pick first, so **Waiting on you** lists only what you do, such as pick a variant or sign in.
Before you see a reply that might ask you something in text, the provider's small model reads it.
One that does goes back to the agent once, to ask in the panel or decide, and you see only the rewrite.
A question your prompt tells it to ask in text passes, and so do a pick of the variants it shows and a push or merge Malini asks you to approve.
The report shows whole the moment the reply is final, and its **Outcome** and **Needs** lines never show as text.
While the run still goes after it, for a background agent or a hook, the report shows a clock, **Still running**, and lists what it asks of you under **Over to you after** until the run ends.
A run you stop, or one that fails, keeps its report, with the failure under it.
What changed and what was verified read as one line each, with an icon for each, and a longer write-up waits under the **Details** row, which says how many words it holds.
Reports run from a screenshot and one line to the full write-up.
Every picture of a report sits in one frame with a tab for each under it, so pictures never stack, and the agent embeds only what you need to see: the variants, the before and after, or one screenshot of what is new.
A note the agent adds after its report, when a background command ends or another chat writes to it, shows below the report, and the report stays the turn's result: its commit, its pull request title and its notification.
A report shows the moment its turn answers, while a background agent still runs, and the run's status line stays under it.
When the agent goes on in that run and reports again, the new report takes the card, and the earlier one moves into the card's list of earlier turns.
A **Your turn** list, unread marks, a sound, and a notification tell you which workstream needs you, [the ones a chat started](#work-a-chat-starts) included.
Malini's menu bar icon counts the chats you have not read yet in a badge on its bottom-right corner, up to 99+, and drops the badge when you are caught up.
Click it to open Malini, and right-click it for its menu.

### Next steps

What the agent left for later, or would do next, sits at the bottom of the report.
Each one is a short action the agent already settled, never a question.
**Ship** sends it back to the chat as the next prompt, and **Note it** saves it as an idea in the repository's scratchpad.
Hold ⌘ and **Ship** turns into **Slice, fork, ship**: it forks the chat into a new one with the transcript so far and sends the step there, while you stay where you are.
Ship several steps that way and each one runs in a chat of its own.

### Before and after

When the agent changes something you can see, it captures it before and after, and the report shows the two as one picture across the chat's full width.
**Wipe** drags a divider across it, **Flip** switches between the two with a click, and **Diff** paints every changed pixel pink.
Each changed area gets a number, including the ones the agent did not mean to change; click a number to zoom into it, or pinch or Ctrl-scroll to zoom anywhere and scroll to pan, and press Escape to zoom back out.
The expand button opens the picture you see in the gallery.
Recordings play side by side on one timeline: click either one to play or pause both, step a frame at a time, slow them to 0.5× or 0.25×, and jump to the moment the agent marked.

### Variants

When you ask for options, or the direction is open, the agent makes two to four variants.
It offers one set at a time, for one choice: it settles the other choices itself, or offers the next set once you pick.
Each variant is the screen on its own, with no label or notes on it; its name and note sit in the report.
It does not wait to be asked: when its answer proposes something you will see, even an answer to a question, it builds the prototype in the same turn instead of offering to.
Each one copies your product's look, sits in the screen around it and shows your real content.
Each variant is a tab under the report's frame, and the before and after sits past a divider; the variant you chose keeps its ring while you look at the evidence.
Click a picture in the frame, or a recording's maximize button, to open it in the gallery; click a recording to play or pause it.
A recording carries on there from the same moment, with its sound and speed, and pauses in the frame; its minimize button, or closing the gallery, hands it back where you left it.
Point at a recording to show its controls: play or pause, scrub, change the volume from the speaker button, and slow it to 0.5× or 0.25×.
Sound and speed are one setting for every recording in Malini, and they stay after a restart; a recording in a report plays silently until you touch it.
A variant's name rises above the controls while they show, so it never covers them.
While you hold the playhead, the recording stops on the frame under it, and it plays on when you let go.
A variant can be a picture, a recording that plays on a loop, or an HTML page that runs live, so you can judge motion before you pick.
A page costs frames while it runs, so only the newest report runs its page; an older one waits as a picture behind a play button until you press it.
When the browser shows one of the report's variants, Malini puts a **Variants** strip under the page: click a variant, or step with the arrows or the ← and → keys, to flip between them in one tab.
The report and the browser keep one variant selected.
Choose a variant in the report, and a browser tab on one of its pages moves to that variant; flip the strip, and the report's tab and its **Go with** button follow.
Pick one, say why if you like, and the agent builds on it; **None fit** asks for new ones.
Every pick stays in the chat as a step, with what lost and why; click any variant in it to open it in the gallery.
The pull request never names a variant or quotes your reason: the options and the pick stay in the chat.
Variants and prototypes stay in the workstream's `.context` folder and never reach your code.
Once you pick one, the agent builds it into the real thing and removes what it replaces.

### Plain English

**Settings → Models → Plain English** has every agent write its chat replies in ASD-STE100 Simplified Technical English, the controlled English of aircraft manuals: common words, active voice, simple tenses, and one statement per sentence of 20 words or fewer.
It is on until you turn it off, and the next prompt of every chat follows the switch.
It sets how an agent writes, never how much: the report resolution sets how long a report is.
It covers chat replies only.
Docs, copy, code comments, commit messages and pull requests the agent writes keep the style their project asks for.
Before you see a reply, the provider's small model, Haiku on a Claude plan, reads it beside your prompt.
A reply that breaks a rule goes back to the agent once, with what to fix, and you see only the rewrite.
The rewrite changes the words and keeps every fact.
Ask for another style in a prompt, such as "reply casually", and that reply keeps it.
A reply that passes waits a few seconds for the check; one that goes back costs a rewrite.

## The lid closed

**Settings → Power → Keep working with the lid closed** keeps your computer awake with its lid closed while an agent works, so a turn goes on in your bag.
It is off until you turn it on.
It comes from [Close My Lid](https://github.com/krishkalaria12/close-my-lid) by [Krish Kalaria](https://github.com/krishkalaria12), and each OS holds the lid its own way.

### macOS

Turning it on asks for your password once: Malini adds `/etc/sudoers.d/malini`, which lets your account run `pmset -a disablesleep 1` and `pmset -a disablesleep 0` as root without a password, and nothing else.
If `/etc/sudoers.d/close-my-lid` already allows those two commands, Malini asks for nothing.
It also adds a background item, `app.malini.desktop.lid.<id>.plist` in `~/Library/LaunchAgents`, and macOS tells you so once.
Every 30 seconds it checks that the Malini that turned sleep off still runs, and turns sleep back on when it doesn't.

- While any turn runs, Malini turns sleep off with `pmset -a disablesleep 1`, and turns it back on once no turn runs, when you turn the switch off, and when Malini quits.
- On battery at 5% or less, Malini lets the Mac sleep even while a turn runs.
- If Malini crashes or is force-quit while it holds the lid, the background item turns sleep back on within 30 seconds; if the Mac lost power, once you log in.
- When something else already turned sleep off, such as Close My Lid, Malini leaves it alone.

Turning the switch off removes the background item, and `sudo rm /etc/sudoers.d/malini` removes the rule.

### Windows

Turning it on asks for nothing: Malini writes your power plan's lid setting back as it is, to check that your account may change it.
When it may not, the reason shows under the switch.

- While any turn runs, Malini sets the active power plan's lid close action to **Do nothing**, plugged in and on battery, and puts your own values back once no turn runs, when you turn the switch off, and when Malini quits.
- Before it changes them, Malini saves your values to `lid-held` in its data folder.
- If Malini crashes or is ended in Task Manager, a hidden PowerShell process it started puts your values back once Malini is gone; if that was ended too, or the PC lost power, the next launch does.
- While a turn runs, Windows does not sleep on its idle timer either; once agents finish, a closed PC sleeps on that timer.
- If your plan already does nothing when the lid closes, Malini leaves the setting alone.
- On a PC whose power plan has no lid close action, such as a desktop or a VM, the page says so and the switch stays off.
- Malini has no battery floor here: Windows runs its own critical battery action.
- A change you make to the lid close action while Malini holds it is undone when Malini lets go.

### Linux

Malini asks systemd-logind for a `handle-lid-switch` inhibitor lock through `systemd-inhibit`, which a local desktop session gets with no password.
Turning it on takes the lock once to check; outside a local session, logind refuses it, and the reason shows under the switch.

- While any turn runs, Malini holds the lock, which `systemd-inhibit --list` shows as Malini, "An agent is working", and lets go once no turn runs, when you turn the switch off, and when Malini quits.
- The lock ends with Malini, so a crash or a kill gives the lid back at once.
- While a turn runs, the desktop does not suspend on its idle timer either.
- On battery at 5% or less, Malini lets go even while a turn runs.
- Without systemd-logind, as in a container or on a system with elogind, the page says so and the switch stays off.
- KDE Plasma handles the lid itself and follows its own power settings.

## Sounds

Malini plays one sound when an agent finishes and another when it needs you: a question, an approval, or a failed run.
**Settings → Sounds** picks each one from the same list: the Malini chime and 16 more that ship with Malini, the same on every computer.
Play one before you pick it, and the menu stays open while you try others.
**Record a sound…** records up to 3 seconds from your microphone, after macOS asks you to allow it, and **Choose a file…** adds a sound file of up to 5 MB.
Your own sounds join both lists, and **No sound** turns one off.
The trash button beside one of yours removes it once you click **Remove**, and a moment that played it goes back to its default.

## Context

<!-- demo docs-context 600
Old turns fold. Subagents get a line each. Files show their diff
- Click **3 subagents**
- Point at **merge.ts**
- Scroll up to the folded turn
-->

- **@** mentions a file, and you can attach, paste, or drop images, GIFs, screen recordings (mp4, mov, webm), and files, up to 100 MB each.
  Claude reads a video through frames it extracts with ffmpeg.
  Malini tells Claude that an attachment only shows the problem, so Claude makes up its own demo and test data.
- Malini tells Claude that anything you give it can be private: a prompt, a note, an attachment, a page in Malini's browser, and what a command reads from your Mac or a device on it.
  Claude uses it for the task, and copies none of it into your code, a commit, a pull request or another service unless you ask for exactly that.
  A token or a password you give as text is a secret to Claude: it asks you to save it on a card, then uses its name.
  On a web site, Claude does not see the [personal data](/malini/docs/agent-tools.md#personal-data-the-agent-does-not-see) on the page, such as emails, phone numbers and addresses, until you show it for that site.
- Click an image, GIF, or video in a chat to open the gallery: videos play there with the same controls, plus a frame step, which fade once the pointer rests for 2 seconds, and Space plays or pauses them; every image and video of the chat sits in its strip.
  Pinch or Ctrl-scroll to zoom and drag to pan, and click the picture or press Escape to close it.
  Malini keeps a copy of every image and video a chat shows, so it still opens after the agent deletes or moves the file.
- Thinking shows inline, step by step, with a diff for every file the chat changed.
- Thinking streams in as the agent thinks, and its messages show whole once they are final, so text you see never changes or goes away.
- A tool call's command, file, and duration fade in as they arrive.
- The tool calls and thoughts between two of the agent's messages fold into one line, such as **Explored 4 files**, and the messages stay in view.
  The steps after its latest message show one row each, and fold as soon as its next message starts or the turn ends.
  Click the line to see its thoughts and steps in order.
- Only the last two turns show their work.
  Older ones keep your prompt and the answer, and fold the thinking and tool calls between into one line, such as **Edited build.mjs · 79 commands**.
  Click it if you miss them.
- An action the agent takes in Malini, such as **Run automation ‘Open draft’**, stays in view as its own line in every turn, named as its approval card names it.
  When Malini asked you first, the approval card is that line.
- Thinking keeps how long it took, such as **Thought for 4s**, after Malini restarts.
- Each subagent is one line: its task, the step it is on, how many steps it took, and how long.
  While it runs, the square on its line stops it, and the tray above the composer keeps only background commands.
  Click it for its prompt, every step, and its report.
  Subagents that run side by side sit under one line, such as "3 subagents · 2 of 3 back", and fold into it once all are back; click it to see them again.
  Malini asks the agent to run the independent parts of a task as parallel subagents.
- Every edit, write, and read is a file badge: point at it for a card with what the edit changed, the file it wrote, or the lines it read, and click to keep the card open.
- The chat follows the reply while you point at a step, and holds still while you point into one you expanded.
- Point at the gauge or the plug in the composer for the context window breakdown, the tokens the last run used, the usage of the provider your model runs on, with one line for each other provider you connected, and the status of your MCP servers, read live from the chat's Claude Code.

## Undo, edit, slice and fork

Every run can be undone.
Edit an earlier message and press **↵** to resend from there, or slice and fork: a new chat starts from the chat as it stood at that run, even while the agent is still busy.
Runs that quitting Malini cut short pick up where they left off the next time Malini opens: Malini logs **Malini started**, and the [Reconciler](/malini/docs/automations.md#reconciler)'s Resume rule continues them.
A prompt Claude had not replied to yet is sent again instead, because Claude Code keeps only a prompt it answered.
A crash or a force quit gives Malini no time to pause the run, and a quit pauses only a run that stops within 5 seconds, so any other run shows **Run interrupted** and waits for **Try again**.

## Skills

A chat loads every Claude Code skill that is on.
Settings, Skills ranks your skills and plugins by how often Claude Code used them, and turns them off in Claude Code's own settings.
An [automation](/malini/docs/automations.md) can name the skills it loads.

## MCP servers

The plug in the composer lists the chat's MCP servers by what fixes them: servers to sign in to, claude.ai connectors to reconnect on claude.ai, servers that failed, and duplicates of a server that already connects.
Servers that work fold into **Ready**, and servers you turned off into **Off**.
Browser servers, such as Playwright MCP, show under **Browsers** as **Hidden**: Malini keeps their tools from its agents, since [its browser](/malini/docs/agent-tools.md#browser) does that work, and they need no fix.
When two servers share a name, each shows where it comes from, such as claude.ai or the plugin that ships it.

- **Sign in** opens the server's sign-in page in your browser.
  Once it connects, every open chat reconnects it.
- **Retry** reconnects a server that failed; its error shows under its name.
- **Fix** walks every server that needs you, one at a time: it opens the next sign-in page as soon as the last one connects, retries the failed ones, and lets you skip a server or turn it off.
- **Turn off** adds the server to `deniedMcpServers` in your Claude Code settings, so it leaves every chat, here and in the terminal.
  A chat that is open drops it at once, without a restart, and **Turn on** brings it back the same way.

Ask the agent to add a server and it does, with [`mcp_servers_add`](/malini/docs/agent-tools.md#mcp-servers): it connects in the chat at once and is saved for every chat and the terminal.
A server that needs a sign-in opens its sign-in page in your browser, and the agent goes on once you finish.
So does a server that asks for a sign-in only when the agent calls one of its tools.

Settings, MCP servers lists every server a chat in the open workstream connects, grouped by where it comes from: claude.ai connectors, each plugin, your own servers, and the repository's `.mcp.json`.
It opens with what it found last time and updates each row live while its server connects, signs in or fails.
Filter it to the servers that need you or the ones that are off, sign in or retry from there, and switch any server on or off.
A browser server says it is hidden from agents; its switch still turns it off for the terminal too.
The refresh button starts its Claude Code again, for a claude.ai connector you just added on claude.ai.

## Tools

In a Malini chat the agent also has Malini's own tools: a browser it shares with you, [secrets](/malini/docs/agent-tools.md#secrets) it asks you for on a card in the chat, and your automations and events.
See [Agent tools](/malini/docs/agent-tools.md).

## Keys

| Key             |                                                        |
| --------------- | ------------------------------------------------------ |
| **↵**           | Send, or queue after the current run                   |
| **⌘↵**          | Steer now, interrupting the run                        |
| **@**           | Mention a file                                         |
| **/**           | Compact the conversation, or run an automation         |
| **⌘T**          | Start a new chat in this workstream                    |
| **⌘N**          | Start a new workstream in this repository              |
| **⌘O**          | Open a folder as a repository                          |
| **⌘,**          | Open Settings                                          |
| **⌘W**          | Close the chat tab                                     |
| **⌘⇧T**         | Reopen the last chat you closed                        |
| **⌘K**          | Run a command or find a repository                     |
| **⌥↑** / **⌥↓** | Move a repository, a workstream, or an inspector panel |
| **⌥←** / **⌥→** | Move a chat or file tab                                |
