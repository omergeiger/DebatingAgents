# Debate Simulation App - Build Plan

This document is the complete, standalone specification for the app. A developer (or model)
can build it end to end from this file alone. No other reference is required.

---

## 1. What we're building

An interactive multi-figure debate/discussion simulator: a single-page React web app run
locally with Vite. The user defines participant **figures** (manually, or auto-scraped from the
web), then runs a turn-by-turn simulation where a **moderator** figure orchestrates the
discussion. The user drives pacing one turn at a time, can edit any generated turn before it is
committed, and can inject new topics mid-discussion.

There is no agent framework. The browser never calls the Anthropic API directly and never holds
the API key - a small Vite dev-server proxy injects the key server-side (see §6).

---

## 2. Core data models

### Figure
A participant in the debate.
```ts
{
  id: string            // unique
  name: string          // display name
  persona: string       // full system prompt fed to the model when this figure speaks
  color: string         // UI accent color for speaker attribution
  isPublicFigure: boolean   // was this auto-scraped from the web?
  sourceUrls: string[]      // citation URLs if auto-scraped, else []
}
```

### Turn
One message in the transcript.
```ts
{
  figureId: string
  text: string
  wasOverridden: boolean   // did the user edit this before committing?
  timestamp: string        // ISO 8601
  isModerator: boolean     // render moderator turns distinctly
}
```

### ModelConfig
Which model each call type uses. Global default plus optional per-role overrides.
```ts
{
  default: string                 // applies when a role has no override
  figure?: string | null          // override for figure turns
  moderator?: string | null       // override for moderator decisions
  scrape?: string | null          // override for auto-scrape calls
}
```
Default value: `{ default: "claude-haiku-4-5" }`. Resolve a role's model as
`config[role] ?? config.default`.

### SimulationState
```ts
{
  topic: string
  figures: Figure[]              // figures[0] is always the moderator
  turns: Turn[]
  currentSpeakerId: string | null
  isRunning: boolean
  isLoading: boolean             // true while any API call is in flight
  turnMode: "moderated" | "round-robin"
  modelConfig: ModelConfig
}
```
All state lives in React (`useReducer`). **No `localStorage` / `sessionStorage`** - this is a
single-session app; the user re-creates state on refresh.

---

## 3. Models

| Role label | Model ID | Notes |
|---|---|---|
| Haiku 4.5 (default) | `claude-haiku-4-5` | Fast, cheap. Default for all roles. |
| Sonnet 4.6 | `claude-sonnet-4-6` | Stronger; good for richer personas or scraping. |
| Opus 4.8 | `claude-opus-4-8` | Most capable; highest cost/latency. |

Expose all three in a settings UI. Default everything to Haiku 4.5. Surface a hint that
auto-scrape quality improves with Sonnet/Opus.

**Critical model rules (do not violate):**
- **Do NOT send `thinking` or `effort`/`output_config.effort`.** Haiku 4.5 rejects the `effort`
  parameter and is not in the adaptive-thinking tier. The app does not need either. Omit both on
  every call, for every model, to keep behavior uniform.
- **Do NOT send `temperature`, `top_p`, or `top_k`.** Not needed; steer via prompts.
- Use the exact model ID strings above. Do not append date suffixes.

---

## 4. API call patterns

All calls go to the same-origin proxy endpoint `POST /api/anthropic`, which forwards the JSON
body verbatim to the Anthropic Messages API and adds auth headers (see §6). So the client always
sends a standard Messages API request body: `{ model, max_tokens, system, messages, ... }`.

### 4.1 Figure turn
Generates the next contribution from one figure.

- `model`: resolved figure model
- `max_tokens`: 1500
- `system`: **that figure's `persona` only.** Do not include other figures' personas in the
  system prompt - the transcript reveals them implicitly.
- `messages`: a single `user` message containing the full transcript so far, formatted by the
  history formatter (§5), followed by an instruction line:
  `You are {figureName}. Give your next contribution to the discussion. Speak only as {figureName}; do not narrate or label your name.`

The assistant response text is the figure's turn. This single-user-message shape is intentional -
it works across all models and avoids role-alternation issues with multi-figure history.

### 4.2 Moderator decision
Decides who speaks next and an optional framing note. Used only in `turnMode === "moderated"`.

- `model`: resolved moderator model
- `max_tokens`: 256
- `system`: the moderator persona (§7)
- `messages`: one `user` message with the formatted transcript + `Who should speak next, and what
  is the framing for their turn?`
- `output_config`: structured JSON output (works on Haiku 4.5):
```json
{
  "format": {
    "type": "json_schema",
    "schema": {
      "type": "object",
      "properties": {
        "nextSpeaker": { "type": "string" },
        "framingNote": { "type": "string" }
      },
      "required": ["nextSpeaker", "framingNote"],
      "additionalProperties": false
    }
  }
}
```
Parse the first text block as JSON. Match `nextSpeaker` to a figure by name (case-insensitive,
trimmed); if no match, fall back to round-robin order. Append the `framingNote` (if non-empty) as
the next figure's framing in its user message.

