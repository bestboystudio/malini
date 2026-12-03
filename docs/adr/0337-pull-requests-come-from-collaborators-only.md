# 0337 - Pull requests come from collaborators only

Status: accepted

## Context

0084 let anyone open a pull request and made them sign `CLA.md` through a bot in `.github/workflows/cla.yml`, on `pull_request_target`.
On 2026-12-02 GitHub began to restrict `pull_request_target` on public repositories by default, so the workflow ended in a startup failure on every pull request.
The `main` ruleset required its `contributor license agreement` status, so every pull request waited on a status that never came.
Simon does not want pull requests from other people: outside contributors report issues instead.

## Decision

The repository's `pull_request_creation_policy` is `collaborators_only`, so only collaborators open pull requests.
`.github/workflows/cla.yml` is gone, and the `main` ruleset no longer has a `required_status_checks` rule.
The README's Contributing section sends people to issues.
`CLA.md` and the `cla-signatures` branch stay, as the record of what past contributors signed.
0084's license, copyright line, `TRADEMARKS.md`, `NOTICE` and About panel decisions stand unchanged.

## Consequences

No outside code arrives, so no contribution needs a license grant, and Malini can be relicensed without asking anyone new.
No workflow runs with a write token on a pull request event, so the pinned third-party CLA action is gone from the supply chain.
A collaborator added later is trusted without a CLA, so adding one means a CLA conversation first.
Nothing in the repository enforces the policy: it lives in the GitHub repository settings, and the README is the only place that states it.
