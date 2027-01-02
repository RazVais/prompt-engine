---
name: claude-resumable-messages
description: Continue a long Claude response that stopped at max_tokens, the server timeout or pause_turn, using a resumption token (beta). Use when long outputs get cut off mid-sentence or mid-tool-call and you want the rest instead of a new answer.
---

# Resumable Messages (beta)

One assistant turn can span several requests: a long response pauses, returns a token, and continues from where it stopped. It works on Claude Opus 4.8 and on Claude 5 and later models. Short responses might not get a token.

## Steps

1. If you use an Anthropic SDK, let it resume for you. In Python: `Anthropic(middleware=[BetaAutoResumeMiddleware(max_resumes=3)])`, then call `client.beta.messages`. It returns the output of all the requests as one response. Skip to step 6.
2. Otherwise, send the beta header `resumption-2026-10-08` **and** `"resumption": {"type": "enabled"}` in the request body. Stream the request, and set your client timeout to the server timeout (60 minutes by default) or higher.
3. Read `stop_details.resumption` in the response. Resume only if its `type` is `available`, and take its `token`.
4. Send the same request again with these changes:
   - Add the response's `content` (complete blocks only) to one `assistant` message at the end of `messages`. Use that same message for every pause in the turn. If `content` is empty, leave `messages` as it is.
   - Set `resumption` to `{"type": "enabled", "token": "<token>"}`.
   - Don't change the model, system prompt, tools or other settings, or the request can fail with `resumption_request_changed`.
5. Don't join text yourself. The API sends an unfinished block again from its start, so a completed block already holds all of its output. Never send `incomplete_content` back. In a live display, skip stream output marked `replayed: true`.
6. Check the final `stop_reason`. The turn is still unfinished if it ended at `max_tokens`, `server_timeout` or `pause_turn` with no token. Don't run the tool calls of a response that ended with `refusal` or `schema_enforcement_failed`.
7. Set a limit on resumes and spending. Every request is billed, and each resume counts the earlier output as input, so a higher `max_tokens` can be cheaper than many resumes.
8. To resume later, store the request, the complete blocks and the token. The token expires after 24 hours and works only in the same organization and workspace.
9. Plan for a missing token. Requests with a strict tool or an output format pause at fewer points, and compaction requests never get a token.

## Sources

- https://platform.claude.com/docs/en/build-with-claude/resumption — Anthropic, seen 2027-01-02
- https://platform.claude.com/docs/en/build-with-claude/resumption-requests — Anthropic, seen 2027-01-02
- https://platform.claude.com/docs/en/build-with-claude/resumption-troubleshooting — Anthropic, seen 2027-01-02
