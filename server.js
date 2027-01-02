require('dotenv').config();

const express = require('express');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

// Rewrite sends the whole document back, so allow bodies well above the 100 KB
// default (a max-length Hebrew document can run to several hundred KB).
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => res.redirect('/prompt_eng.html'));

// ---------------------------------------------------------------------------
// Provider registry
// ---------------------------------------------------------------------------

const DEFAULT_PROVIDER = 'gemini';
const PROVIDER_IDS = ['gemini', 'anthropic', 'openai', 'grok'];

const PROVIDER_ENV = {
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  grok: 'XAI_API_KEY'
};

const MODEL_NAME_RE = /^[A-Za-z0-9._:\-]{1,100}$/;

function keyFor(id) {
  return process.env[PROVIDER_ENV[id]] || '';
}

function isConfigured(id) {
  return Boolean(keyFor(id));
}

// Chat-completions usage -> {inputTokens, outputTokens} (or null). Output is
// derived from total_tokens when present so hidden reasoning tokens are
// counted either way: OpenAI folds them into completion_tokens, while xAI
// reports them separately (completion_tokens_details.reasoning_tokens) and
// only includes them in total_tokens.
function openAiUsage(u) {
  if (!u) return null;
  const out = {};
  if (typeof u.prompt_tokens === 'number') out.inputTokens = u.prompt_tokens;
  if (typeof u.completion_tokens === 'number') out.outputTokens = u.completion_tokens;
  if (
    typeof u.total_tokens === 'number' &&
    typeof u.prompt_tokens === 'number' &&
    u.total_tokens - u.prompt_tokens > (out.outputTokens || 0)
  ) {
    out.outputTokens = u.total_tokens - u.prompt_tokens;
  }
  return Object.keys(out).length ? out : null;
}

// All answer text in a Gemini response or stream chunk. A candidate can hold
// several parts; reading only the first one cuts the document short. Thought
// summaries are skipped.
function geminiText(json) {
  const candidate = json && json.candidates && json.candidates[0];
  const parts = (candidate && candidate.content && candidate.content.parts) || [];
  return parts
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
}

// Gemini usageMetadata -> {inputTokens, outputTokens} (or null). Thinking
// tokens (thoughtsTokenCount) bill at the output rate but are reported apart
// from candidatesTokenCount, so fold them in.
function geminiUsage(u) {
  if (!u) return null;
  const out = {};
  if (typeof u.promptTokenCount === 'number') out.inputTokens = u.promptTokenCount;
  if (typeof u.candidatesTokenCount === 'number' || typeof u.thoughtsTokenCount === 'number') {
    out.outputTokens = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  }
  return Object.keys(out).length ? out : null;
}

// Current models on every provider "think" by default, and those hidden
// tokens bill as output and count against the max-tokens cap. Document
// generation doesn't need deep reasoning, so each provider asks for its lowest
// useful effort — but only on models known to accept the setting (older
// models reject it with a 400). Each helper returns undefined when the model
// should be left at its default.
function anthropicEffort(model) {
  // Claude 5.x family accepts output_config.effort; claude-haiku-4-5 rejects it.
  return /^claude-[a-z]+-5(-|$)/.test(model) ? 'low' : undefined;
}

function geminiThinkingLevel(model) {
  // Flash-Lite models already default to minimal thinking; these default
  // higher (3.8 Flash: medium, Gemini 4: high) and accept 'low'.
  return model === 'gemini-3.8-flash' || /^gemini-4-/.test(model) ? 'low' : undefined;
}

function openAiReasoningEffort(model) {
  // GPT-6 and GPT-5.6 models accept 'low' (Astra and Sol reject 'none').
  return /^gpt-(6|5\.6)/.test(model) ? 'low' : undefined;
}

function grokReasoningEffort(model) {
  // grok-4.3/4.5/4.6/4.7 accept 'low'; the 4.20 models are left alone.
  return /^grok-4\.(3|5|6|7)$/.test(model) ? 'low' : undefined;
}

