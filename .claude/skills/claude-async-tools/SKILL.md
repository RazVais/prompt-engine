---
name: claude-async-tools
description: Answer slow tool calls immediately with status "running" on the Claude Messages API (or async_tools in Managed Agents) and deliver the real result later; use when a tool takes long enough to block the agent loop.
---

# Async tools on the Claude API

Slow tools (builds, searches, long jobs) stall the loop if the model must wait for `tool_result`. Async tools let the agent keep working and receive the real result when ready. Released 2026-12-09; verify current parameter names in the docs before relying on them.

## Steps

1. Identify tools whose latency exceeds a few seconds and whose result is not needed for the model's next step.
2. On the Messages API, reply to the `tool_use` block at once with a `tool_result` whose `status` is `"running"`.
3. Start the real work in the background; store the `tool_use_id` with the job.
4. When the job finishes, send the real `tool_result` for that `tool_use_id` in a later request.
5. In Managed Agents, enable with `async_tools: {"type": "enabled"}` at session creation.
6. For custom tools in Managed Agents, choose a permission policy: `auto` (server evaluates each call) or `always_ask` (you approve each call).
7. Handle failure: if the job errors or times out, still send a final `tool_result` marking the error so the model does not wait forever.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, 2026-12-09 entry, seen 2027-01-01
