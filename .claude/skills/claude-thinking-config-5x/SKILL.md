---
name: claude-thinking-config-5x
description: Configure or turn off adaptive thinking on the Claude 5.x models (Opus, Sonnet, Haiku, Fable and Mythos, 5 through 5.6). Reach for this whenever a `thinking` parameter, `budget_tokens`, or a 400 error mentioning thinking comes up while building against the Claude Messages API.
---

# Configuring thinking on the Claude 5.x model family

On every 5.x model thinking is **on by default and adaptive**: the model
decides when and how deeply to think per request. The old
`thinking: {"type": "enabled", "budget_tokens": N}` returns a 400 on all of
them, and models differ in whether thinking can be turned off.

| Model | `disabled` | `between_tools` | Default effort |
|---|---|---|---|
| Fable 5 / 5.1 / 5.2, Mythos 5 / 5.1 / 5.2 | 400 | 400 | `high` |
| Opus 5.5, Opus 5.6, Sonnet 5.6 | 400 | 400 | `medium` |
| Sonnet 5.5 | 400 | Accepted at `high` or below | `high` |
| Opus 5 | Accepted at `high` or below | 400 | `high` |
| Haiku 5.5 | Accepted at `high` or below | 400 | `medium` |
| Sonnet 5 | Accepted | 400 | `high` |

## Steps

1. Find the model in the table before writing the `thinking` parameter.
   Omitting it, or sending `{"type": "adaptive"}`, works on all of them.
   Replace `enabled` + `budget_tokens` with adaptive thinking and `effort`.
2. If a 400 error names `thinking`, check the model and effort level first:
   "accepted at `high` or below" means a 400 at `xhigh` and `max`.
3. Control *depth* with `output_config.effort` (`low`, `medium`, `high`,
   `xhigh`, `max`), and set it explicitly because the default differs by
   model. Where thinking can't be turned off, lower the effort to cut cost and
   latency, or use a model that accepts `disabled`. On Sonnet 5.5,
   `between_tools` is the way to turn thinking off.
4. Set `thinking.display` explicitly if you need to see the reasoning text.
   On 5.x models it defaults to `"omitted"` (thinking blocks come back with
   an empty `thinking` field but are still billed and must still be passed
   back unchanged in multi-turn/tool-use conversations). Use
   `thinking: {"type": "adaptive", "display": "summarized"}` to get the
   summarized reasoning text back.
5. When supporting multiple model versions dynamically, don't hard-code the
   table above — query the Models API (`GET /v1/models/{id}` with the
   relevant beta header) and read `capabilities.thinking.types` (e.g.
   `.disabled`, `.between_tools`) to check what a given model ID accepts
   before sending the parameter.
6. Thinking tokens are billed as output tokens and count toward `max_tokens`
   even when `display` hides the text — size `max_tokens` generously (several
   thousand tokens of headroom) on any adaptive-thinking model.

## Sources

- [Thinking](https://platform.claude.com/docs/en/build-with-claude/thinking) — Anthropic docs, seen 2026-12-29 (per-model configuration table)
- [Claude Platform release notes, Sept 22 2026 (Opus 5.5), Sept 28 2026 (Sonnet 5.5), Oct 7 2026 (Haiku 5.5), Oct 5/15 2026 (Models API capability fields)](https://platform.claude.com/docs/en/release-notes/overview) — Anthropic, seen 2026-11-01