// An OpenAI-compatible chat-completions provider (OpenAI itself and xAI Grok).
// `temperature` is the advertised range, or null when the models reject it.
// `reasoningEffort(model)` returns a reasoning_effort value or undefined.
function openAiCompatible({
  id,
  label,
  url,
  models,
  defaultModel,
  cheapModel,
  maxTokens,
  temperature,
  reasoningEffort
}) {
  return {
    label,
    envKey: PROVIDER_ENV[id],
    models,
    defaultModel,
    cheapModel,
    temperature,
    maxTokens,
    buildRequest({ model, system, prompt, temperature, maxTokens: max }) {
      const body = {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt }
        ],
        // max_tokens is deprecated on both OpenAI and xAI.
        max_completion_tokens: max
      };
      if (typeof temperature === 'number') {
        body.temperature = temperature;
      }
      const effort = reasoningEffort && reasoningEffort(model);
      if (effort) body.reasoning_effort = effort;
      return {
        url,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${keyFor(id)}`
        },
        body
      };
    },
    extractText(json) {
      return json && json.choices && json.choices[0] && json.choices[0].message
        ? json.choices[0].message.content
        : undefined;
    },
    // Why the model stopped, from a full response or a stream chunk.
    extractStopReason(json) {
      return (json && json.choices && json.choices[0] && json.choices[0].finish_reason) || null;
    },
    // Non-stream response JSON -> {inputTokens, outputTokens} (or null).
    extractUsage(json) {
      return openAiUsage(json && json.usage);
    },
    buildStreamRequest(opts) {
      const base = this.buildRequest(opts);
      return {
        url: base.url,
        headers: base.headers,
        body: { ...base.body, stream: true, stream_options: { include_usage: true } }
      };
    },
    // One parsed SSE `data:` object -> text delta (or null).
    extractStreamDelta(json) {
      return json &&
        json.choices &&
        json.choices[0] &&
        json.choices[0].delta &&
        typeof json.choices[0].delta.content === 'string'
        ? json.choices[0].delta.content
        : null;
    },
    // Final usage-only chunk -> {inputTokens, outputTokens} (or null).
    extractStreamUsage(json) {
      return openAiUsage(json && json.usage);
    }
  };
}

const PROVIDERS = {
  gemini: {
    label: 'Google Gemini',
    envKey: PROVIDER_ENV.gemini,
    models: [
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
      'gemini-4-carbon',
      'gemini-2.5-flash-lite'
    ],
    get defaultModel() {
      return process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    },
    // Used for Refine ("Rewrite") when the cheaper-rewrite setting is on.
    cheapModel: 'gemini-2.5-flash-lite',
    // Used only for Deep Thinking prompts. Kept out of `models` because it is
    // often overloaded; the client falls back to the main model.
    deepModel: 'gemini-3.8-flash',
    temperature: { min: 0, max: 2, default: 0, step: 0.1 },
    // The cap covers thinking tokens too, so the default leaves headroom.
    maxTokens: { min: 256, max: 65536, default: 16384 },
    buildRequest({ model, system, prompt, temperature, maxTokens }) {
      const generationConfig = {
        maxOutputTokens: maxTokens,
        topP: 1.0,
        candidateCount: 1
      };
      if (typeof temperature === 'number') {
        generationConfig.temperature = temperature;
      }
      const thinkingLevel = geminiThinkingLevel(model);
      if (thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel };
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${keyFor('gemini')}`,
        headers: { 'Content-Type': 'application/json' },
        body: {
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: system }] },
          generationConfig
        }
      };
    },
    extractText(json) {
      return geminiText(json);
    },
    // A blocked prompt has no candidates, only promptFeedback.blockReason.
    extractStopReason(json) {
      return (
        (json && json.candidates && json.candidates[0] && json.candidates[0].finishReason) ||
        (json && json.promptFeedback && json.promptFeedback.blockReason) ||
        null
      );
    },
    extractUsage(json) {
      return geminiUsage(json && json.usageMetadata);
    },
    buildStreamRequest(opts) {
      const base = this.buildRequest(opts);
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:streamGenerateContent?alt=sse&key=${keyFor('gemini')}`,
        headers: base.headers,
        body: base.body
      };
    },
    extractStreamDelta(json) {
      return geminiText(json) || null;
    },
    extractStreamUsage(json) {
      return geminiUsage(json && json.usageMetadata);
    }
  },

  anthropic: {
    label: 'Anthropic Claude',
    envKey: PROVIDER_ENV.anthropic,
    models: ['claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-opus-5-6', 'claude-opus-5-5', 'claude-fable-5-2'],
    defaultModel: 'claude-sonnet-5-5',
    cheapModel: 'claude-haiku-5-5',
    // Current Claude models reject a `temperature` param, so this provider
    // never accepts one. Always advertised as null in /api/providers.
    temperature: null,
    // max_tokens covers thinking + response text, so the default leaves headroom.
    maxTokens: { min: 256, max: 128000, default: 16384 },
    buildRequest({ model, system, prompt, maxTokens }) {
      const body = {
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: prompt }]
      };
      const effort = anthropicEffort(model);
      if (effort) body.output_config = { effort };
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'content-type': 'application/json',
          'x-api-key': keyFor('anthropic'),
          'anthropic-version': '2023-06-01'
        },
        body
      };
    },
    extractText(json) {
      return (json && Array.isArray(json.content) ? json.content : [])
        .filter((b) => b && b.type === 'text')
        .map((b) => b.text)
        .join('');
    },
    // Top level on a full response, under `delta` on a stream's message_delta.
    extractStopReason(json) {
      return (json && (json.stop_reason || (json.delta && json.delta.stop_reason))) || null;
    },
    extractUsage(json) {
      const u = json && json.usage;
      if (!u) return null;
      const out = {};
      if (typeof u.input_tokens === 'number') out.inputTokens = u.input_tokens;
      if (typeof u.output_tokens === 'number') out.outputTokens = u.output_tokens;
      return Object.keys(out).length ? out : null;
    },
    buildStreamRequest(opts) {
      const base = this.buildRequest(opts);
      return {
        url: base.url,
        headers: base.headers,
        body: { ...base.body, stream: true }
      };
    },
    extractStreamDelta(json) {
      return json &&
        json.type === 'content_block_delta' &&
        json.delta &&
        json.delta.type === 'text_delta' &&
        typeof json.delta.text === 'string'
        ? json.delta.text
        : null;
    },
    // Anthropic reports usage in two pieces: input_tokens on `message_start`
    // and the running output_tokens on `message_delta`. Return whichever piece
    // this chunk carries; streamProvider() accumulates them.
    extractStreamUsage(json) {
      if (
        json &&
        json.type === 'message_start' &&
        json.message &&
        json.message.usage
      ) {
        const u = json.message.usage;
        const out = {};
        if (typeof u.input_tokens === 'number') out.inputTokens = u.input_tokens;
        if (typeof u.output_tokens === 'number') out.outputTokens = u.output_tokens;
        return Object.keys(out).length ? out : null;
      }
      if (
        json &&
        json.type === 'message_delta' &&
        json.usage &&
        typeof json.usage.output_tokens === 'number'
      ) {
        return { outputTokens: json.usage.output_tokens };
      }
      return null;
    }
  },

  openai: openAiCompatible({
    id: 'openai',
    label: 'OpenAI',
    url: 'https://api.openai.com/v1/chat/completions',
    models: ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.6-luna', 'gpt-6.2-astra'],
    defaultModel: 'gpt-6.2-sol',
    cheapModel: 'gpt-6-luna',
    // OpenAI's migration guide says to omit temperature for GPT-6 models.
    temperature: null,
    // max_completion_tokens covers reasoning + visible output.
    maxTokens: { min: 256, max: 128000, default: 16384 },
    reasoningEffort: openAiReasoningEffort
  }),

  grok: openAiCompatible({
    id: 'grok',
    label: 'xAI Grok',
    url: 'https://api.x.ai/v1/chat/completions',
    models: ['grok-4.7', 'grok-4.3', 'grok-4.20-0309-non-reasoning'],
    defaultModel: 'grok-4.7',
    cheapModel: 'grok-4.20-0309-non-reasoning',
    // xAI samples anything above 1 at 1, so advertise 0-1.
    temperature: { min: 0, max: 1, default: 0, step: 0.1 },
    // On xAI, max_completion_tokens caps visible output only.
    maxTokens: { min: 256, max: 128000, default: 16384 },
    reasoningEffort: grokReasoningEffort
  })
};

// ---------------------------------------------------------------------------
// Pricing (APPROXIMATE — update from each provider's pricing page)
// ---------------------------------------------------------------------------
// USD per 1,000,000 tokens, { input, output }. Keyed by exact model id.
// Resolution (see priceFor) falls back to the longest PRICING key that is a
// prefix of the requested model, so dated snapshots such as
// "gpt-4.1-mini-2025-04-14" or "claude-sonnet-5-20991231" still resolve.
// These numbers drift — treat every estimate as a rough figure, not a bill.
// Last reconciled with the official pricing pages on 2026-12-10. Output prices
// include thinking/reasoning tokens, which every provider bills as output.
const PRICING = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  // Introductory rate; Google doubles it to $1.50 / $7.50 on 2027-01-01.
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-2.5-flash-lite': { input: 0.10, output: 0.40 },
  'gemini-4-hydrogen': { input: 1.50, output: 7.50 },
  'gemini-4-neon': { input: 3.00, output: 15.00 },
  'gemini-4-carbon': { input: 4.00, output: 20.00 },
  // Shut down 2026-12-01; Google now serves it as gemini-3.5-flash-lite.
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
  'claude-fable-5-2': { input: 8, output: 40 },
  'claude-opus-5-6': { input: 4, output: 20 },
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  // Prompts up to 100k tokens; longer prompts bill at $0.50 / $2.50.
  'claude-haiku-5-5': { input: 0.10, output: 0.50 },
  'claude-fable-5-1': { input: 10, output: 50 },
  'claude-fable-5': { input: 10, output: 50 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'gpt-6.2-astra': { input: 8, output: 40 },
  'gpt-6.2-sol': { input: 2, output: 10 },
  'gpt-6.1-terra': { input: 1, output: 5 },
  'gpt-6-luna': { input: 0.10, output: 0.50 },
  'gpt-5.6-luna': { input: 0.20, output: 1.20 },
  // gpt-4.1 / gpt-4o dated snapshots shut down 2027-01-14.
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4.1-mini': { input: 0.40, output: 1.60 },
  'gpt-4o': { input: 2.50, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
  'grok-4.7': { input: 2, output: 6 },
  'grok-4.6': { input: 2, output: 6 },
  'grok-4.5': { input: 2, output: 6 },
  'grok-4.3': { input: 1.25, output: 2.50 },
  // Covers the grok-4.20-0309-* and grok-4.20-multi-agent-* variants.
  'grok-4.20': { input: 1.25, output: 2.50 }
};

// Resolve a model id to its { input, output } price: exact match first, then the
// longest PRICING key that is a prefix of the id. Returns null when nothing matches.
function priceFor(model) {
  if (typeof model !== 'string' || !model) return null;
  if (PRICING[model]) return PRICING[model];
  let best = null;
  let bestLen = -1;
  for (const key of Object.keys(PRICING)) {
    if (model.startsWith(key) && key.length > bestLen) {
      best = PRICING[key];
      bestLen = key.length;
    }
  }
  return best;
}

// Estimated USD cost for a generation, rounded to 6 decimals. Returns null when
// the model is not priced (unknown — never guessed).
function estimateCostUsd(model, inputTokens, outputTokens) {
  const price = priceFor(model);
  if (!price) return null;
  const cost =
    ((Number(inputTokens) || 0) / 1e6) * price.input +
    ((Number(outputTokens) || 0) / 1e6) * price.output;
  return Math.round(cost * 1e6) / 1e6;
}

// Normalize a raw provider usage object ({inputTokens?, outputTokens?} or null)
// into the wire shape { inputTokens, outputTokens, estCostUsd } (missing counts
// -> 0, estCostUsd may be null). Returns null when the provider reported no
// token counts at all, so callers can omit `usage` entirely.
function buildUsagePayload(model, rawUsage) {
  if (
    !rawUsage ||
    (typeof rawUsage.inputTokens !== 'number' && typeof rawUsage.outputTokens !== 'number')
  ) {
    return null;
  }
  const inputTokens = Number(rawUsage.inputTokens) || 0;
  const outputTokens = Number(rawUsage.outputTokens) || 0;
  return {
    inputTokens,
    outputTokens,
    estCostUsd: estimateCostUsd(model, inputTokens, outputTokens)
  };
}

// ---------------------------------------------------------------------------
// Startup configuration warnings
// ---------------------------------------------------------------------------

const configuredProviders = PROVIDER_IDS.filter(isConfigured);
const unconfiguredProviders = PROVIDER_IDS.filter((id) => !isConfigured(id));

if (unconfiguredProviders.length > 0) {
  const list = unconfiguredProviders
    .map((id) => `${PROVIDERS[id].label} (${PROVIDER_ENV[id]})`)
    .join(', ');
  console.warn(`WARNING: These providers are not configured and are disabled: ${list}.`);
}
if (configuredProviders.length === 0) {
  console.warn(
    'WARNING: No provider API keys are set. POST /api/generate will fail for every provider until at least one key is configured.'
  );
}

// ---------------------------------------------------------------------------
// Rate limiter (simple in-process fixed-window, per IP, /api/generate only)
// ---------------------------------------------------------------------------

const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX, 10) || 20;
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000;
const rateBuckets = new Map();

// How long to wait for a provider to start answering, across all retries.
const UPSTREAM_TIMEOUT_MS = parseInt(process.env.UPSTREAM_TIMEOUT_MS, 10) || 120000;

function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip;
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    bucket = { count: 0, windowStart: now };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_MAX) {
    const retryAfter = Math.ceil((bucket.windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000);
    res.set('Retry-After', String(Math.max(retryAfter, 1)));
    return res.status(429).json({ error: 'Rate limit exceeded. Try again later.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Resolve the temperature to send upstream. Returns undefined when the provider
// does not accept a temperature param (in which case it must be omitted).
function resolveTemperature(provider, raw) {
  if (!provider.temperature) return undefined;
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : provider.temperature.default;
  return clamp(n, provider.temperature.min, provider.temperature.max);
}

// Resolve max tokens: clamp integers into range, fall back to default otherwise.
function resolveMaxTokens(provider, raw) {
  if (!Number.isInteger(raw)) return provider.maxTokens.default;
  return clamp(raw, provider.maxTokens.min, provider.maxTokens.max);
}

const TOKEN_CAP_STOP_REASONS = new Set(['MAX_TOKENS', 'max_tokens', 'length']);

// Error for a response that contained no text. When the provider reported a
// stop reason the generation finished (and was billed), so it is marked not
// retryable. Without one the response was malformed or cut
// off, and a retry is worthwhile.
function noTextError(provider, stopReason) {
  if (!stopReason) return new Error(`${provider.label} returned an invalid response format.`);
  const capped = TOKEN_CAP_STOP_REASONS.has(stopReason);
  const error = new Error(
    capped
      ? `${provider.label} used all of the max tokens before writing any text. Raise max tokens and try again.`
      : `${provider.label} returned no text (stop reason: ${stopReason}).`
  );
  error.code = capped ? 'max_tokens' : 'no_text';
  error.retryable = false;
  return error;
}

// Error for a non-2xx provider reply. `code` lets the client pick a translated
// message; `retryable` is false when the same request would just fail again
// (quota, bad key, unknown model, rejected parameter).
function upstreamError(provider, status, detail) {
  const error = new Error(
    `${provider.label} returned ${status}: ${JSON.stringify(detail).slice(0, 500)}`
  );
  if (status === 429) error.code = 'quota';
  else if (status === 503 || status === 529) error.code = 'overloaded';
  else error.code = 'upstream';
  error.retryable = status >= 500 || status === 408;
  return error;
}

// POST to a provider, giving up if it hasn't started to answer in timeoutMs.
// The timer stops once headers arrive, so a long generation isn't cut off.
async function fetchUpstream(provider, url, headers, body, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    const timeout = new Error(`${provider.label} did not respond in time.`);
    timeout.code = 'timeout';
    timeout.retryable = false;
    throw timeout;
  } finally {
    clearTimeout(timer);
  }
}

// Run `call(timeoutMs)` with up to 5 attempts and exponential backoff, all
// within one time budget (`budgetMs`). Throws the last error, always with a
// `code`. `canRetry()` returning false (text already streamed) stops retries.
async function withRetries(provider, call, canRetry = () => true, budgetMs = UPSTREAM_TIMEOUT_MS) {
  const deadline = Date.now() + budgetMs;
  let delay = 1000;
  let previous = null;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call(Math.max(deadline - Date.now(), 1));
    } catch (caught) {
      // Running out of time while retrying: the earlier failure says more.
      const error = caught.code === 'timeout' && previous ? previous : caught;
      const retry =
        caught.retryable !== false &&
        canRetry() &&
        attempt < 5 &&
        Date.now() + delay < deadline;
      if (!retry) {
        console.error(`${provider.label} generation failed (attempt ${attempt}):`, error.message);
        if (!error.code) error.code = 'upstream';
        throw error;
      }
      previous = error;
      console.warn(`Attempt ${attempt} failed, retrying in ${delay}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

// Single generic upstream call. Resolves to { text, usage } where usage is a
// raw {inputTokens, outputTokens} object or null when the provider reported no
// token counts. Never logs or embeds the request URL or API key (Gemini's key
// travels in the URL) in any thrown error.
async function callProvider(id, opts, timeoutMs) {
  const provider = PROVIDERS[id];
  const { url, headers, body } = provider.buildRequest(opts);

  const response = await fetchUpstream(provider, url, headers, body, timeoutMs);

  let json = null;
  try {
    json = await response.json();
  } catch (_) {
    json = null;
  }

  if (!response.ok) {
    const detail = json && json.error !== undefined ? json.error : json;
    throw upstreamError(provider, response.status, detail);
  }

  const text = provider.extractText(json);
  if (!text || typeof text !== 'string') {
    throw noTextError(provider, provider.extractStopReason(json));
  }

  const rawUsage =
    typeof provider.extractUsage === 'function' ? provider.extractUsage(json) : null;
  const usage =
    rawUsage &&
    (typeof rawUsage.inputTokens === 'number' || typeof rawUsage.outputTokens === 'number')
      ? rawUsage
      : null;

  return { text, usage };
}

// Streaming counterpart of callProvider. Opens a raw streaming request to the
// provider, parses the SSE body, and invokes onDelta(textChunk) for each chunk.
// Resolves to { usage } where usage is {inputTokens, outputTokens} or null when
// the provider reported none. Like callProvider, never logs or embeds the
// request URL or API key (Gemini's key travels in the URL) in a thrown error.
async function streamProvider(id, opts, onDelta, timeoutMs) {
  const provider = PROVIDERS[id];
  const { url, headers, body } = provider.buildStreamRequest(opts);

  const response = await fetchUpstream(provider, url, headers, body, timeoutMs);

  if (!response.ok) {
    let json = null;
    try {
      json = await response.json();
    } catch (_) {
      json = null;
    }
    const detail = json && json.error !== undefined ? json.error : json;
    throw upstreamError(provider, response.status, detail);
  }
  if (!response.body) {
    throw new Error(`${provider.label} returned an empty response stream.`);
  }

  let gotText = false;
  let stopReason = null;
  let usage = null;
  const mergeUsage = (partial) => {
    if (!partial) return;
    usage = usage || {};
    if (typeof partial.inputTokens === 'number') usage.inputTokens = partial.inputTokens;
    if (typeof partial.outputTokens === 'number') usage.outputTokens = partial.outputTokens;
  };

  const handleLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':') || line.startsWith('event:')) return;
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).replace(/^ /, '');
    if (!payload || payload === '[DONE]') return;

    let json;
    try {
      json = JSON.parse(payload);
    } catch (_) {
      return;
    }

    // Surface a provider error object embedded in the stream.
    if (json && json.error) {
      const detail = typeof json.error === 'string' ? json.error : JSON.stringify(json.error).slice(0, 500);
      throw new Error(`${provider.label} stream error: ${detail}`);
    }

    const delta = provider.extractStreamDelta(json);
    if (typeof delta === 'string' && delta.length > 0) {
      gotText = true;
      onDelta(delta);
    }
    stopReason = provider.extractStopReason(json) || stopReason;
    mergeUsage(provider.extractStreamUsage(json));
  };

  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const rawLine = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      handleLine(rawLine);
    }
  }
  buffer += decoder.decode();
  if (buffer) handleLine(buffer);

  if (!gotText) throw noTextError(provider, stopReason);

  const hasUsage =
    usage && (typeof usage.inputTokens === 'number' || typeof usage.outputTokens === 'number');
  return { usage: hasUsage ? usage : null };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.get('/api/providers', (req, res) => {
  res.json({
    defaultProvider: DEFAULT_PROVIDER,
    providers: PROVIDER_IDS.map((id) => {
      const p = PROVIDERS[id];
      return {
        id,
        label: p.label,
        available: isConfigured(id),
        models: p.models,
        defaultModel: p.defaultModel,
        cheapModel: p.cheapModel || null,
        deepModel: p.deepModel || null,
        temperature: p.temperature,
        maxTokens: p.maxTokens
      };
    })
  });
});

