# 0322 - A failure Malini cannot repair offers Autofix

Status: accepted

## Context

Three failures reached the user in one week: bun could not write its cache in the install sandbox, and the inspector refused a `.malini/workspace.json` an agent wrote, twice.
Each showed an error with **Retry**, which runs the same step again and fails the same way, and the inspector error also came as a toast with no button at all.
0275 already let an agent fix a checkout git cannot read, but only that one finding, behind **Ask an agent**.
The user asked to "self-heal malini whenever it happens" and to be "as defensive about errors on users' end as possible".
Of three prototypes (fix quietly, fix then tell, ask first) the user picked ask first, with "fix it -> autofix; rm retry btn".

## Decision

- **One button, Autofix.** A failed dependency install, an inspector that did not start, the toasts **An extension could not start** and **Workstream inspector could not start**, and the `unknown` checkout finding each offer **Autofix**, and no **Retry**.
  The install keeps **Dismiss** in the top bar, and a failed copy keeps **Retry** and **Remove**, since no folder exists yet for an agent to work in.
- **Autofix is an agent turn.** `autofixCommand` in `src/lib/chat/application/commands/autofix.command.ts` starts an agent-mode chat in the workstream with `activate: false`, as 0275's checkout fix did, and sends the prompt `autofixPrompt` in `src/lib/chat/domain/autofix-prompt.ts` writes for its subject: `checkout`, `install` or `inspector`.
  Each prompt names the checkout and what failed, says to keep every uncommitted change and never commit or push, and says to change nothing and name the blocker when the cause lies outside the checkout, such as a write the install sandbox refused.
- **Malini runs the step again when the turn ends.** `autofixTurnsStore` keeps one turn per workstream and subject with what to run after it, and `followAutofixTurnsHook` runs it once the session is idle: `repairCheckoutCommand`, `seedWorkstreamDependenciesCommand`, or `retryExtensionRuntimeCommand` with a refresh of workstreams and repositories, which `WorkstreamPage` passes in since the chat domain cannot reach the extensions domain.
- **The chat is Malini's, not the user's.** The prompt goes out `automated`, as Implement's handoff does, so `ChatNamer` names neither the chat nor the workstream from it, and the chat is named `Autofix: <subject>` when it starts.
  `chat.list-sessions` gives each chat `userPrompted`, true once a prompt Malini did not write runs in it, and the fresh chat page keeps the setup steps and starters until a chat has one.
- **The step says an agent works on it.** While the turn runs, the install step reads **Fixing the install · An agent reads the error** and the inspector card swaps **Autofix** for **An agent reads the error**.
- `CheckoutActionKind` `ask-agent` becomes `autofix`, the setup step action `retry-install` becomes `autofix-install`, and `askAgentToFixCheckoutCommand`, `checkoutFixTurnsStore` and `followCheckoutFixTurnsHook` are gone (amends 0273 and 0275).

## Consequences

- A failure with a cause in the checkout gets fixed with one click, and one whose cause lies outside it gets an agent's one-line reason in a chat instead of the same error again.
- A transient failure, such as an extension host that hung, costs an agent turn before the step runs again, where **Retry** cost nothing.
- Autofix waits for the click; Malini still never sends an agent at a failure on its own.
- A failed copy still has only **Retry**, so it stays outside this decision until an agent can work without the workstream folder.
- `tests/e2e/inspector-autofix.spec.ts` fails when an inspector stopped by `.malini/workspace.json` loses **Autofix**, when its prompt loses the error, or when the inspector does not start once the turn ends.
- `tests/e2e/workstream-setup.spec.ts` fails when a failed install shows **Retry**, does not install again once its Autofix turn ends, renames the workstream, or hides the setup steps behind the Autofix chat.
- `sessions.repository.test.ts` fails when a chat with only automated prompts counts as prompted by the user.
- `tests/e2e/checkout-agent-fix.spec.ts` and `tests/e2e/local-extensions.spec.ts` fail when the checkout or a hung inspector loses **Autofix**.
