import { resolveModel, modelName, ROLE_EFFORT, DEFAULT_MODEL } from '../constants/models.js'
import { resolveTurnLength } from '../constants/turnLengths.js'
import { buildFigureUserMessage, buildModeratorUserMessage, eligibleSpeakers } from './personaBuilder.js'

async function callProxy(body) {
  const res = await fetch('/api/anthropic', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error?.message ?? `API error ${res.status}`)
  }
  if (data.stop_reason === 'refusal') {
    const category = data.stop_details?.category
    throw new Error(
      `${modelName(body.model)} declined this request${category ? ` (${category})` : ''}. ` +
        'Retry, or pick another model in Model settings.'
    )
  }
  return data
}

// output_config for a role: its thinking effort, plus a JSON schema when given.
function outputConfig(role, schema) {
  return {
    effort: ROLE_EFFORT[role],
    ...(schema && { format: { type: 'json_schema', schema } }),
  }
}

function firstTextBlock(response) {
  const block = response.content?.find((b) => b.type === 'text')
  return block?.text ?? ''
}

// Web-search calls can pause mid-tool-loop; resend up to maxRetries times.
async function callWithPauseTurnRetry(body, maxRetries = 5) {
  let messages = body.messages
  let attempt = 0
  while (attempt < maxRetries) {
    const response = await callProxy({ ...body, messages })
    if (response.stop_reason !== 'pause_turn') return response
    // Append assistant content and re-send to continue the tool loop
    messages = [
      ...messages,
      { role: 'assistant', content: response.content },
      { role: 'user', content: 'Continue.' },
    ]
    attempt++
  }
  throw new Error('Web search tool loop did not complete after max retries.')
}

export async function generateFigureTurn({ figure, topic, turns, figures, speakers, framingNote, modelConfig }) {
  const model = resolveModel(modelConfig, 'figure')
  const userMessage = buildFigureUserMessage({
    figureName: figure.name,
    topic,
    turns,
    figures,
    speakers,
    framingNote,
    turnLength: modelConfig.turnLength,
  })
  const response = await callProxy({
    model,
    max_tokens: resolveTurnLength(modelConfig.turnLength).maxTokens,
    system: figure.persona,
    messages: [{ role: 'user', content: userMessage }],
    output_config: outputConfig('figure'),
  })
  return firstTextBlock(response)
}

export async function moderate({ moderator, topic, turns, figures, speakers, modelConfig }) {
  const model = resolveModel(modelConfig, 'moderator')
  const userMessage = buildModeratorUserMessage({ topic, turns, figures, speakers })
  const eligible = eligibleSpeakers(turns, speakers)
  const response = await callProxy({
    model,
    max_tokens: 2000,
    system: moderator.persona,
    messages: [{ role: 'user', content: userMessage }],
    output_config: outputConfig('moderator', {
      type: 'object',
      properties: {
        nextSpeaker: { type: 'string', enum: eligible.map((f) => f.name) },
        framingNote: { type: 'string' },
      },
      required: ['nextSpeaker', 'framingNote'],
      additionalProperties: false,
    }),
  })
  const text = firstTextBlock(response)
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Moderator returned no valid choice. Retry, or switch to Round-robin.')
  }
  const name = (parsed.nextSpeaker ?? '').trim().toLowerCase()
  const matched = eligible.find((f) => f.name.trim().toLowerCase() === name)
  if (!matched) {
    throw new Error(`Moderator picked an unknown speaker "${parsed.nextSpeaker}". Retry, or switch to Round-robin.`)
  }
  return { nextSpeaker: matched, framingNote: parsed.framingNote ?? '' }
}

export async function scrapeFigure(name, modelConfig) {
  const model = resolveModel(modelConfig, 'scrape')

  // Step 1: web-search research
  const researchResponse = await callWithPauseTurnRetry({
    model,
    max_tokens: 6000,
    system: 'You are a research assistant. Research the named public figure: their background, known positions, and speaking style. Be factual and cite sources.',
    messages: [{ role: 'user', content: `Research ${name}.` }],
    tools: [{ type: 'web_search_20260318', name: 'web_search', allowed_callers: ['direct'] }],
    output_config: outputConfig('scrape'),
  })

  const research = (researchResponse.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')

  const sourceUrls = (researchResponse.content ?? [])
    .filter((b) => b.type === 'tool_result' || b.citations)
    .flatMap((b) => b.citations ?? [])
    .map((c) => c.url)
    .filter(Boolean)

  // Also collect URLs from text citations if present
  const citationPattern = /https?:\/\/[^\s\)\"]+/g
  const textUrls = [...research.matchAll(citationPattern)].map((m) => m[0])
  const allUrls = [...new Set([...sourceUrls, ...textUrls])]

  // Step 2: structured synthesis
  const synthResponse = await callProxy({
    model,
    max_tokens: 6000,
    system:
      'Given research notes about a public figure, produce a debate persona. ' +
      'The persona is the system prompt the figure will debate under: written in the second person ("You are ..."), ' +
      '150 to 300 words, covering their background, core views, characteristic arguments, and speaking style. ' +
      'The summary is a short first-person bio shown to the user.',
    messages: [
      {
        role: 'user',
        content: research + '\n\nProduce the persona JSON.',
      },
    ],
    output_config: outputConfig('scrape', {
      type: 'object',
      properties: {
        persona: {
          type: 'string',
          description:
            'Second-person system prompt ("You are ..."), 150-300 words: background, core views, characteristic arguments, speaking style. Not a title.',
        },
        summary: { type: 'string', description: 'Short first-person bio, 2-4 sentences.' },
      },
      required: ['persona', 'summary'],
      additionalProperties: false,
    }),
  })

  const synthText = firstTextBlock(synthResponse)
  const synth = JSON.parse(synthText)

  return {
    persona: synth.persona,
    summary: synth.summary,
    sourceUrls: allUrls,
  }
}

export async function suggestTopic(modelConfig) {
  const model = resolveModel(modelConfig, 'scrape')
  const response = await callWithPauseTurnRetry({
    model,
    max_tokens: 3000,
    system: 'You are a debate topic curator. Suggest one current, debatable topic suitable for a multi-perspective discussion. ' +
      'Reply with the topic only, as one question in plain text: no markdown, no label, no explanation.',
    messages: [{ role: 'user', content: 'Suggest a current, debatable topic from recent news.' }],
    tools: [{ type: 'web_search_20260318', name: 'web_search', allowed_callers: ['direct'] }],
    output_config: outputConfig('scrape'),
  })
  return firstTextBlock(response).trim()
}

// Checks the key in two steps: the dev server says whether one is configured
// (no API call), then a 5-token call confirms Anthropic accepts it.
// Returns { state, message? } with state 'ok', 'missing', 'placeholder',
// 'rejected' (Anthropic answered 401) or 'error' (anything else).
export async function checkApiKey() {
  try {
    const statusRes = await fetch('/api/key-status')
    if (statusRes.ok) {
      const { status } = await statusRes.json()
      if (status === 'missing' || status === 'placeholder') return { state: status }
    }
    const res = await fetch('/api/anthropic', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    })
    if (res.status === 401) return { state: 'rejected' }
    if (res.status < 500) return { state: 'ok' }
    let message = null
    try {
      message = (await res.json())?.error?.message ?? null
    } catch {
      // non-JSON error body; fall back to the generic message
    }
    return { state: 'error', message }
  } catch {
    return { state: 'error', message: null }
  }
}