app.post('/api/generate', rateLimit, async (req, res) => {
  const { prompt, systemInstruction } = req.body || {};

  if (
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    typeof systemInstruction !== 'string' ||
    !systemInstruction.trim()
  ) {
    return res.status(400).json({ error: 'Missing prompt or systemInstruction in request body.' });
  }

  const providerId = req.body.provider || DEFAULT_PROVIDER;
  const provider = PROVIDERS[providerId];
  if (!provider) {
    return res.status(400).json({ error: `Unknown provider: ${providerId}` });
  }
  if (!isConfigured(providerId)) {
    return res
      .status(400)
      .json({ error: `Provider ${providerId} is not configured (missing API key).` });
  }

  const model = req.body.model || provider.defaultModel;
  if (!MODEL_NAME_RE.test(model)) {
    return res.status(400).json({ error: 'Invalid model name.' });
  }

  const temperature = resolveTemperature(provider, req.body.temperature);
  const maxTokens = resolveMaxTokens(provider, req.body.maxTokens);

  const opts = { model, system: systemInstruction, prompt, temperature, maxTokens };

  try {
    const { text, usage } = await withRetries(provider, (timeoutMs) =>
      callProvider(providerId, opts, timeoutMs)
    );
    const payload = { text };
    const usagePayload = buildUsagePayload(opts.model, usage);
    if (usagePayload) payload.usage = usagePayload;
    return res.json(payload);
  } catch (error) {
    return res.status(502).json({ error: error.message, code: error.code });
  }
});

