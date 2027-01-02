---
name: claude-on-demand-compaction
description: Summarize a Claude API conversation on your own schedule (not a fixed token threshold) using the beta `compaction` request parameter, to keep a long-running agent or chat session inside the context window. Reach for this when building an agent loop that needs to compact context explicitly, or when you see a `compaction_*` error code from the Claude Messages API.
---

# On-demand compaction (Claude API, beta)

On-demand compaction lets *your application* decide when to summarize a
Claude conversation, rather than relying on the server's fixed input-token
threshold (the older `compact_20260112` / "threshold compaction" feature).
Send one request with a `compaction` parameter; Claude replies with a single
`compaction` block containing a summary instead of a normal turn. Swap that
block in for the messages it covers, and continue the conversation from
there.

## Steps

1. Check that the model supports it: read `capabilities.compaction` from the
   Models API with the beta header. Then add the beta header `compact-2026-09-04` to the compaction request *and*
   to every later request that carries the resulting `compaction` block
   (Python/TS/etc. SDKs: use the `client.beta.messages` namespace and pass
   `betas=["compact-2026-09-04"]`).
2. To ask for a summary, send the conversation as it stands with
   `"compaction": {"type": "summarize"}` and no new user turn. The response
   has `stop_reason: "compaction"` and one content block:
   ```json
   {
     "content": [{"type": "compaction", "content": "Summary of the conversation: ...", "signature": "EuYB..."}],
     "stop_reason": "compaction"
   }
   ```
   Set `max_tokens` to 16,000 or more — it caps the whole summarization
   call, thinking included. Keep the same model, `system`, `tools` and
   `thinking` settings as the conversation.
3. Before compacting, resolve any dangling tool call: if the last `assistant`
   turn ends in a tool use with no result yet, send that tool's result first
   — a compaction request is rejected otherwise. Also don't set
   `stop_sequences`, a structured-output `output_config.format`, or
   `tool_choice` of type `"any"`/`"tool"` on the compaction request itself —
   all three are rejected on this call.
4. Check `stop_reason` before assuming you got a summary — a 200 response
   with empty content is normal when the model couldn't summarize cleanly
   (`"max_tokens"` → resend with a larger budget;
   `"model_context_window_exceeded"` → send fewer messages; `"tool_use"` →
   add `instructions` telling it not to call tools; `"refusal"`/`"end_turn"` →
   just continue without a summary and try again after the next turn).
5. To continue, **replace** (don't append) your history: put the returned
   `compaction` block first in `messages` — either as its own `assistant`
   message or as the first content block — remove every message it
   summarizes, and keep the block's `signature` byte-for-byte as returned.
   Forgetting to strip the summarized messages, or editing the block, causes
   a 400 (`compaction_block_misplaced`, `compaction_signature_invalid`, or a
   generic "extra inputs are not permitted" schema error if you re-serialize
   with a plain `model_dump()`/`to_dict()`-equivalent that injects null
   fields — use `exclude_none=True` style serialization).
   Images, documents and fetched pages in the summarized messages are gone;
   send again anything a later turn needs. A `role: "system"` message in that
   range stops applying too, so restate it if it still matters.
   **To keep recent turns word for word**, summarize an earlier point: send
   exactly the `messages` of a request you already made, then put the block
   first, followed by every later message unchanged. The first kept message
   must not have the same role as the last summarized one, or be a
   `role: "system"` message.
6. Pick your own trigger instead of a server threshold: after each turn, sum
   `usage.input_tokens + usage.output_tokens` (plus
   `cache_read_input_tokens`/`cache_creation_input_tokens` if you use prompt
   caching) and compact once that total approaches your real budget — well
   below the model's context window, not at the edge of it.
7. Billing: the summarization call's own `input_tokens`/`output_tokens` are
   reported only inside `usage.iterations` (as a `"compaction"` entry); the
   top-level `usage.input_tokens`/`output_tokens` on that response are zero.
   Sum `usage.iterations` to get the true billed total for a turn that
   triggers compaction.
8. If you use the SDK tool runner, don't hand-roll the request at all — call
   `compact_before_next_turn()` (TS/Java/PHP: `compactBeforeNextTurn()`;
   C#/Go: `CompactBeforeNextTurn()`) on a runner created with the
   `compact-2026-09-04` beta; it swaps history for you after the current
   turn's tool calls finish.
9. Pass `compaction.instructions` only when the default summary drops
   something you need: it replaces the whole built-in prompt, so also ask for
   text only and no tool calls.
10. Don't combine this with threshold compaction: `compaction` and
   `context_management` (the `compact_20260112` edit) can't be set on the
   same request, and a runner refuses to compact on-demand while its
   `context_management` still has a compaction edit configured.

## Sources

- [Compaction on demand](https://platform.claude.com/docs/en/build-with-claude/compaction-on-demand) — Anthropic docs, seen 2026-12-29
- [Claude Platform release notes, Sept 14 2026 — on-demand compaction beta (`compact-2026-09-04`)](https://platform.claude.com/docs/en/release-notes/overview) — Anthropic, seen 2026-11-01
