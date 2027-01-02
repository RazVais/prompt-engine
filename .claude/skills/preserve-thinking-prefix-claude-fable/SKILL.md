---
name: preserve-thinking-prefix-claude-fable
description: Migrate Messages API code to Claude Fable 5.2, Mythos 5.2, Opus 5.6 or Sonnet 5.6 without 400 thinking-block errors — keep history append-only, change instructions in the newest turn, and update computer-use/advisor/fast-mode settings.
---

# Preserve the thinking prefix on current Claude models

Fable 5.2, Mythos 5.2, Opus 5.6 and Sonnet 5.6 (`claude-fable-5-2`, `claude-mythos-5-2`, `claude-opus-5-6`, `claude-sonnet-5-6`) use *preserved thinking*. If a request edits `system`, `tools`, or any earlier message and still sends back a thinking block from a later turn, the API returns a 400 (prefix check fails) on every account. Fable/Mythos 5.1, Opus 5.5, Sonnet 5.5 and Haiku 5.5 run the same check but may not return the 400. Reach for this skill when migrating a harness to these models, or when a resumed/stored conversation suddenly returns 400.

## Steps

1. Audit the harness for code that mutates history between requests: rewriting `system`, adding/removing/reordering `tools`, trimming or rewording earlier messages, injecting reminders into old turns.
2. Make history append-only. Pass assistant thinking blocks back unmodified.
3. To change instructions mid-conversation, put them in the newest user turn, or append a mid-conversation system message where available. Do not edit the original `system` string.
4. To shorten history, use context editing or server-side compaction. To keep recent turns after the summary, use on-demand compaction (see `claude-on-demand-compaction`). Do not hand-trim messages.
5. Only as a fallback, set `thinking.block_binding.prefix_mismatch_behavior: "drop_block"` (beta header `thinking-binding-controls-2026-08-01`). Measure output tokens first — dropped thinking forces the model to re-think and costs more.
6. When resuming stored conversations, make sure `system` and `tools` are byte-identical to the original run, or start a new conversation.
7. Computer use: replace `computer_20251124` with `computer_toolset_20260801` (the old tool 400s on these models; Bedrock still accepts it for Fable/Mythos 5.2 only).
8. Advisor tool: a Fable 5.2 / Mythos 5.2 executor accepts only those two models as advisor — update the advisor `model` too.
9. Fast mode: use `speed: "fast"` on Fable 5.2 (no beta header). Don't assume Opus 5.6 or Sonnet 5.6 support it. Remove `speed` from any agent still pinned to `claude-opus-4-8` (fast mode removed 2026-11-30).
10. Surface progress: thinking text is empty at the default `thinking.display: "omitted"`. Set `"updates"` (beta `thinking-display-updates-2026-08-18`) or `"summarized"` and render non-empty `thinking` blocks between tool calls.
11. Check data retention: these models require 30-day retention; they are unavailable under zero data retention unless Anthropic authorizes it.
12. Re-run evals; do not carry over a tuned `effort` value — see `tune-agent-prompts-claude-fable-5-2`.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, seen 2026-12-01
- https://platform.claude.com/docs/en/models/fable-5-2/migration-guide — Anthropic, seen 2026-12-01
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2 — Anthropic, seen 2026-12-01
