# 0324 - Always allow on a blocked command allows its verb

Status: accepted

## Context

ADR 0060 made **Always allow** on a call auto mode blocked save the narrowest rule Claude Code can match, which for Bash is the exact command text.
Agents rarely run the same command text twice, so the rule never matched again and the same kind of call kept asking.
On 2026-11-29 the user's Claude Code settings held 61 allow rules, 54 of them exact Bash commands that never matched again and 10 of those `git restore` calls, and the user asked why restoring files in the workstream kept coming back after they had allowed it many times.
Asked what Always allow should cover, the user picked every later `git restore`.
Claude Code checks each command of a chain joined by `&&`, `;` or `|` against its rules on its own, and passes read-only ones such as `tail` without a rule.
A prefix rule on a program whose second word is a file, such as `Bash(rm build:*)`, would also match `rm build ~/anything`.

## Decision

- `autoModeRules` in `packages/agent-bridge/src/claude/permissions.ts` returns a list.
  For Bash, each command of the chain run by `git`, `gh`, `npm`, `pnpm`, `yarn` or `bun` with a plain verb right after it gets `Bash(<program> <verb>:*)`, such as `Bash(git restore:*)` and `Bash(pnpm test:e2e:*)`.
  `exec`, `dlx`, `x` and `run` get no prefix rule, since what runs is the word after them.
- A command with no such verb keeps the exact rule of ADR 0060: `rm build`, `pnpm exec eslint .`, `git -C ../site restore a.ts` and `/usr/bin/git restore` included.
  Every other tool keeps its rule from ADR 0060.
- The bridge writes every rule of the list into `permissions.allow` of the user's Claude Code settings in one write, skipping rules already there, and applies them live with `applyFlagSettings`.
- The approval's `autoModeRule` carries the rules joined by `, `, which the card's tooltip and its settled row show, so the bridge protocol stays at its version.

## Consequences

- One click on a blocked `git restore` lets every later `git restore` through auto mode, in every Claude Code session that reads the user's settings, not only Malini's.
- A broad verb such as `gh api` or `git config` is allowed whole once the user always allows it; the tooltip names the rule before the click.
- Other programs keep asking for each new command until a program is added to `VERB_PROGRAMS`.
- Enforced by `permissions.test.ts`, which pins the rules for a chain and the commands that keep their exact rule, and by `user-settings.test.ts`, which writes several rules once each.
