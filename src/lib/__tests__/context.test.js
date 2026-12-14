// Every model call in a debate must see the whole debate so far: the topic,
// who is taking part, every committed turn in order (as committed, edits
// included) and every earlier moderator note. These tests check the request
// body that actually goes to the proxy.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateFigureTurn, moderate } from '../anthropicClient.js'
import { eligibleSpeakers } from '../personaBuilder.js'
import { reducer } from '../../App.jsx'
import { DEFAULT_MODEL_CONFIG } from '../../constants/models.js'

const moderator = { id: 'moderator', name: 'Moderator', persona: 'You moderate.' }
const socrates = { id: 's', name: 'Socrates', persona: 'You are Socrates.' }
const turing = { id: 't', name: 'Alan Turing', persona: 'You are Turing.' }
const descartes = { id: 'd', name: 'René Descartes', persona: 'You are Descartes.' }
const figures = [moderator, socrates, turing, descartes]
const speakers = [socrates, turing, descartes]
const topic = 'Can machines think?'

const turns = [
  { figureId: 't', text: 'T1 imitation game.', framingNote: 'Open, Turing.' },
  { figureId: 'moderator', text: 'Consider animals too.', isModerator: true },
  { figureId: 'd', text: 'D1 no soul, no thought.', framingNote: 'Descartes, reply.' },
  { figureId: 's', text: 'S1 what is thinking?', framingNote: '', wasOverridden: true },
]

function mockFetch(responseBody) {
  const bodies = []
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    return { ok: true, json: async () => responseBody }
  }))
  return bodies
}

function userText(body) {
  expect(body.messages).toHaveLength(1)
  return body.messages[0].content
}

