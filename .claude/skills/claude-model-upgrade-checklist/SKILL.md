---
name: claude-model-upgrade-checklist
description: Checklist for moving an app to a newer Claude model, with the changes that break code on Opus 5.6 and Sonnet 5.6. Use when changing a Claude model ID or when a model is being retired.
---

# Claude model upgrade checklist

Work through this when changing a Claude model ID in code. Steps 3-7 describe Claude Opus 5.6 and Sonnet 5.6; for another model, check each one in its migration guide.

## Steps

1. Read the target model's migration guide in the Claude Platform docs, starting from the model you use now.
2. Find every model ID in code, config and stored settings, and replace retired ones. Check the dates on the model deprecations page.
3. Remove thinking settings that the model rejects: `disabled`, `between_tools` and `budget_tokens` all return a 400. Set `effort` explicitly, because the default is `medium`, and test at least two levels for cost and quality. See `claude-thinking-config-5x`.
4. Replace forced tool calls: `tool_choice` `any` and `tool` return a 400. Handle the `schema_enforcement_failed` stop reason if you use structured outputs or strict tools. See `claude-strict-tool-use`.
5. Keep conversation history append-only. Editing the system prompt, tools or earlier messages returns a 400 when thinking blocks are sent back. See `preserve-thinking-prefix-claude-fable`.
6. If you show thinking summaries live, add another progress indicator, because they now arrive after the reasoning ends. Optionally, stream short titles with `thinking.display: "titles"` (beta `thinking-display-titles-2026-12-01`).
7. Remove other rejected parameters, such as `temperature`, prefilled assistant replies, and `speed: "fast"` where the model doesn't support fast mode. Replace `computer_20251124` with `computer_toolset_20260801`.
8. Check the data retention requirement: Opus 5.6 needs 30-day retention unless Anthropic has authorized otherwise.
9. Run your evals on the new model and compare quality, output length and cost per completed task before switching traffic.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, 2026-12-21 entries, seen 2027-01-02
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools — Anthropic, seen 2026-12-29
- Anthropic's `claude-api` skill, model migration guide — seen 2027-01-02
