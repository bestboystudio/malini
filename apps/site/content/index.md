---
title: What Malini is
description: Malini is the missing abstraction layer for building with agents, free and open source. Run as many agents as you want. Malini handles the chores, so you only review pull requests and the gains compound.
---

Malini is the missing abstraction layer for building with agents, on macOS, Windows and Linux.
Each task you start is a **workstream**: its own git worktree, its own branch, and its own agent chats.
Agents write the code, and Malini owns git: it commits, opens the pull request, fixes red checks, answers reviews, and merges.
It runs on Claude Code today.
Agents run on a plan you already pay for: Claude Pro or Max, ChatGPT Go, Plus or Pro, OpenCode Go or Console, or a DeepSeek key, picked [per prompt](/malini/docs/chat.md#model-and-effort-per-prompt).
Malini compacts a long chat at 280K tokens instead of near Claude Code's 1M and puts every message back, so a long Opus chat uses about a quarter less of your plan and remembers more ([how](/malini/docs/chat.md#compact-the-conversation)).

Malini is free and open source under AGPL-3.0.
Malini needs no account and no subscription, and there is no Malini server.
A Bestboy account comes in only if you publish your stats to a [public profile](/malini/docs/profile.md) or an [extension](/malini/docs/extensions.md#publish-an-extension) to the marketplace.

## How it works

1. **Start a task.**
   Each task is a workstream: its own git worktree, its own branch, its own chats.
   Start one or start a hundred.
2. **Keep it moving.**
   Queue prompts, plan first if you like.
   Agents write code, and Malini owns git.
3. **Press Draft, then Merge.**
   Malini commits, opens the pull request, fixes red checks, addresses reviews, and merges once GitHub allows.

## What is in the box

- [Workstreams](/malini/docs/workstreams.md): one git worktree and branch per task, which Malini takes from Draft to merged.
- [Widgets](/malini/docs/widgets.md): a board of live tiles beside every chat, from files your repository shares, that agents make for you.
- [Chat](/malini/docs/chat.md): chats that start workstreams across your repositories, queue or steer prompts, plan mode, model and effort per prompt, undo, edit, and fork.
- [Automations](/malini/docs/automations.md): work you reuse by name, that runs when you run it or when something happens, with a Then that runs next.
- [Second brain](/malini/docs/brain.md): what you typed in your chats, logged in a private repository and turned into notes every week.
- [Agent tools](/malini/docs/agent-tools.md): the browser, automations, and events, as tools the agent can call.
- [Extensions](/malini/docs/extensions.md): Malini's own marketplace of MCP servers and skills for every agent, which anyone with a Bestboy handle publishes to, and the inspector they sit beside.
- [Updates and compatibility](/malini/docs/updates.md): how Malini updates itself and keeps your automations working.
- [Public profile](/malini/docs/profile.md): publish your stats to a profile at bestboy.dev, and share cards of it.

Shortcuts in these docs are the Mac's; on Windows and Linux, **Ctrl** takes the place of **⌘**.

## Where your code goes

Your code leaves your computer only through your own Claude Code, to Anthropic or the provider you pick, and the GitHub CLI, to GitHub.
Malini makes thirteen calls of its own: update checks to GitHub Releases, usage data to Logdash, stored in the EU, [the GitHub CLI from GitHub and Claude Code from Anthropic](/malini/docs/install.md) when this computer lacks a working one, and Git for Windows from GitHub when a Windows PC has no git, each checked against its published checksum, the model lists of DeepSeek and OpenCode from models.dev, one-token messages to opencode.ai when you save an OpenCode key, to learn whether it runs Go or Console, the usage of an OpenCode Go key from opencode.ai while you use it or point at the composer's gauge, the chats you run on a DeepSeek or OpenCode key, which Malini passes to that provider with your key, [the extension marketplace](/malini/docs/extensions.md#what-reaches-bestboydev) at bestboy.dev while Extensions or Profile is open in Settings or something is installed, only after you turn on **Publish my stats**, [the numbers on your profile](/malini/docs/profile.md) at bestboy.dev, [the projects you turn on](/malini/docs/profile.md#projects-on-bestboy) in Settings, Profile, to bestboy.dev, and, only after you sign in with ChatGPT, [OpenAI](/malini/docs/chat.md#chatgpt-plan), which runs the GPT models your plan covers.
Usage data counts the days Malini runs, the agent runs it finishes and the profiles you publish, and names the errors it hits: which command failed on which version and commit, the kind of failure, such as `network`, the files and lines in Malini's own code it passed through, how many times it repeated, and a fingerprint that stays the same for the same failure from one version to the next.
Each error also says what was going on, and a real one reads:

```
GPU process gone: crashed, SIGABRT {
  "fingerprint": "3f9a0c1d2e4b",
  "app": {
    "version": "0.125.0 release a1b2c3d",
    "running_for": "42m",
    "memory_used": "1.3 GB",
    "rendering": "gpu",
    "route": "workstreams",
    "agent_runs": 2
  },
  "device": { "chip": "Apple M3 Pro", "memory": "18 GB", "arch": "arm64" },
  "os": "macOS 27.0.1 arm64",
  "last_commands": ["chat.send-prompt", "browser.show"]
}
```

`last_commands` names the last commands Malini ran, never what they were given, and no error carries your account or an install ID.
A failed git or GitHub CLI command adds how it went under `error`, such as `{ "subcommand": "read-tree", "exit": 128, "said": "index-corrupt" }`: the subcommand, the exit code or signal, and what git or the GitHub CLI said, as one name from a fixed list.
When git says something Malini does not know, the error also carries a template of git's last message, with every quoted part and every word outside a fixed list of git's own words replaced by `_`, such as `unable to write _ index file in _`, so it never holds a path, a name or a number.
A workstream checkout that git can no longer read sends one error that names what Malini found, such as `index-corrupt`.
When the composer loses focus to something outside Malini's page, the error names what took it, such as a page still, a browser tab, no view or another app, and the last change to a browser view before it, such as `still_removed`, with the milliseconds between.
Each error or warning toast you see sends one error that names the file and line in Malini's code that showed it, such as `provision-workstream.command.ts:119`, never the toast's text.
Each setup step that fails sends one error with the step, such as `sync_base`, and the name of the error, also when the cause is yours to fix, such as a lost connection.
Each error also counts once as an error event with its fingerprint, its kind and the Malini version, with no account and no ID, and the daily count carries the version too, so we see when a release makes more errors.
For a new install, it marks each first step once: the first open, the first way in you pick, the first repository, with whether it came from GitHub, a folder or a new repository, the first workstream, prompt sent, prompt run, merge and published profile, and the first return in the following week and month.
Each mark says the day you first opened Malini and how many days have passed.
When Malini installs Claude Code or the GitHub CLI, or you sign in to either, it counts the start and the finish, cancel or failure, with the tool, which try it was, the seconds it took, and whether it came before your first prompt.
For a failure it adds the step that failed and the name of the error, never the message.
Until your first prompt runs, it counts each step on the way: the way in you pick, what the GitHub list shows, each clone, workstream and dependency install with its outcome and seconds, and what your first prompt waits for, such as the Claude Code sign-in.
After that, it counts only the steps that fail.
For every agent run it counts whether it finished, failed, was cancelled or was cut short, and for a failure the kind, such as a usage limit.
It marks the first run that changed a file, your first **Draft** or **Merge** press and your first pull request, and counts each press and each time a ship stops on something, such as a missing GitHub permission.
While you are signed in to Bestboy, each count carries your Bestboy account, as a hash Malini makes on your computer, so we see which accounts use Malini on which days.
Signed out, each count carries a random ID made for this install instead, also as a hash, so we can count the days Malini is used.
That ID is not linked to you, your computer or your account, and turning the switch off deletes it, so turning it back on starts a new one.
Once you answer where you heard about Malini, after your first merge, each count carries the option you picked, never the words you typed for somewhere else.
Once a day it also sends a few counts about the day before: workstreams started, prompts, merges, workstreams archived without a merge, the prompts and minutes a typical merge took, and roughly how long you have used Malini.
Settings, Privacy, **Yesterday's numbers** shows those counts exactly as Malini sends them.
It never contains your code, what your prompts say, paths on your computer, keys, or error messages beyond that template, and Logdash stores no IP address.
**What are we working on?** says so.
Turn it off under Settings, Privacy, **Share usage stats**, or set `DO_NOT_TRACK=1` in your shell.
Turning the switch off sends one last count that says so, with no account, no ID and nothing else, so we know how many people the numbers leave out; after that, nothing.

**Help and feedback** at the bottom of the sidebar holds **Report a problem**, which files an issue on [bestboyhq/malini](https://github.com/bestboyhq/malini/issues) through your GitHub CLI, under your own GitHub account.
The issue is public, so anyone can read it, and you can follow up on it on GitHub.
It holds what you write and the facts you leave on below it: the Malini and OS versions, how many repositories, prompts and merges you have, and the last command that failed in the past day, with the name and kind of its error.
It never holds error messages, paths, code or chats.
You can switch off any fact, and nothing goes until you press **File issue**.
**Join the Discord** only opens bestboy.dev/malini/discord in your browser, which sends you on to the Bestboy Discord.

## For agents reading this

Every page of these docs is plain markdown at its URL plus `.md`.
[llms.txt](https://bestboy.dev/malini/llms.txt) lists every page, and [llms-full.txt](https://bestboy.dev/malini/llms-full.txt) holds all of them in one file.
