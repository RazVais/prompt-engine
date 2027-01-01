---
name: claude-resumable-messages
description: Resume a Claude Messages response cut off by max_tokens, server timeout or pause_turn using a resumption token (beta); use instead of re-sending the prompt and paying for regeneration.
---

# Resumable Messages (beta)

A response that stopped at `max_tokens`, a server timeout, or `pause_turn` can be continued rather than restarted. Beta as of 2026-12-22 (header `resumption-2026-10-08`); confirm the current header in the docs.

## Steps

1. Send the request with the beta header `resumption-2026-10-08`.
2. Check `stop_reason`. If it is `max_tokens`, a timeout, or `pause_turn`, and a resumption token is returned, continue; otherwise treat the response as final.
3. Re-send the conversation including the complete content blocks received so far, plus the resumption token.
4. Concatenate the continuation with the earlier output; do not truncate partial blocks yourself.
5. Cap the number of resumptions (e.g. 3) and surface an error beyond that.
6. If a token cap keeps hitting, raise `max_tokens` or lower thinking effort instead of looping.

## Sources

- https://platform.claude.com/docs/en/release-notes/overview — Anthropic, 2026-12-22 entry, seen 2027-01-01
