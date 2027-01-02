---
name: claude-async-tools
description: Keep a Claude agent working while a slow tool runs, by answering the call with status "running" and sending the result later (Messages API), or with async_tools in Managed Agents. Use when a build, test run or external job takes minutes and blocks the agent loop.
---

# Async tools on the Claude API

Without async tools, Claude gets none of a turn's tool results until the slowest call returns. With them, your application answers a slow call right away, Claude carries on, and you send the real result when it's ready. For a tool that returns in seconds, an ordinary result is simpler and cheaper. No beta header is needed.

Steps 1-9 are for the Messages API. Managed Agents works differently: see step 10.

## Steps

1. Check that the setup supports it:
   - The model is Claude Opus 4.8 or newer. In code, read `capabilities.async_tools.supported` from the Models API.
   - The slow tool is a custom tool that you define. Server tools, MCP connector tools and Anthropic's own client tools (bash, text editor, memory, computer use) can't be async.
   - You write the tool loop yourself. The SDK tool runner doesn't support async tools, and neither do Message Batches or on-demand compaction.
2. Declare the wait tool in `tools` from the first request and keep it there:
   `{"type": "wait_20261101", "name": "wait", "max_wait_seconds": 600}`.
   A request that contains a running or late result without it returns a 400. The API doesn't enforce the time limit; your code does.
3. When Claude calls the slow tool, start the work in the background, store the `tool_use_id` with the job, and answer at once:
   ```json
   {"type": "tool_result", "tool_use_id": "toolu_01", "status": "running",
    "content": "Started job 12. The tests are still running."}
   ```
   Answer the response's other tool calls in the same message.
4. When Claude calls `wait`, hold that call until a result arrives, the user writes, or the time limit passes. Don't hold it if no call is running or if the same response also calls another tool.
5. Send the real result as a second `tool_result` with the same `tool_use_id` and no `status`. If a `wait` call is open, answer it in the same message (`"A result arrived."`). Put results before any text.
6. Wait for a response from Claude between two results for the same call, and send nothing for a call after its final result. Keep the call, its results and the tool's definition in later requests.
7. Don't stop the loop at `end_turn` while a call is running. Claude may end its turn to report progress; send the late result in a new `user` message when it's ready.
8. If the job fails or is stopped, send a final result with `"status": "failed"` and text that says what happened. Don't set `status` and `is_error` on the same block. This doesn't stop the job itself, so stop that in your own code.
9. Protect risky steps in your own code. Claude keeps working while a call runs, so it can call a deploy or payment tool before a check or approval has finished. Refuse the call until your own records show that the approval passed, and treat late results as untrusted text. Make repeat calls safe, because Claude sometimes calls the same tool again.
10. In Managed Agents, set `async_tools: {"type": "enabled"}` when you create the session; it can't be changed later. The server tracks the running calls, so don't send `"running"` results or declare the wait tool. Answer each call when its event arrives rather than waiting for the session to go idle. Put the `always_ask` permission policy on tools that need approval: it holds only that call, not the agent's other work.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, 2026-12-09 entry, seen 2027-01-02
- https://platform.claude.com/docs/en/managed-agents/async-tools — Anthropic (details taken from Anthropic's `claude-api` skill, seen 2027-01-02)
