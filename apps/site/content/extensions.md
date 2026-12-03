---
title: Extensions
description: Malini's own marketplace on bestboy.dev. Extensions add MCP servers and skills to every agent in Malini, and anyone with a Bestboy handle publishes them from a repository.
---

## Find and install extensions

Open **Tools**, the puzzle piece in the top bar, then **Marketplace**, right below MCP servers.
It is one list: what you installed on top, each with a switch, and every other extension in the marketplace on bestboy.dev below, each with **Install**.
**Install** puts an extension in every chat from that chat's next prompt.
Click an extension to open it in place: its README, the MCP servers and skills it adds, the hosts it connects to, who published it, and its repository.

An extension adds remote MCP servers and skills, so nothing it adds runs on your Mac.
An extension's servers show under Tools, MCP servers beside your own, and one that needs a sign-in gets **Sign in** there.
Malini keeps extensions in its own folder and hands them to every agent session itself, never through `claude plugin install` or `~/.claude`, so the Claude Code plugins you installed yourself keep working as they are.

## Turn off, uninstall and update

An installed extension's switch turns it off in every chat from the next prompt, and **Uninstall**, in the open extension, removes it.
An agent gets at most 50 extensions at once.

Malini checks the marketplace each time Tools, Marketplace opens, and at start and every hour while anything is installed.
A newer version that connects to no new host installs itself.
One that connects to a new host waits: the extension names that host and asks you to **Allow** it.
If a publisher withdraws the version you have, Malini turns it off within the hour and says so under the extension.
A fix the publisher ships after that installs the same way and stays off until you switch it on.

## Publish an extension

1. Put a `malini.json` at the root of a repository you have in Malini, and your skills in `skills/<name>/SKILL.md`.
2. Commit them: Malini publishes what is committed in `malini.json`, `README.md`, `LICENSE` and `skills/`, and refuses while any of them has uncommitted changes.
3. Open **Profile** from your name at the bottom of the sidebar.
   **Extensions you publish** lists that repository.
   Sign in to Bestboy in Settings, **Accounts**, claim a handle if you have none, and press **Publish**.

```json
{
	"apiVersion": 2,
	"publisher": "your-handle",
	"name": "svelte",
	"version": "1.0.0",
	"displayName": "Svelte",
	"description": "Svelte 5 docs, the autofixer and best-practice skills, for every agent.",
	"repository": "https://github.com/you/svelte-extension",
	"contributes": {
		"mcpServers": { "svelte": { "url": "https://mcp.svelte.dev/mcp" } }
	}
}
```

- `publisher` is your Bestboy handle, and `name` names the extension: each 1 to 39 lowercase letters, digits and single hyphens.
- `version` is `MAJOR.MINOR.PATCH` and goes up with every publish.
- `displayName` is at most 40 characters, `description` one line of at most 140, and `repository` an optional `https://` link.
- `contributes.mcpServers` names up to 10 remote servers, each `{ "url": "https://…" }`.
- An extension needs at least one server or one skill, and a package holds at most 500 files in 10 MB.

A Claude Code plugin becomes an extension with a `malini.json`: its `skills/` folders carry over as they are, and each remote server in its `.mcp.json` goes under `contributes.mcpServers`.
Commands, agents, hooks and local servers do not carry over.

## What reaches bestboy.dev

Malini reads the marketplace without signing in, and only while Tools, Marketplace or Profile is open, or something is installed: the list, an extension's README, and the packages you install.
Profile reads it only when one of your repositories has a `malini.json`.
Publishing sends the package with your Bestboy token.
Nothing else about you, your repositories or your chats goes up.

## The inspector is built from extensions

The inspector sits next to the chat, closed until you ask for it.
Closed, it is a short list: **Changes** with the lines the workstream added and removed, **Media** with the number of files agents saved in `.context`, **Browser**, then the workstream's tabs.
**Changes** opens **Files** on the changed files only, and **Browser** opens a new tab with the address field waiting for a URL.
Under the inspector, closed or open, each automation that runs, waits or asks you in the workstream gets a line that opens it, and your [widgets](/malini/docs/widgets.md) sit below.
**Media** shows once an agent saves a screenshot, recording or prototype, and opens as a tab next to **Files**.
It lists them newest first, with a filter for images, videos, audio, pages and documents.
Each workstream keeps its own filter and scroll, so it is where you left it when you come back, after a restart too.
Each row shows the file's kind, the length of a recording or a sound, and its age.
Point at a recording to play it there.
Pictures and recordings open in the same gallery as a chat's images, a sound plays in its row, pages and PDFs open in a browser tab, and other documents open in a file tab.
Right-click a file to copy its path.
An agent that opens a page opens the inspector for that page, and the inspector closes again when the agent closes the page, unless you opened it yourself.
Malini keeps open or closed per workstream.

The built-in **Repository** extension gives you **Files**: changed files with their diffs, the full tree, file tabs, and todos.
Browser tabs sit there too.
The **+** after the tabs opens a new browser tab, with the address field waiting.
Right-click it, or press Shift+F10, for the panels you closed, **Media** among them, and **Browser**.
Don't need the files?
Right-click the **Files** tab and choose **Hide Files in every workstream**: it stays hidden everywhere, new workstreams included, until you choose **Show Files in every workstream** the same way.
The **×** on a tab closes it in that workstream only.
With no tab left, the inspector folds to its short list.

The inspector's extensions are built into Malini, on the MIT licensed `@malini/extension-api` in [`packages/extension-api`](https://github.com/bestboyhq/malini/tree/main/packages/extension-api).
An extension there declares its panels, commands, settings and workflows in `manifest.json` with `apiVersion: 1`, and an automation in a repository's `.malini/workspace.json` runs its commands and workflows when a workstream is created or a frontend resource becomes ready.
