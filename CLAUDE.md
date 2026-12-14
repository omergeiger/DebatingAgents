# CLAUDE.md

## Project

Debate Simulation App - an interactive multi-figure debate/discussion simulator. A React + Vite
single-page app run locally. Users define participant "figures" (manual or auto-scraped from the
web), then run a turn-by-turn debate orchestrated by a moderator figure, with per-turn editing and
mid-debate topic injection.

**The full, authoritative build specification is in `plan.md`.** Read it before implementing.
Build it in the phases listed there (§13). This file is the quick-reference; `plan.md` is the spec.

## Status

Experiment. The app is built end to end from `plan.md` (v0.1). Run it with `npm run dev` only:
the API proxy lives in the Vite dev server, so `build`/`preview` output has no backend.
Unit tests (vitest) cover the pure helpers in `src/lib/` and `src/constants/models.js`.

## Stack

React 18 + Vite, Tailwind (PostCSS), `lucide-react`. All app state in React (`useReducer`);
**no `localStorage` / `sessionStorage`** (single-session app).

## Running

1. Create `.env` with `ANTHROPIC_API_KEY=sk-ant-...` (gitignored; ship `.env.example`).
2. `npm install`
3. `npm run dev`

The Anthropic API key lives only in `.env`. A Vite dev-server middleware proxies
`POST /api/anthropic` to the Anthropic Messages API and injects the key server-side. The browser
never holds or sends the key, and there is no key-entry field in the UI (see `plan.md` §6).

## Critical conventions (do not violate)

- **Models**: default `claude-haiku-5-5`; selectable `claude-sonnet-5-5`, `claude-opus-5-5`,
  `claude-fable-5-2` (list in `src/constants/models.js`). Use these exact IDs, no date suffixes.
  Model is configurable globally with optional per-role overrides (figure / moderator / scrape).
- **Thinking is on by default on every listed model.** Never send `thinking`, `temperature`,
  `top_p` or `top_k`. Set `output_config.effort` per role (`ROLE_EFFORT`: low for figure and
  moderator, medium for research). `max_tokens` covers thinking too, so caps sit well above the
  reply length; the prompt sets the length. A `refusal` stop reason is raised as an error.
- **Browser never calls Anthropic directly.** All calls go through the same-origin
  `/api/anthropic` proxy.
- **Saved debates** go through `/api/sessions` (dev server, `server/sessionStore.js`) into
  `sessions/<id>.json`, one file per debate; the format and the browser calls are in
  `src/lib/sessions.js`. Ids must match `SESSION_ID_PATTERN`. Never write the API key into a file.
- **Moderator decision** uses structured outputs (`output_config.format`, JSON schema).
- **Auto-scrape is two calls**: (1) `web_search_20260318` research that captures citation URLs,
  then (2) a no-tools structured-output call to synthesize the persona JSON. They are separate
  because structured outputs are incompatible with web-search citations (would 400).
- **Figure turns**: system prompt is that figure's persona only; the full transcript is passed as a
  single `user` message (no role-alternation across figures).
- Parse model JSON with `JSON.parse` on the text block; never string-match raw output.
- Handle `stop_reason === "pause_turn"` on web-search calls by resending (cap retries).
- Wrap every API call in try/catch; surface per-turn inline retry; never lose session state on a
  single failure.

## Writing style

Use regular hyphens, never em dashes.
