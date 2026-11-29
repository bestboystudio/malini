# 0322 - A pull request never names a variant

Status: accepted

## Context

[0150](0150-a-pull-request-never-carries-what-you-typed.md) kept the user's `Why:` out of pull requests, but kept each pick as a line of the `## Decisions` section, such as `B · Bold over A · Calm`.
A variant's name is the agent's words, but it describes options the user weighed in a private chat, and the losing ones never reach the code.
A name can carry a client, a product plan or the user's own content, and a pull request on a public repository shows it to everyone.
The user asked that Malini stop putting variant names in the pull request description, since they can leak by accident.

## Decision

- Pull request metadata is built only from the agent's `Pull request:` and `Commit:` lines, passed validation commands, the branch and the changed files.
- The body has no `## Decisions` section: `PullRequestAutomationContext` in `apps/malini/src/lib/shared/repositories/domain/pull-request-metadata.ts` has no `decisions`, and `workstreamShipContext` in `apps/malini/src/lib/chat/platform/ship-context.repository.ts` reads no variant picks.
- `decisionLine` and `variantDecisions` are gone from `apps/malini/src/lib/chat/domain/variant-pick.ts`; this reverses the part of [0048](0048-reports-carry-comparisons-variants-and-next-steps.md) that turned picks into that section.
- As in 0150, the pick's reason and the chat's name never reach GitHub, and a title with no authored line falls back to the branch, then the files changed, then `Update workstream`.

## Consequences

- The options, the pick and its reason live only in the chat, on the pick step; the agent can still state what it built in its `Pull request:` line or the code.
- Pull requests opened before this change keep their `## Decisions` lines until someone edits them out.
- `ship-context.repository.test.ts` fails when a variant name, a pick's reason or the chat's name reaches the ship context.
- Anything new added to `PullRequestAutomationContext` must come from agent-authored ship lines or Malini's own derivations, never from a prompt or a report's options; nothing but review enforces that.
