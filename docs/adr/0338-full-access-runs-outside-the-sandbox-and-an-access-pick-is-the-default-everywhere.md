# 0338 - Full access runs outside the sandbox, and an access pick is the default everywhere

Status: accepted

## Context

0167 ran every agent command in Malini's sandbox at every access level, and 0320 left **Full access** one difference: an exit the agent asked for ran outside without a card.
A user asked to turn the sandbox off entirely, after their Full access chats kept commands in the sandbox and left them **Run outside** buttons; the user relayed that they "got insanely pissed off by running cmds outside of it".
0152 kept access per workstream in `malini.chat.profile:<workstreamId>`, so a Full access pick never reached another repository, and Settings, Agent access held a **Default access** that only new workstreams read; a user who picked Full access picked it again in every new workstream.
The user decided: "when someone chooses full access we shouldn't limit them to our sandbox anymore and we should remember their choice".
Automations always run at Auto (`automation-runner.service.ts`), so no boundary of 0151 ever runs at Full access.
This reverses 0152's per-workstream access; the rest of 0152 stands, and so do 0167, 0191, 0192 and 0320 for Auto and Sandboxed.

## Decision

- `#options` in `packages/agent-bridge/src/claude/session.ts` sets no sandbox places for a run whose profile has `access: 'full'`, so `#confine()` removes `sandbox.sb` from the session's secrets folder and the run script wraps nothing in `sandbox-exec`.
  Every command of that run runs as the user, and the `confineCommands` hook still lets an exit through unasked, which now changes nothing.
- `systemPromptAppend` and `maliniInstructions` in `instructions.ts` take `sandboxed`, and an unsandboxed run gets the bullet "Sandbox: none. Full access runs every command outside Malini's sandbox, as you, with everything on this Mac in reach, so never pass `dangerouslyDisableSandbox`." in place of the sandbox bullet.
- A changed access still starts a new run, as `canContinue` already decided, so the sandbox comes back with the next prompt at Auto or Sandboxed.
- `selectRunProfileCommand` saves every access pick as the default through `saveAgentAccessDefaultCommand`, and `readNewChatSetup` in `model-preferences.storage.ts` takes a new chat's access from `agentAccessDefaultQuery`.
  `malini.chat.profile:<workstreamId>` is no longer written or read, and `readNewChatSetup`, `rememberNewChatSetup` and `rememberChatPick` take no workstream.
- The composer's access chip in `RunProfileControls.svelte` shows whenever the access is not Auto, since the default now follows the pick.
- Full access describes itself as "Claude Code runs every command and edit without asking, outside Malini's sandbox.", and Settings says of the default "Every new chat starts with it, and a pick in the composer changes it.", both straight, as the brand voice asks of access copy.

## Consequences

- A Full access chat reaches everything the user can: credentials, other apps, the clipboard, every file; a malicious package in such a chat gets the Mac, not the sandbox, which is the trade the user chose.
- No exit card, no kept command and no **Run outside** at Full access.
- A Full access pick carries into every new chat in every repository until a pick or Settings changes it, so an untrusted repository opens at Full access when it was the last pick.
- Enforced by `session.test.ts` (a Full access run has no `sandbox.sb`, its instructions say so, and the next Auto prompt brings the profile back), `instructions.test.ts` (the two sandbox bullets), `model-preferences.storage.test.ts` (a new chat takes the default access) and `tests/e2e/composer-menus.spec.ts` (a pick in one workstream shows in a new one and in Settings).
