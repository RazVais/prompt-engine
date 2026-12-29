---
name: claude-mid-conversation-controls
description: Adjust Claude's thinking effort, inject one-turn-only system
             instructions, and show live progress updates during a long
             multi-turn or agentic conversation via the Claude API — all
             without invalidating the prompt cache. Reach for this when
             building an agent loop that runs many turns/tool calls and
             needs to change behavior mid-run cheaply.
---

# Mid-conversation controls for long Claude API sessions

Three beta Claude API features let a
long-running agent change how Claude behaves *mid-conversation* — without
re-sending the system prompt or breaking prompt caching, which a normal
system-prompt edit would do. Use them together when an agent loop runs many
turns/tool calls and needs cheaper turns, one-off instructions, or visible
progress.

## When to reach for this

- The agent has been thinking hard (high effort) but the remaining steps are
  mechanical — drop effort for the rest of the run without a new cache prefix.
- You need to inject a one-time instruction ("the next tool result is
  truncated, ask before retrying") without it lingering in every later turn.
- A tool-call-heavy turn is slow and the UI needs a short status string
  instead of (or in addition to) full extended-thinking output.

## Steps

1. **Change thinking effort mid-run** — append a `role: "system"` message to
   `messages` with empty content and the new level:
   `{"role": "system", "content": [], "output_config": {"effort": "low"}}`.
   Send the `mid-conversation-output-config-2026-07-01` beta header. The
   cached prefix stays valid. The change takes effect at a user turn with new
   input; a user turn holding only `tool_result` blocks doesn't count, so a
   change placed after one inside a tool loop waits. Works on Opus 5 and the
   5.5/5.6, Fable/Mythos 5.1/5.2 models, with adaptive thinking on; Fable 5
   returns a 400.
2. **Inject a turn-scoped instruction** — append a `role: "system"` message
   with `clear_at: "next_user_message"` and text content only. It applies
   until any later `role: "user"` message exists, **including one that only
   carries `tool_result` blocks**, so in a tool loop it lasts for one model
   response. Keep sending the message back unchanged: once cleared it costs
   no input tokens, but deleting it is a history edit. Requires the
   `mid-conversation-system-clear-at-2026-08-21` beta header.
3. **Show progress instead of (or alongside) full thinking** — set
   `thinking.display: "updates"` with the
   `thinking-display-updates-2026-08-18` beta header. Claude returns short
   text progress updates (at most one `thinking` block before each tool
   call) instead of a reasoning summary — good for a UI status line
   during a long tool-call chain. Pass the `thinking` blocks back unchanged.
4. **Combine all three headers** in one request when the agent needs all
   three behaviors (e.g. a long coding-agent run that throttles effort down,
   drops a one-off correction, and streams progress to a status bar).
5. **Keep history append-only.** Add these messages after everything already
   sent and never move, edit or delete them later. Editing `system`, `tools`
   or an earlier message invalidates later thinking blocks: Fable/Mythos 5.2,
   Opus 5.6 and Sonnet 5.6 return a 400 by default on every account, and the
   5.1/5.5 models may do so. See `preserve-thinking-prefix-claude-fable`.
6. **Expect lost reasoning after a model switch.** The API silently drops
   thinking blocks that the new model can't read, so don't rely on them
   surviving the swap.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, seen 2026-09-08 (per-message effort, turn-scoped system messages, thinking display updates, thinking-block preservation — all dated 2026-08-18 to 2026-09-01)
- https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages — Anthropic, seen 2026-12-29
- https://platform.claude.com/docs/en/build-with-claude/thinking — Anthropic, seen 2026-12-29
