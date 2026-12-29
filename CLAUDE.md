# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A single-page web tool ("Prompt Engine" / RV-DATA) that generates Anthropic-style
authoring artifacts — `SKILL.md` files (plus an optional OpenAI `agents/openai.yaml`
companion), agent system prompts (standard + extended Chain-of-Thought), and
`CLAUDE.md` files — from a short natural-language description.
The UI is in Hebrew (RTL). Generation runs through one of four LLM providers —
Google Gemini, Anthropic Claude, OpenAI, or xAI Grok — proxied by a thin Express
server so the API keys never reach the browser. Each provider is enabled only
when its API-key env var is set; unconfigured providers are reported as
unavailable by `GET /api/providers` and rejected by `POST /api/generate`.

## Commands

```bash
npm install        # install deps (express, dotenv)
npm start          # start server on http://localhost:3000 (node server.js)
```

There is no build step, no linter, and no test suite. Node >= 18 is required
(the server relies on the global `fetch`).

To try a change: `npm start`, then open `http://localhost:3000/` (redirects to
`/prompt_eng.html`).

## Architecture

Frontend + thin proxy, one round trip per generation:

1. **`server.js`** — Express app:
   - Serves the `public/` directory as static content — only `public/` is
     exposed, never the repo root. `GET /` redirects to `/prompt_eng.html`.
   - `GET /api/providers` → `{ defaultProvider, providers[] }` listing all four
     providers, their model lists / defaults, `cheapModel` (used for Refine),
     `deepModel` (Deep Thinking only; Gemini, else `null`),
     temperature and maxTokens ranges, and an `available` flag (true when that
     provider's key is set).
   - `POST /api/generate`
     `{ provider?, model?, temperature?, maxTokens?, prompt, systemInstruction }`
     → `{ text, usage? }` where `usage` is `{ inputTokens, outputTokens,
     estCostUsd }` (`estCostUsd` from the approximate `PRICING` table, `null`
     when the model isn't priced). Dispatches through the `PROVIDERS` registry
     (default `gemini`), clamps `temperature` / `maxTokens` to the provider's
     range (Anthropic and OpenAI get no `temperature` param at all), retries with
     `withRetries` (up to 5 attempts, exponential backoff, all within one
     `UPSTREAM_TIMEOUT_MS` budget), and returns 400 / 429 / 502. Provider 4xx
     errors (quota, bad key, unknown model) and timeouts are not retried. Failures
     carry a `code` (`quota` / `overloaded` / `timeout` / `upstream`) that the
     client maps to an `error.code.*` string, else it shows the raw message.
   - **Thinking / reasoning cost control**: current models on all four providers
     think by default, billed as output and counted against the max-tokens cap.
     `anthropicEffort` / `geminiThinkingLevel` / `openAiReasoningEffort` /
     `grokReasoningEffort` ask for low effort (`output_config.effort`,
     `thinkingConfig.thinkingLevel`, `reasoning_effort`) — only on model ids
     known to accept it, since older models 400 on these params (e.g.
     `claude-haiku-4-5` rejects `effort`). Extend the regexes when adding models.
     Usage extraction folds hidden tokens into `outputTokens` (Gemini
     `thoughtsTokenCount`; xAI reasoning tokens via `total_tokens`) so cost
     estimates include them. OpenAI/Grok send `max_completion_tokens`.
   - `POST /api/generate/stream` — same request/validation, returns SSE:
     `data: {"delta":"…"}` per chunk then `data: {"done":true,"usage":{…}}`, or
     `data: {"error":"…","status":…}`. Retries only before the first byte;
     mid-stream errors stop without retry. A finished response with no text
     (`noTextError`: token cap hit while thinking, or a refusal/block) is an error
     with a `code` (`max_tokens` / `no_text`) on both routes; it is never retried
     by the server, and the client doesn't fall back on any error with a `code`.
     `streamProvider()` handles the
     per-provider SSE parsing (Gemini `streamGenerateContent?alt=sse`, Anthropic
     `stream:true`, OpenAI/Grok `stream:true` + `stream_options.include_usage`).
   - In-process fixed-window rate limiter (per `req.ip`) on both `/api/generate*`
     routes — default 20 req / 60s, tunable via `RATE_LIMIT_MAX` /
     `RATE_LIMIT_WINDOW_MS`; 429 + `Retry-After` on exceed.
   - `PROVIDERS` entries carry `buildRequest` / `extractText` / `extractUsage`
     (non-stream) and `buildStreamRequest` / `extractStreamDelta` /
     `extractStreamUsage` (stream). `module.exports` exposes internals for tests.

2. **`public/prompt_eng.html`** — the entire frontend: markup, Tailwind (CDN), and all
   logic in one inline `<script>`. Each generator (`generateSkill`,
   `generateSystemPrompt`, `generateClaudeMd`) builds a `systemInstruction` from
   the `TRANSLATIONS[lang]['tpl.sys.*']` templates (these prompt templates are
   the core IP of the project), calls `generateInto()` (streams via
   `sendGenerateRequestStream`, falls back once to `sendGenerateRequest` — only
   if no text had arrived yet, so a mid-stream failure isn't billed twice), then
   runs a cheap post-validation. The SKILL.md check (`hasSkillFrontmatter`: a
   leading `---` YAML block containing `name:` and `description:`, after
   `splitDocument` removes any wrapping ``` fence the model added) is a hard
   requirement and throws on failure; the CLAUDE.md check (`build` /
   `skill`) is advisory (`console.warn`, output still shown).
   - **SKILL.md / OpenAI companion**: `generateSkill()` targets the open Agent
     Skills standard (agentskills.io) — the format Anthropic published and that
     OpenAI's Codex CLI / ChatGPT also consume unmodified, so the `tpl.sys.skill`
     template is written against that shared spec (not Claude-specific
     invented structure). When `#skillOpenaiToggle` is checked, a second
     generation pass (`tpl.sys.skillOpenai`, fed the already-generated SKILL.md)
     produces OpenAI's own `agents/openai.yaml` companion (ChatGPT UI metadata,
     `allow_implicit_invocation` policy, tool/MCP dependencies) into the sibling
     `#promptOutputOpenai` panel. Companion generation failure is non-fatal to
     the main SKILL.md result; its text rides along on the history entry as
     `companion` and is restored/re-shown alongside the SKILL.md entry.
   - **i18n** (`TRANSLATIONS = { he, en }`, `t(key, vars)`, `applyLang(lang)`):
     ~70 keys, static markup tagged with `data-i18n` / `-html` / `-placeholder` /
     `-title` / `-aria-label`, dynamic strings via `t()`. `#langToggle` flips
     language + `<html dir>` and persists to `localStorage.promptEngineLang`
     (default `he`). Only the templates' output-language sentence differs by lang.
   - **Settings panel** (`#settingsPanel`, `initSettings`): fetches
     `/api/providers`, populates the provider select, editable model
     `<datalist>`, temperature slider, max-tokens field. `getGenerationSettings()`
     merges these into every generate request; persisted in
     `localStorage.promptEngineSettings`. A saved model is reused on load only
     while the provider's `models` list still contains it; otherwise the field
     resets to `defaultModel` (so hand-typed custom IDs don't survive a reload).
     Temperature control hides when the
     provider reports `temperature: null` (Anthropic, OpenAI). Fetch failure → panel
     disables, requests use server defaults. `#cheapRefineToggle` (default on,
     saved as `cheapRefine`) makes Refine use the provider's `cheapModel`.
     `#deepModelToggle` (default on, saved as `deepThinkingModel`) makes Deep
     Thinking use `deepModel`: `generateDeep` waits up to `DEEP_WAIT_MS` (sent as
     `waitMs`, which can only shorten the server's wait), then falls back to the
     main model on `overloaded` / `quota` / `timeout` and says so in `.panel-note`.
   - **Streaming**: `generateInto(payload, outputDiv)` shows the panel, calls
     `showOutput` on each delta, returns `{ text, usage }`.
   - **Panel errors**: the `<pre>` holds only documents. Errors go through
     `showError` into the panel's `.panel-error` line, so a mid-stream failure
     keeps the partial text and a failed Rewrite restores the original document.
   - **Usage line** (`renderUsage`): muted token count + `~$cost` (or "עלות לא
     ידועה" / "unknown cost") under each panel, from the response `usage`.
   - **Refine** (`refinePanel`): the `.refine-bar` under each panel re-sends the
     current `<pre>` text + an edit instruction with a generic "edit this
     document" system prompt; result replaces the panel and is saved to history.
     Runs on the provider's `cheapModel` when `#cheapRefineToggle` is on
     (`getCheapRefineModel`). For `SKILL.md` the result goes through the same
     fence strip + `hasSkillFrontmatter` check as generation.
   - **Output length**: each `tpl.sys.*` template (except the YAML companion)
     carries a "be concise" length target (SKILL.md ~60-150 lines, system prompt
     ~300-600 words, CoT ~500-900 words, CLAUDE.md <~100 lines). Output tokens
     are most of the cost, so keep these when editing templates.
   - **Input fidelity**: `buildSystem` appends `FIDELITY_RULES` (keep the
     user's numbers, dates and conditions; don't invent tools or files) to every
     generator template, worded as notes to the author so it doesn't leak into
     the artifact. Don't add today's date: models hard-code it. `tpl.sys.advanced`
     asks for `<approach>` as a task dependency graph: 3-7 task-specific steps
     with outputs, dependencies, parallel steps, and a final constraint check.
     The app itself still makes one call per artifact.
   - **Rewrite context**: `panelRequest` holds the original request per panel;
     `refinePanel` sends it as background and saves it as `request` in history.
   - **Clean files**: every generator and Rewrite passes its result through
     `splitDocument`, which removes a wrapping ``` fence and a lead-in line
     ("Here is the prompt:"); with those left in, a chat model reviews the pasted
     prompt instead of following it. Anything the model wrote
     after it goes to `.panel-note` (`addModelNotes`), not into the file.
   - **No reasoning transcripts**: `tpl.sys.standard` / `tpl.sys.advanced` tell
     the model NOT to make generated prompts ask for written-out chain of
     thought or `<thinking>` tags (the "CoT" prompt uses an `<approach>` section
     and asks for a short method/assumptions/checks summary instead). Prompts
     that demand the model reveal its reasoning get flagged by Claude's
     `reasoning_extraction` safeguard when pasted into claude.ai, and current
     models reason natively anyway.
   - **Download buttons** (`downloadPanel` / `downloadText`): file named by
     `currentPromptKind` — `SKILL.md`, `system-prompt.md`, `system-prompt-cot.md`,
     `CLAUDE.md`.
   - History (last 50) in `localStorage.promptEngineHistory` — nothing
     server-side. Entries record `settings: { provider, model }` and `usage`
     when present — the settings the request was sent with; a Rewrite or
     Deep Thinking run on another model also stores `mainModel`, which is what Restore puts back. Imported entries
     are untrusted: `renderHistory` sets their values via `textContent` only.
     Older entries without them still render. Export/import as JSON
     (`exportHistory` / `importHistory`, merge-by-`id`).

3. **`public/ai_agents_expert_cheat_sheet.html`** — a standalone static reference page
   (uses Chart.js via CDN). Not wired to the server or the generator; safe to
   edit independently.

### Config

Environment (via `.env`, git-ignored):

| var                    | used by     | default in code                                      |
|------------------------|-------------|------------------------------------------------------|
| `GEMINI_API_KEY`       | server only | none — enables the Gemini provider                   |
| `ANTHROPIC_API_KEY`    | server only | none — enables the Anthropic Claude provider         |
| `OPENAI_API_KEY`       | server only | none — enables the OpenAI provider                   |
| `XAI_API_KEY`          | server only | none — enables the xAI Grok provider                 |
| `GEMINI_MODEL`         | server only | `gemini-3.5-flash-lite` — overrides Gemini's default model |
| `PORT`                 | server      | `3000`                                              |
| `RATE_LIMIT_MAX`       | server only | `20` (requests per window)                          |
| `RATE_LIMIT_WINDOW_MS` | server only | `60000` (window length in ms)                       |
| `UPSTREAM_TIMEOUT_MS`  | server only | `120000` (wait for a provider to start answering)   |

At least one provider key must be set or every `/api/generate` call fails (the
server logs a startup warning listing unconfigured providers, and a louder one
if none are configured). Each provider has a built-in default model; the
frontend may send an explicit `model` (free-form, validated against
`/^[A-Za-z0-9._:\-]{1,100}$/`, not restricted to the advertised list).
`GEMINI_MODEL` overrides Gemini's default model only.

## Conventions

- Frontend is deliberately dependency-free and single-file. Keep new UI logic in
  the same inline script unless there's a strong reason to add a build step.
- Every user-facing string goes through the i18n system — add a key to BOTH
  `TRANSLATIONS.he` and `TRANSLATIONS.en` and reference it via `data-i18n*` or
  `t()`. Never hardcode a visible string. Keep structural/XML tokens in the
  generator templates in English in both languages.
- When editing a generator, update its post-validation check to match the new
  expected output shape, or generations will spuriously "fail validation".
- The `PROVIDERS` model lists and the `PRICING` table in `server.js` are
  hand-maintained and go stale — `PRICING` values are approximate. The monthly
  skills-refresh PR flags provider changes worth reconciling here.
- Only `public/` is served. The two HTML pages live in `public/`; the repo root
  (`.env`, `CLAUDE.md`, etc.) is not exposed. Put anything meant to be reachable
  in the browser into `public/`, and keep everything else out of it.