// Parse + validate + clamp a /api/generate-shaped body. Returns
// { error, status } on failure or { providerId, provider, opts } on success.
function prepareGenerateRequest(reqBody) {
  const body = reqBody || {};
  const { prompt, systemInstruction } = body;

  if (
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    typeof systemInstruction !== 'string' ||
    !systemInstruction.trim()
  ) {
    return { error: 'Missing prompt or systemInstruction in request body.', status: 400 };
  }

  const providerId = body.provider || DEFAULT_PROVIDER;
  const provider = PROVIDERS[providerId];
  if (!provider) {
    return { error: `Unknown provider: ${providerId}`, status: 400 };
  }
  if (!isConfigured(providerId)) {
    return { error: `Provider ${providerId} is not configured (missing API key).`, status: 400 };
  }

  const model = body.model || provider.defaultModel;
  if (!MODEL_NAME_RE.test(model)) {
    return { error: 'Invalid model name.', status: 400 };
  }

  const temperature = resolveTemperature(provider, body.temperature);
  const maxTokens = resolveMaxTokens(provider, body.maxTokens);

  // A client with a fallback model can ask for a shorter wait, never a longer one.
  const waitMs = Number.isInteger(body.waitMs)
    ? clamp(body.waitMs, Math.min(1000, UPSTREAM_TIMEOUT_MS), UPSTREAM_TIMEOUT_MS)
    : UPSTREAM_TIMEOUT_MS;

  return {
    providerId,
    provider,
    waitMs,
    opts: { model, system: systemInstruction, prompt, temperature, maxTokens }
  };
}

