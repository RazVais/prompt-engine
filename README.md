# Prompt Engine

A small web tool that turns a plain-language description of a workflow into
Anthropic-style authoring files:

- **`SKILL.md`** – a valid Claude Code skill file (frontmatter, imperative steps, XML tags)
- **Agent system prompt** – standard XML-structured, or an extended Chain-of-Thought variant
- **`CLAUDE.md`** – a project configuration file with MCP / skills / build sections

The interface is in Hebrew (right-to-left). Text generation runs through one of
four LLM providers — **Google Gemini, Anthropic Claude, OpenAI, or xAI Grok** —
called through a small local proxy server. A provider shows up in the UI only
when its API key is configured.

**Each person runs their own copy with their own API key(s).** No key is bundled
with this project, and keys never reach the browser — they stay in your local
`.env` and are used only by the server on your machine.

## Requirements

- Node.js 18 or newer ([nodejs.org](https://nodejs.org))
- At least one provider API key:
  - **Google Gemini** — free at https://aistudio.google.com/apikey
  - **Anthropic Claude** — https://console.anthropic.com/
  - **OpenAI** — https://platform.openai.com/api-keys
  - **xAI Grok** — https://console.x.ai/

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your `.env` from the template:

   ```bash
   cp .env.example .env        # Windows PowerShell: copy .env.example .env
   ```

   Then open `.env` and paste your key(s) into the matching line(s):
   `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`.

   At least one provider key is required; unconfigured providers are disabled in
   the UI. The other values have working defaults. `.env` is git-ignored — it is
   never committed or shared. `GEMINI_MODEL` optionally overrides Gemini's
   default model. `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` control the per-IP
   fixed-window rate limit on `POST /api/generate` (default: 20 requests per
   60000 ms; a 429 with a `Retry-After` header is returned when exceeded).

## Run

```bash
npm start
```

Then open **http://localhost:3000/** (it redirects to
**/prompt_eng.html**).

The cheat-sheet page is at **http://localhost:3000/ai_agents_expert_cheat_sheet.html**.

Only the `public/` directory is served; the rest of the repo (including `.env`)
is not reachable from the browser.

## How to use

The UI is Hebrew by default; the button in the top corner (**EN** / **עברית**)
switches the whole interface and text direction to English and back, remembered
across reloads.

1. In **הגדרות יצירה** (Generation settings) at the top, pick the provider, model,
   temperature, and max tokens. Only providers with a configured key are
   selectable; the model box accepts any model ID (not just the suggestions),
   though a model that isn't in the list resets to the default on reload.
   The temperature control is hidden for Anthropic and OpenAI (their current
   models don't take one). **Use a cheaper model for Rewrite** (on by default)
   runs Refine on the provider's cheap model. **Use a stronger model for Deep
   Thinking** (Gemini only, on by default) runs that button on
   `gemini-3.8-flash`, falling back to your main model if it is unavailable. Your choices are remembered in the
   browser.
2. Type a description of your task in the main box (e.g. "build a weekly triathlon
   training plan from heart-rate data in Excel files").
3. Click one of the generator buttons — SKILL.md, standard agent prompt, or
   deep-reasoning (CoT) prompt. Output **streams in** as it is generated, with a
   token count and rough cost estimate shown underneath.
4. For a project config file, use the smaller **CLAUDE.md** box on the right.
5. Use **העתק הכל** / Copy, or **הורד** / Download to save the result as a
   correctly named file (`SKILL.md`, `system-prompt.md`, `system-prompt-cot.md`,
   `CLAUDE.md`).
6. To iterate, type a change in the **תאר שינוי** / describe-a-change box under the
   output and hit **↻ שכתב** / Refine — it rewrites the document with that change.
7. Every result is saved to browser history (last 50). **שחזר** restores one,
   **ייצוא / ייבוא JSON** export/import the history, **נקה הכל** wipes it. History
   lives only in your browser.

## Files

| File | Purpose |
|------|---------|
| `server.js` | Express server: serves `public/`, `GET /api/providers`, `POST /api/generate` and `POST /api/generate/stream` (SSE) to the chosen provider (Gemini / Claude / OpenAI / Grok), token/cost estimate, rate limiter |
| `public/prompt_eng.html` | The generator app (UI + all logic, single file) |
| `public/ai_agents_expert_cheat_sheet.html` | Standalone reference page, not connected to the server |
| `CLAUDE.md` | Guidance for Claude Code working in this repo |
| `IMPROVEMENTS.md` | Known issues and ideas for future work |
| `.claude/skills/` | Skill library, refreshed monthly (see below) |
| `tools/skills-refresh.md` | Instructions the monthly refresh routine follows |
| `tools/sync-skills.ps1` / `.sh` | Copy the repo's skills into `~/.claude/skills/` |

## Monthly skills refresh

A scheduled cloud agent (a Claude Code *routine*) runs once a month, researches
the last ~6 weeks of changes from Anthropic, OpenAI, xAI, and Google, writes or
updates `SKILL.md` files under `.claude/skills/`, and opens a pull request for
review. Nothing lands until you merge.

- **Set it up:** in Claude Code, run `/schedule` and point a monthly routine at
  `tools/skills-refresh.md` (target: this repo). See that file for the full brief.
- **After merging a refresh PR:** `git pull`, then run `pwsh tools/sync-skills.ps1`
  (or `bash tools/sync-skills.sh`) to make the new skills available in every
  Claude Code session on your machine. Skills in `.claude/skills/` are already
  available automatically to sessions opened *in this repo*.

## Notes

- The server retries failed upstream provider calls up to 5 times with exponential backoff, within `UPSTREAM_TIMEOUT_MS` (default 2 minutes). Quota and other 4xx errors are not retried.
- Only `public/` is served. Put browser-facing files there; keep secrets and
  scratch files in the repo root, which is not exposed.