In `round-robin` mode, skip this call entirely and advance to the next non-moderator figure in
order.

### 4.3 Auto-scrape (two steps)
Builds a persona for a public figure from the web. Two calls, because **structured outputs are
incompatible with citations** and web search emits citations - so research and formatting are
separated.

**Step 1 - research (web search, captures sources):**
- `model`: resolved scrape model
- `max_tokens`: 2000
- `system`: `You are a research assistant. Research the named public figure: their background,
  known positions, and speaking style. Be factual and cite sources.`
- `messages`: one `user` message: `Research {name}.`
- `tools`: `[{ "type": "web_search_20260209", "name": "web_search" }]`
- No `output_config` (citations + structured output would 400).
- From the response: concatenate text blocks into `research`, and collect citation URLs into
  `sourceUrls`. Handle `stop_reason === "pause_turn"` by re-sending the user message plus the
  assistant content to let the server-side tool loop resume (cap retries at ~5).

**Step 2 - synthesis (structured output, no tools):**
- `model`: resolved scrape model
- `max_tokens`: 1500
- `system`: `Given research notes about a public figure, produce a debate persona.`
- `messages`: one `user` message containing the `research` text + `Produce the persona JSON.`
- `output_config`:
```json
{
  "format": {
    "type": "json_schema",
    "schema": {
      "type": "object",
      "properties": {
        "persona": { "type": "string" },
        "summary": { "type": "string" }
      },
      "required": ["persona", "summary"],
      "additionalProperties": false
    }
  }
}
```
`persona` is a full first-person system prompt (`You are {name}. Your background is... Your
positions are... Your speaking style is...`). `summary` is a two-sentence plain-language
description shown to the user.

Populate the Figure: `persona` from step 2, `summary` shown in the UI, `sourceUrls` from step 1,
`isPublicFigure: true`. Show the summary + citations so the user can verify and edit before use.

### 4.4 Suggest topic from news
Optional Setup button. Same shape as step-1 research: one web-search call asking for a current,
debatable topic; use the returned text as the topic field. Handle `pause_turn` the same way.

---

## 5. History formatting

`historyFormatter(turns, figures)` renders the transcript as plain text, one line per turn:
```
[ModeratorName]: <moderator framing text>
[FigureName]: <figure spoken text>
```
This formatted string is embedded in the single `user` message of figure and moderator calls.
Keep it deterministic (stable ordering, no timestamps in the rendered text) so prompt caching can
work if added later.

---

## 6. The proxy (keeps the key server-side)

The browser talks only to same-origin `/api/anthropic`. A Vite dev-server middleware reads
`ANTHROPIC_API_KEY` from `.env` and forwards to the Anthropic API, adding `x-api-key` and
`anthropic-version`. The key is never sent to or stored in the browser, and there is **no
key-entry field in the UI**.

Reference implementation (`vite.config.js`):
```js
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      {
        name: 'anthropic-proxy',
        configureServer(server) {
          server.middlewares.use('/api/anthropic', (req, res) => {
            if (req.method !== 'POST') { res.statusCode = 405; return res.end() }
            let body = ''
            req.on('data', (c) => (body += c))
            req.on('end', async () => {
              try {
                const upstream = await fetch('https://api.anthropic.com/v1/messages', {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/json',
                    'x-api-key': env.ANTHROPIC_API_KEY,
                    'anthropic-version': '2023-06-01',
                  },
                  body,
                })
                res.statusCode = upstream.status
                res.setHeader('content-type', 'application/json')
                res.end(await upstream.text())
              } catch (e) {
                res.statusCode = 502
                res.end(JSON.stringify({ error: { message: String(e) } }))
              }
            })
          })
        },
      },
    ],
  }
})
```

`.env` (gitignored): `ANTHROPIC_API_KEY=sk-ant-...`. Ship a committed `.env.example`.

This middleware is dev-only. Deploying the app for real would require moving this forwarding into
a serverless function or small server - out of scope for v1 (see §11).

---

## 7. Default moderator persona

```
You are a neutral debate moderator. Your job is to:
1. Introduce and reframe the topic when needed.
2. Decide who speaks next.
3. Keep the discussion focused and productive.
4. Occasionally challenge speakers or introduce a new angle.

When asked who speaks next, return only the requested JSON object with nextSpeaker (a figure name)
and framingNote (one sentence of framing, or an empty string).
```
The moderator is `figures[0]` and its persona is user-customizable in Setup.

---

## 8. UI screens

### Screen 1: Setup
- **Topic**: free-text input, plus a "Suggest topic from recent news" button (§4.4).
- **Figure list**: add / remove / reorder. Per figure:
  - Name input.
  - Mode toggle: Manual vs. Public Figure.
    - Manual: textarea for persona, color picker.
    - Public Figure: name → "Scrape" button → shows summary + citations, persona editable.
- **Moderator**: editable persona (pre-filled with §7 default).
- **Model settings** (`ModelSettings.jsx`): global default dropdown (Haiku 4.5 default) + optional
  per-role overrides (figure / moderator / scrape). Hint that scraping benefits from Sonnet/Opus.