// Streaming variant of /api/generate. Same body, validation and clamping;
// responds with Server-Sent Events:
//   data: {"delta":"<text>"}\n\n            per chunk
//   data: {"done":true,"usage":{...}}\n\n   terminal (usage omitted if unknown)
//   data: {"error":"<msg>","status":502}\n\n on failure (plus "code")
app.post('/api/generate/stream', rateLimit, async (req, res) => {
  const prepared = prepareGenerateRequest(req.body);
  if (prepared.error) {
    return res.status(prepared.status).json({ error: prepared.error });
  }
  const { providerId, provider, opts, waitMs } = prepared;

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  let delivered = false;
  const onDelta = (text) => {
    delivered = true;
    send({ delta: text });
  };

  try {
    // Once any text has been streamed we cannot retry: the client has already
    // rendered a partial response.
    const { usage } = await withRetries(
      provider,
      (timeoutMs) => streamProvider(providerId, opts, onDelta, timeoutMs),
      () => !delivered,
      waitMs
    );
    const terminal = { done: true };
    const usagePayload = buildUsagePayload(opts.model, usage);
    if (usagePayload) terminal.usage = usagePayload;
    send(terminal);
  } catch (error) {
    send({ error: error.message, code: error.code, status: 502 });
  }
  return res.end();
});

// express.json() failures (oversized or malformed body) as JSON, not the
// default HTML error page. Body-parser errors carry a `type`.
app.use((err, req, res, next) => {
  if (res.headersSent || !err.type) return next(err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.', code: 'too_large' });
  }
  return res.status(err.status || 400).json({ error: 'Invalid request body.' });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
  });
}

module.exports = {
  app,
  PROVIDERS,
  PROVIDER_IDS,
  DEFAULT_PROVIDER,
  MODEL_NAME_RE,
  PRICING,
  priceFor,
  estimateCostUsd,
  buildUsagePayload,
  isConfigured,
  resolveTemperature,
  resolveMaxTokens,
  callProvider,
  streamProvider,
  prepareGenerateRequest
};
