# 0320 - A sandbox exit never stops the turn

Status: accepted

## Context

0191 left an exit card for a command whose blocks Malini cannot open, and sent an exit for a command the session had not seen inside back to the agent as `RUN_IT_INSIDE_FIRST`, a red row and a round trip.
In the week to Nov 28, about 45 exit cards reached the user, who said "im getting this A LOT".
Six of the nine that day came from one Grip test: `avconvert` needs Core Audio's `audiohald` to decode an ALAC file, and the sandbox keeps it closed, since Malini holds the microphone permission.
`pnpm dogfood` restarts Malini on every merge (0153), which closes an open card, and the resumed turn asked again.
The user ruled out opening the microphone or loosening the sandbox: "There has to be a way to make this user experience good without hijacking my own microphone and also without fucking around with sandbox."
Of three prototypes, the user picked the one where the agent never stops and a **Run outside** button waits in its report.
The rest of 0191 and 0192 stands.

## Decision

- In `canUseTool` in `packages/agent-bridge/src/claude/session.ts`, an exit request with nothing grantable no longer becomes a card.
- An exit for a command the session has not seen run inside runs inside: the bridge allows it with `dangerouslyDisableSandbox: false`, and its `PostToolUse` context starts with `RAN_INSIDE_FIRST`, so the agent knows where it ran.
- The call's `tool.completed` or `tool.failed` carries `sandbox: 'inside'` (protocol 64), and its row shows a muted `ran in the sandbox` next to its exit code, since the agent's own description of the call still says it runs outside.
- An exit for a command that ran inside and blocked nothing Malini can open is denied with `KEPT_IN_THE_SANDBOX`, which tells the agent to carry on and that the user gets **Run outside**, and the transcript marks the call's `tool.failed` with `sandbox: 'kept'` and sends no `command.completed` for it.
- A command with grantable blocks still gets 0191's `sandbox` card, and an exit in a chat that holds 0192's `session` rule, or at **Full access**, still runs outside unasked.
- The chat draws a kept call as a muted `kept in the sandbox` row that activity groups count as not run, and `KeptInSandbox.svelte` lists each kept command under the turn's report, once the turn ends, with **Run outside**.
- **Run outside** starts 0105's `ShellRuns` with the anchor `{ message: <the call's timeline key>, block: 0 }`, so the command runs in the workstream outside the sandbox, its output shows in a `ShellRunCard`, and the agent reads it with the next prompt.
- `sandboxBlockedContext` and the agent's instructions in `instructions.ts` say the same.

## Consequences

- No sandbox exit stops a turn, a restart has no card to close, and the agent no longer pays a round trip to run a command inside first.
- A command the sandbox keeps runs outside only when the user presses **Run outside**, and the agent learns its result only with the user's next prompt.
- A chat creates no new **Allow for this chat** rule on a Mac with the sandbox; the ones saved before keep working until revoked, and the exit card stays for a session without the sandbox.
- An automation's kept command waits in its run, under its report, the same way.
- Enforced by `session.test.ts` (an unseen exit runs inside with `RAN_INSIDE_FIRST` and `sandbox: 'inside'`, a seen one is kept without a card, with `sandbox: 'kept'` and no `command.completed`), `protocol.test.ts` (both places survive main's parser) and `agent-interactions.spec.ts` (no card, both rows' labels, **Run outside** runs the command outside and the agent reads its output).
