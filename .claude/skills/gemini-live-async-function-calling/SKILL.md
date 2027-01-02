---
name: gemini-live-async-function-calling
description: Keep a Gemini Live voice/real-time session responsive while a
             tool call is still running, and correctly detect when the agent
             has actually gone idle — use when building a Live API voice
             agent that calls backend functions mid-conversation.
---

# Gemini Live asynchronous function calling

Gemini Live API (`gemini-live-1`, which Google now recommends for production,
plus `gemini-4-live` and `gemini-3.8-live`) runs tool calls asynchronously by
default so a voice session never freezes waiting on a backend call. Getting
this right means controlling *when* the model speaks about a tool result, and
not confusing "this turn finished" with "the agent is actually done."

## Steps

1. Default to non-blocking tool calls: function calls execute with
   `behavior: NON_BLOCKING` by default, so the audio session keeps running —
   including letting the model speak a conversational filler — while your
   client executes the actual function.
2. Set `behavior: BLOCKING` on tools that change state or can't be undone, and
   on tools whose result must land before the model says anything else. With
   `thinking_level` at `LOW` or higher on `gemini-live-1` or `gemini-4-live`,
   and on `gemini-3.8-live-extended-thinking`, only `NON_BLOCKING` works, so
   put your own confirmation in front of those tools there.
3. When you return a function's result, set `scheduling` on the
   `function_response` to control when (or whether) the model speaks about
   it: `SILENT` adds the result to context without generating a spoken
   response and without interrupting the user; `WHEN_IDLE` waits until there
   is no active user interaction before responding; `INTERRUPT` breaks in
   immediately. Unset means `WHEN_IDLE`, so several results sent separately
   each trigger a spoken reply: send the early ones as `SILENT`, or batch
   them. Leave `scheduling` out when thinking is `LOW` or higher, where it
   isn't supported.
4. Never rely on `turn_complete: true` alone to decide the agent is done. With
   async tool calls and interleaved reasoning, a turn can report complete
   while background work — a pending tool call, ongoing reasoning — is still
   in flight.
5. Instead, watch `server_content.interaction_status` (on the Live
   Interactions API, `interaction.status_update`):
   `IN_PROGRESS` means the server is still reasoning, speaking a filler, or
   waiting on an async tool response; `IDLE` means all background reasoning
   and tool calls have actually finished. Gate "the agent is done" logic on
   `IDLE`, not on `turn_complete`.
6. Set `thinking_level` on `gemini-live-1` to trade speed for reasoning (omit
   it for the fastest turns). `gemini-3.8-live` doesn't accept it.

## Sources

- https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/live-api/asynchronous-function-calling — Google, seen 2026-12-29
- https://ai.google.dev/gemini-api/docs/live-tools — Google, seen 2026-12-29
- https://ai.google.dev/gemini-api/docs/live-api/thinking — Google, seen 2026-12-29
- https://ai.google.dev/gemini-api/docs/models/gemini-live-1 — Google, seen 2026-12-29
