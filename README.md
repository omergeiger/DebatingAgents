# DebatingAgents

A local web app that runs a moderated debate between AI personas. You set a topic and two or
more figures; a moderator agent picks who speaks next and frames each turn. You stay in the
loop: you can edit every generated turn before it is committed, inject a new topic mid-debate,
or add a figure. Personas are written by hand or researched with Anthropic's web search tool.

For people curious about multi-agent orchestration with a human in the loop, built on the
Anthropic Messages API with no agent framework.

> **Disclaimer:** Figures are AI simulations; statements are not real quotes.

## Demo

A moderated debate on "Can machines think?" between Ada Lovelace, Alan Turing and René
Descartes: 10 short turns, each under the moderator's framing note.

![Debate, turns 1-6](docs/debate-1.png)

![Debate, turns 7-10](docs/debate-2.png)

Persona research: a name in, a researched persona out, with its summary and sources.

![Persona research for Ada Lovelace](docs/persona-research.png)

## What it does

- **Moderated turns.** A moderator agent (its persona is editable) reads the transcript and
  returns the next speaker and a framing note as structured JSON. The code keeps it fair: nobody
  speaks twice in a row or gets 2 turns ahead of the quietest figure, and the moderator picks
  among the rest. Every call sees the topic, the participants and the full transcript. A
  round-robin mode skips the moderator.
- **Human in the loop.** Each generated turn opens for review before it is committed: keep it,
  edit it, or discard it. Inject a new topic or add a figure at any point. To run several
  turns in one go, set the number next to the run button (up to 20); turns then commit
  automatically unless "Review each turn" is ticked, and Stop halts after the current turn.
- **Persona research.** Type a name and the app runs two calls: a research call with
  Anthropic's server-side web search tool, then a structured-output call that turns the notes
  into a persona and a short summary. Source URLs are shown when found. The result stays
  editable.
- **Topic suggestion.** One web-search call suggests a current, debatable topic.
- **Saved debates.** Every debate is saved locally as one JSON file; continue any of them later.
- **Turn length.** Short (2-3 sentences, the default), Medium (1-2 paragraphs) or Long.
- **Model choice.** Claude Haiku 5.5 by default; Sonnet 5.5, Opus 5.5 or Fable 5.2 selectable,
  globally or per role (figure, moderator, persona research). Each role says which model its
  "Default" currently means.

## Quickstart

Requires Node.js 20.19+ (or 22.12+) and an Anthropic API key. To get a key, create one in
the Anthropic Console at https://console.anthropic.com/settings/keys. API use is billed to
that account, separately from a Claude.ai plan. A 10-turn debate on the default Haiku 5.5
costs well under a cent; persona research adds web searches, about 2-3 cents per figure. Larger
models cost more per token: Sonnet 5.5 about 20 times Haiku 5.5, Fable 5.2 about 80 times.

```bash
git clone https://github.com/omergeiger/DebatingAgents.git
cd DebatingAgents
cp .env.example .env        # then paste your key after ANTHROPIC_API_KEY= in .env
npm ci
npm run dev                 # open http://localhost:5173
```

The header shows "API connected" when the key works. If the key is missing, still the
example value, or rejected by Anthropic, the terminal and the app say so and list the steps
to fix it, and Start stays disabled. Saving `.env` restarts the dev server by itself; then
reload the page.

**Run with `npm run dev` only: the API proxy lives in the dev server; local use only, do not
run with --host.** The proxy injects your key server-side, so the browser never sees it. It
accepts only `application/json` requests from the dev server's own localhost origin.
`npm run build` and `npm run preview` produce the static UI with no backend, so API calls fail
there; they are kept only as a compile check.

Every turn, moderator decision and persona research is a paid API call on your key.

### Saved debates

Every debate is saved as it runs, one JSON file per debate in `sessions/` (gitignored), named
`<date>_<hh-mm-ss>_<topic>.json`. The file holds the topic, the moderator and figures with their
personas, every turn (speaker, text, moderator note, whether you edited it, time, model) and the
settings; never the API key. The setup screen lists saved debates, newest first; Continue reopens
one where it stopped, and new turns go into the same file. Delete a debate by deleting its file.

### Tests

```bash
npm test
```

Unit tests (vitest) for the pure helpers: transcript formatting, prompt building and model
resolution. There are no tests that call the API.

## How it was built

Built in one pass from a written spec: [`plan.md`](plan.md) is the full build plan (data
models, API usage, proxy, UI, build phases), and [`CLAUDE.md`](CLAUDE.md) holds the conventions
the coding agent followed. The app was implemented end to end from that plan with Claude Code,
followed by one fix for the web search tool on Haiku 4.5.

Stack: React 18, Vite, Tailwind, lucide-react. All state lives in React; each debate is also saved
to a local JSON file (see Saved debates).

## Status

**Experiment.** Built in June 2026 as a one-pass build from a spec. Works with your own key;
not maintained as a product. Model IDs and the web search tool version are pinned in
`src/constants/models.js` and `src/lib/anthropicClient.js`.

## License

MIT, see [LICENSE](LICENSE).

---

Built by Omer Geiger - [omergeiger.com](https://omergeiger.com)
