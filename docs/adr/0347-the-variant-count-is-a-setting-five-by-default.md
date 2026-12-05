# 0347 - The variant count is a setting, five by default

Status: accepted

## Context

ADR 0048 made `![Variant A: Name - note](path)` embeds, two or more, the picker a report offers, and `instructions.ts` told the agent to "make two to four variants".
An agent asked for ten directions read that as the picker's capacity, built one gallery page under `.context/` instead, and explained: "The Malini picker shows 2 to 4 variants of one choice in each turn. You asked for 10, so I made one gallery page."
The renderer never had that limit: `parseTurnReport` takes any number of variant embeds, and the Variants strip steps through all of them.
The user called it an "obvious mistake on our end" and asked that Malini "default to recommending 5 variants, and have that value possible to change in settings", and on the first slider said the "max variants value should be 50".

## Decision

- `chat.variant-count` in `src/contract/agent.ts` holds the number, read by `variantCountOf`: 5 until the user picks one, held to `VARIANT_COUNT_RANGE`, 2 to 50.
- `turnSettings` in `src/lib/chat/platform/agent/service.ts` reads it for each prompt, and `send_prompt` carries it as `variants`, which the bridge's `parseCommandLine` accepts only as a whole number in that range.
- `maliniInstructions` in `packages/agent-bridge/src/claude/instructions.ts` tells the agent to make that many variants, "the number the user set in Settings, or exactly as many as they ask for in the prompt: the picker takes any number", names a gallery page among the ways it must never offer them, and asks for "every variant of one choice" per set.
- `canContinue` in `session.ts` compares `variants`, so a new count gives the chat's next prompt a fresh Claude Code, as a new theme does.
- **Settings → Agents → Variants** is a slider from 2 to 50 with the recommended 5 marked, in `VariantCountSettings.svelte`, beside the context window slider it copies.
- Its line is "How many takes you get on one question. Agents don't mind, ask for ten if you must", the user's pick of five drafts shown in the real Settings window, on the brand voice's **Glad to be here** rule: the fact, then the agents' own view of the reader's pace.

## Consequences

- An agent asked for a number builds that number, whatever the setting says, and offers them in the picker.
- The bridge and the contract each hold the 2 to 50 range, as they do for the context window; a change to one must reach the other.
- Enforced by `instructions.test.ts` (the count in the prompt, 5 by default), `protocol.test.ts` (a count off the slider is refused), `agent.test.ts` (`variantCountOf`) and `tests/e2e/settings.spec.ts` ("Settings → Agents sets how many variants an agent offers, 5 until the user moves it").