- **Connection status** (`ConnectionStatus.jsx`): a small indicator that pings the proxy with a
  cheap request on load and shows OK / not-configured (covers the missing-key case, since there is
  no key field).
- **Start Debate** button → Screen 2. Require a topic and at least 2 non-moderator figures.

### Screen 2: Debate
Chat-style feed plus controls.

- **Transcript panel**: each turn as a chat bubble with speaker name, color, text. Overridden
  turns show an "edited" badge. Moderator turns visually distinct (italic / neutral color).
- **Controls panel**:
  - Current speaker indicator.
  - **Next Turn**: runs the next sequence (moderator decision if moderated, then figure turn).
    Disabled while `isLoading`.
  - **Override Turn**: after generation, show the text in an editable textarea before commit;
    commit with `wasOverridden` set accordingly (`OverrideModal.jsx`).
  - **Inject Topic**: modal; the typed direction is committed as a moderator turn, then the next
    figure turn references it via history (`TopicInjectModal.jsx`).
  - **Add Figure**: define a new figure mid-debate (reuse FigureCard).
  - **Turn mode toggle**: moderated vs. round-robin.

---

## 9. Turn flow (Next Turn)

1. Set `isLoading = true`, disable Next Turn.
2. If `turnMode === "moderated"`: run moderator decision (§4.2) → resolve next figure + framing.
   Else: pick the next non-moderator figure in round-robin order.
3. Run the figure turn (§4.1), passing any framing note in the user message.
4. Show the generated text in the override editor; on confirm, append a Turn to `turns[]`.
5. Set `isLoading = false`.

**Override commit**: a generated turn is only added to `turns[]` after the user confirms (edited
or not). This is the point `wasOverridden` is recorded.

**Topic injection**: appends a moderator Turn carrying the new direction; the next figure turn
picks it up naturally through the formatted history.

---

## 10. Robustness

- Wrap every API call in try/catch. On failure, show an inline error state for that turn with a
  retry button. **Never** crash the session or lose `turns[]` on a single failed call.
- Disable Next Turn (and scrape/suggest buttons) while their call is in flight via `isLoading`.
- Parse all model JSON with `JSON.parse` on the text block - never string-match raw output.
- Handle `stop_reason === "pause_turn"` on web-search calls by resending (cap retries).

---

## 11. Out of scope (v1)

Persistence / export, streaming responses, voice/TTS, multi-user/real-time, production deployment
of the proxy. Streaming is a clean later add since the proxy already passes bodies through.

---

## 12. File structure

```
/.env                     ANTHROPIC_API_KEY=...        (gitignored)
/.env.example             committed template
/.gitignore
/vite.config.js           React plugin + anthropic-proxy middleware (§6)
/index.html
/package.json
/src
  main.jsx
  App.jsx                 root; reducer; Setup/Debate routing
  index.css               Tailwind directives
  components/
    Setup.jsx
    Debate.jsx
    FigureCard.jsx
    TurnBubble.jsx
    OverrideModal.jsx
    TopicInjectModal.jsx
    ModelSettings.jsx
    ConnectionStatus.jsx
  lib/
    anthropicClient.js    scrapeFigure(), moderate(), generateFigureTurn(), suggestTopic()
    personaBuilder.js     builds system prompts + figure user messages
    historyFormatter.js   §5
  constants/
    defaultPersonas.js    moderator default (§7); example figure presets
    models.js             model id constants + role-resolution helper
```

---

## 13. Build phases

1. **Scaffold**: `npm create vite@latest` (React), add Tailwind (PostCSS), `lucide-react`,
   `.gitignore`, `.env.example`. Initialize git and make an initial commit; offer to create a
   private GitHub repo via `gh`.
2. **Proxy + client**: implement the §6 middleware and `anthropicClient.js`; add
   `ConnectionStatus`. Verify one real round-trip to the API before building UI.
3. **State core**: reducer, data models, `historyFormatter`, `personaBuilder`, default moderator
   persona, `models.js`.
4. **Setup screen**: topic, figure CRUD/reorder, manual persona + color, model settings, suggest-
   topic.
5. **Auto-scrape**: two-step flow (§4.3), citation display, editable result.
6. **Debate screen**: transcript bubbles, Next Turn (moderated + round-robin), override-before-
   commit, topic injection, add-figure mid-debate.
7. **Robustness**: per-turn try/catch + inline retry, `isLoading` gating.
8. **Polish + README**: run instructions, final commit.

---

## 14. Success criteria

- [ ] User can define 2-5 figures (manual or scraped) and a topic.
- [ ] Turn-by-turn simulation runs with one button press per turn.
- [ ] User can edit any generated turn before it is committed.
- [ ] User can inject a new topic mid-debate.
- [ ] Moderator correctly sequences speakers (moderated mode) and round-robin works.
- [ ] Auto-scrape returns a usable persona with source citations.
- [ ] A single failed API call surfaces an inline retry without losing session state.
- [ ] The API key never appears in client code or network requests from the browser.