function expectFullContext(text) {
  expect(text).toContain(`Debate topic: ${topic}`)
  expect(text).toContain('Participants: Socrates, Alan Turing, René Descartes')
  const expectedInOrder = [
    '[Moderator to Alan Turing]: Open, Turing.',
    '[Alan Turing]: T1 imitation game.',
    '[Moderator]: Consider animals too.',
    '[Moderator to René Descartes]: Descartes, reply.',
    '[René Descartes]: D1 no soul, no thought.',
    '[Socrates]: S1 what is thinking?',
  ]
  let at = -1
  for (const line of expectedInOrder) {
    const i = text.indexOf(line)
    expect(i, `missing or out of order: ${line}`).toBeGreaterThan(at)
    at = i
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('figure turn request', () => {
  it('carries the full debate so far, the persona and the current note', async () => {
    const bodies = mockFetch({ content: [{ type: 'text', text: 'ok' }] })
    await generateFigureTurn({
      figure: turing, topic, turns, figures, speakers,
      framingNote: 'Answer Socrates.', modelConfig: DEFAULT_MODEL_CONFIG,
    })
    expect(bodies).toHaveLength(1)
    expect(bodies[0].system).toBe('You are Turing.')
    const text = userText(bodies[0])
    expectFullContext(text)
    expect(text).toContain('[Moderator to Alan Turing: Answer Socrates.]')
  })
})

describe('moderator request', () => {
  it('carries the full debate so far and limits the choice to the participants', async () => {
    const bodies = mockFetch({
      content: [{ type: 'text', text: JSON.stringify({ nextSpeaker: 'Alan Turing', framingNote: 'Go.' }) }],
    })
    const result = await moderate({ moderator, topic, turns, figures, speakers, modelConfig: DEFAULT_MODEL_CONFIG })
    expect(result.nextSpeaker).toBe(turing)
    expectFullContext(userText(bodies[0]))
    expect(userText(bodies[0])).toContain('Turns taken so far: Socrates 1, Alan Turing 1, René Descartes 1')
    // Socrates spoke last, so only the other two may be picked.
    expect(userText(bodies[0])).toContain('Eligible to speak next: Alan Turing, René Descartes')
    expect(bodies[0].output_config.format.schema.properties.nextSpeaker.enum).toEqual([
      'Alan Turing', 'René Descartes',
    ])
  })

  it('fails loudly instead of falling back when the pick is not a participant', async () => {
    mockFetch({ content: [{ type: 'text', text: JSON.stringify({ nextSpeaker: 'Plato', framingNote: '' }) }] })
    await expect(
      moderate({ moderator, topic, turns, figures, speakers, modelConfig: DEFAULT_MODEL_CONFIG })
    ).rejects.toThrow(/unknown speaker/)
  })
})

describe('committing a turn', () => {
  it('keeps the moderator note and the committed (edited) text', () => {
    const state = reducer(
      { turns: [], pendingTurn: { figureId: 't' }, isLoading: true },
      { type: 'COMMIT_TURN', figureId: 't', text: 'edited', framingNote: 'Open.', wasOverridden: true }
    )
    expect(state.turns).toHaveLength(1)
    expect(state.turns[0]).toMatchObject({ figureId: 't', text: 'edited', framingNote: 'Open.', wasOverridden: true })
  })
})

describe('turn length', () => {
  it('defaults to short: the prompt asks for 2-3 short sentences, low effort, cap 2000 tokens', async () => {
    const bodies = mockFetch({ content: [{ type: 'text', text: 'ok' }] })
    await generateFigureTurn({ figure: turing, topic, turns, figures, speakers, framingNote: '', modelConfig: DEFAULT_MODEL_CONFIG })
    expect(userText(bodies[0])).toContain('2 to 3 short sentences, under 60 words')
    expect(bodies[0].max_tokens).toBe(2000)
    expect(bodies[0].output_config).toEqual({ effort: 'low' })
    expect(bodies[0].model).toBe('claude-haiku-5-5')
  })

  it('long adds no length instruction and keeps the 4000-token cap', async () => {
    const bodies = mockFetch({ content: [{ type: 'text', text: 'ok' }] })
    await generateFigureTurn({
      figure: turing, topic, turns, figures, speakers, framingNote: '',
      modelConfig: { ...DEFAULT_MODEL_CONFIG, turnLength: 'long' },
    })
    expect(userText(bodies[0])).not.toMatch(/Keep it/)
    expect(bodies[0].max_tokens).toBe(4000)
  })
})

describe('fair turn-taking', () => {
  const ada = { id: 'a', name: 'Ada Lovelace' }
  const three = [ada, turing, descartes]
  const turn = (id) => ({ figureId: id, text: id })

  it('never lets the last speaker go again', () => {
    expect(eligibleSpeakers([turn('t')], three).map((f) => f.id)).toEqual(['a', 'd'])
  })

  it('drops anyone 2 turns ahead of the least-heard participant', () => {
    const turns = [turn('t'), turn('d'), turn('t')] // t 2, d 1, a 0
    expect(eligibleSpeakers(turns, three).map((f) => f.id)).toEqual(['a', 'd'])
  })

  it('ignores injected moderator turns', () => {
    const turns = [turn('t'), { figureId: 'moderator', text: 'x', isModerator: true }]
    expect(eligibleSpeakers(turns, three).map((f) => f.id)).toEqual(['a', 'd'])
  })

  it('a moderator that only wants Turing and Descartes still gives everyone 2 of 10 turns', () => {
    const turns = []
    for (let i = 0; i < 10; i++) {
      const options = eligibleSpeakers(turns, three)
      const pick = options.find((f) => f.id !== 'a') ?? options[0]
      turns.push(turn(pick.id))
    }
    const counts = Object.fromEntries(three.map((f) => [f.id, turns.filter((t) => t.figureId === f.id).length]))
    expect(Math.min(...Object.values(counts))).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < turns.length; i++) expect(turns[i].figureId).not.toBe(turns[i - 1].figureId)
  })
})

describe('current models', () => {
  it('the moderator call keeps its schema and asks for low effort', async () => {
    const bodies = mockFetch({ content: [{ type: 'text', text: JSON.stringify({ nextSpeaker: 'Alan Turing', framingNote: 'Go.' }) }] })
    await moderate({ moderator, topic, turns, figures, speakers, modelConfig: DEFAULT_MODEL_CONFIG })
    expect(bodies[0].output_config.effort).toBe('low')
    expect(bodies[0].output_config.format.type).toBe('json_schema')
  })

  it('reads the reply text past a thinking block', async () => {
    mockFetch({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'The reply.' }] })
    const text = await generateFigureTurn({ figure: turing, topic, turns, figures, speakers, framingNote: '', modelConfig: DEFAULT_MODEL_CONFIG })
    expect(text).toBe('The reply.')
  })

  it('a refusal becomes a clear error naming the model', async () => {
    mockFetch({ stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] })
    await expect(
      generateFigureTurn({ figure: turing, topic, turns, figures, speakers, framingNote: '', modelConfig: DEFAULT_MODEL_CONFIG })
    ).rejects.toThrow('Haiku 5.5 declined this request (cyber)')
  })
})
