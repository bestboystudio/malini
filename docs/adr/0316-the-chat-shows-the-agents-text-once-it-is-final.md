# 0316 - The chat shows the agent's text once it is final

Status: accepted

## Context

ADR 0178 holds the last top-level reply for the reply check, and the check's feedback drops that reply and discards its streamed preview.
ADR 0285 runs the check on every reply that may ask the user, and ADR 0296 on every reply by default, so the chat often streamed a reply and then took it back.
The user saw "a run summary and it's getting generated and I see text already but then it disappears and it reprocesses again".
The local history held 30 sent-back replies in one week, across 27 chats.
Recorded in the app, the draft showed for 8 s, the chat had no reply for 4 s while the rewrite thought, and then the rewrite streamed.
The user turned down every way to show the change, a swap with a note, a fold into a step and a retype of the changed words: "Why do we need to retype anything? Why do we need to swap anything?"

## Decision

- `ClaudeTranscript` in `packages/agent-bridge/src/claude/transcript.ts` records a top-level `text_delta` and emits no `assistant.delta`, so a text block shows whole, as its `assistant.message`.
- The last top-level reply stays held until the next block, message or result, as ADR 0178 says, and the `Stop hook feedback:` message drops it with no event, so a sent-back reply never reaches main or the chat.
- `stream.discarded` lists only thinking blocks and tool inputs, the blocks that still stream, and a text block cut off before its final message sends nothing.
- Thinking and tool input still stream, and an interrupt still settles the text recorded so far as an `assistant.message`.
- `assistant.delta` stays in the bridge protocol and the renderer still draws it, since the fake bridge and the landing demo send it.

## Consequences

- The chat never shows a reply the check sends back, and never swaps or retypes text it has shown.
- Text no longer types in: a block shows once the next one starts, and the last reply once the check passes it, about three to five seconds after the agent stops writing when the check runs.
- The working timer and the streamed thoughts carry that wait.
- ADR 0227's streamed preview without its footer no longer comes from the real bridge; the card still shows when the held report lands.
- ADR 0018 still holds for every block that streams.
- The landing demo in `apps/malini/src/renderer/demo/demo-live.ts` still types its answers in, unlike the app.
- Enforced by `transcript.test.ts` ("streams thinking, and shows text only once its block is whole", "never shows a reply the reply check sends back, only its rewrite", "sends no discard for text cut off before it shows" and "keeps the text a steered turn streamed in that turn, once, under its own run").
