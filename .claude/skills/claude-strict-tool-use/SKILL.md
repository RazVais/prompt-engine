---
name: claude-strict-tool-use
description: Get schema-valid tool calls from Claude with strict tool schemas, and replace forced tool_choice (any/tool) on the models that reject it. Reach for this when defining Claude tools, when a specific tool must be called, or when debugging a 400 error on tool_choice.
---

# Strict tool use, and replacing forced tool_choice

Some Claude models return a 400 for `tool_choice` `{"type": "any"}` and
`{"type": "tool", "name": "..."}`. Two separate guarantees are involved:
forcing makes Claude *call* a tool, while `strict: true` makes the *arguments*
match the schema. Strict mode does not make Claude call the tool.

| Forced `any` / `tool` | Models |
|---|---|
| 400 error | Fable 5.1/5.2, Mythos 5.1/5.2, Opus 5.5/5.6, Sonnet 5.5/5.6 |
| Accepted | Other models, including Opus 5, Fable 5 and Haiku 5.5 |

## Steps

1. Add `"strict": true` to the tool definition, next to `name`, and set
   `additionalProperties: false` on every object:
   ```json
   {
     "name": "get_weather",
     "description": "Get the current weather in a given location",
     "strict": true,
     "input_schema": {
       "type": "object",
       "properties": {
         "location": {"type": "string"},
         "unit": {"type": "string", "enum": ["celsius", "fahrenheit"]}
       },
       "required": ["location"],
       "additionalProperties": false
     }
   }
   ```
2. If the model accepts forced calls and you need one, combine
   `tool_choice: {"type": "any"}` with strict tools. That guarantees both the
   call and valid arguments. The forced response skips thinking.
3. If the model rejects forced calls, pick a replacement:
   - You only want data in a fixed shape: use structured outputs
     (`output_config.format`) instead of a tool.
   - You need the tool to run: keep `tool_choice` at `auto`, say in the prompt
     when the tool must be used, then **check that the response has a
     `tool_use` block**. If not, ask again a limited number of times, then
     fail clearly.
4. Check `stop_reason` before running a tool. Don't run calls from a response
   that ended with `max_tokens`, `refusal` or `schema_enforcement_failed`. On
   Opus 5.6 and Sonnet 5.6 the last one arrives as a 200; discard the response
   and resend.
5. Stay within the limits per request: 20 strict tools, 24 optional
   parameters, and 16 parameters with union types, counted across all strict
   tools and any JSON output schema. Avoid recursive schemas.
6. Keep health data (PHI) out of schemas: property names, `enum` values and
   patterns are cached for up to 24 hours after last use.
7. Keep the tool set stable where speed matters. Changing a schema's structure
   or the set of tools compiles the grammar again; changing only a `name` or
   `description` doesn't.

## Sources

- [Define tools: forcing tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools) — Anthropic docs, seen 2026-12-29
- [Structured outputs: limits and caching](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) — Anthropic docs, seen 2026-12-29
- [Strict tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use) — Anthropic docs, seen 2026-11-01
