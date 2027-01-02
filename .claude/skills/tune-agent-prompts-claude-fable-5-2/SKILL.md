---
name: tune-agent-prompts-claude-fable-5-2
description: Tune system prompts, effort, and harness text for Claude Fable 5.2 agents — fix early stopping, silent long turns, over-delegation, piled-up caution, and unreadable final reports; one fix at a time, measured.
---

# Tune agent prompts for Claude Fable 5.2

Fable 5.2 follows instructions closely, so prompts and harness text written for Fable 5.1 / Opus 5.5 can add cost or side effects. Use this when migrating an agent or when you observe one of the symptoms below. Apply one fix at a time and measure token cost on your own tasks.

## Steps

1. Set `effort` explicitly to `high` (API default), then sweep `medium` and `xhigh` against your evals. Do not reuse a setting tuned on another model. Use `low`/`medium` for fast or high-volume work; reserve `max` for ceiling tests.
2. Audit carried-over text: system prompts, skills, agent files, memory/notes. Remove: standing "always delegate" lines (if over-delegating), prompt-visible token budgets, "answer directly without deliberating" (no longer works at medium+; lower effort instead), "treat the earlier answer as done" lines (suppress self-correction), and rigid style limits that make prose choppy.
3. Early stopping (ending a turn with "what's left" or offering to continue, most at low/medium effort): add a "Finishing work" block telling the model to diagnose and work through ordinary obstacles (errors, timeouts, empty results) but leave deliberate blockers alone and report them. Expect ~30% more output tokens; keep your own confirmation step for risky or irreversible actions.
4. Approvals: name the specific actions needing sign-off ("ask before deleting files") instead of "never X"; list routine steps that need none. Reply to approval prompts with the exact action, not "go".
5. Piled-up caution: delete stale "never retry"/"stop at first error" notes from memory and instruction files; consider restarting a stuck system with trimmed memory.
6. Code ownership: if you want structure improved, say "You are the owner and long-term maintainer of this codebase." Expect +70–80% tokens and unrequested changes — review the diff, not the summary. Omit it when the user wants minimal changes.
7. Silent long turns: first make sure the client renders non-empty `thinking` updates (`thinking.display: "updates"`). Then add a turn-scoped reminder after several silent tool steps, or add to the system prompt: "Every few tool calls, give the user a one-line update on where things stand."
8. Subagent sprawl: check the default subagent model, then rewrite the subagent tool description to state what a subagent costs, when delegation pays off, and how to brief one.
9. Final reports: add a "Communicating clearly" block (low-context reader, key points first, plain short sentences, no invented terms).
10. `stop_reason: "refusal"`: read `stop_details.category`; delete prompt lines that ask the model to write out its reasoning in the reply (use `thinking.display: "summarized"` instead).
11. Make prompt changes only in new conversations (see `preserve-thinking-prefix-claude-fable`).

## Sources

- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2 — Anthropic, seen 2026-12-01
- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, seen 2026-12-01
