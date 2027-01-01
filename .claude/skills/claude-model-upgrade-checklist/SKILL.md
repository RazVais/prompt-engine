---
name: claude-model-upgrade-checklist
description: Checklist for moving an app to newer Claude models (Opus/Sonnet 5.6 era): set effort explicitly, adjust thinking-summary UI, handle schema_enforcement_failed, and replace retired model IDs.
---

# Claude model upgrade checklist

Use when changing a Claude model ID in code or when a provider deprecation notice lands.

## Steps

1. Look up the target model's migration guide in the Claude Platform docs.
2. Replace retired or deprecated IDs (see the release notes' deprecation section for dates).
3. Set `effort` explicitly; Sonnet 5.6 defaults to `medium` with always-on thinking. Test at least two levels for cost and quality.
4. If you stream thinking summaries to users, note they now arrive after reasoning ends; add another progress indicator. Optionally try `thinking.display: "titles"` (beta `thinking-display-titles-2026-12-01`).
5. For structured outputs or strict tool calls, handle the new `schema_enforcement_failed` stop reason before switching.
6. Remove parameters the new model rejects (e.g. `speed: "fast"` on models where fast mode was removed).
7. Re-run your evals on the new model and compare output length, since token use drives cost.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, 2026-12-21 entries, seen 2027-01-01
