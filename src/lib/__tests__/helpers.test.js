import { describe, it, expect } from 'vitest'
import { historyFormatter } from '../historyFormatter.js'
import { buildFigureUserMessage, buildModeratorUserMessage } from '../personaBuilder.js'
import { resolveModel, DEFAULT_MODEL_CONFIG, modelName, MODELS } from '../../constants/models.js'

const figures = [
  { id: 'a', name: 'Socrates' },
  { id: 'b', name: 'Ada Lovelace' },
]
const turns = [
  { figureId: 'a', text: 'What is virtue?' },
  { figureId: 'b', text: 'A well-defined procedure.' },
]

describe('historyFormatter', () => {
  it('returns an empty string for no turns', () => {
    expect(historyFormatter([], figures)).toBe('')
  })

  it('labels each turn with the speaker name, one per line', () => {
    expect(historyFormatter(turns, figures)).toBe(
      '[Socrates]: What is virtue?\n[Ada Lovelace]: A well-defined procedure.'
    )
  })

  it('uses Unknown for a turn whose figure was removed', () => {
    expect(historyFormatter([{ figureId: 'x', text: 'Hi' }], figures)).toBe('[Unknown]: Hi')
  })
})

describe('historyFormatter framing notes', () => {
  it('keeps a turn\'s moderator note just before that turn', () => {
    const withNote = [{ figureId: 'b', text: 'Yes.', framingNote: 'Answer Socrates.' }]
    expect(historyFormatter(withNote, figures)).toBe(
      '[Moderator to Ada Lovelace]: Answer Socrates.\n[Ada Lovelace]: Yes.'
    )
  })
})

describe('buildFigureUserMessage', () => {
  const base = { topic: 'Can machines think?', turns, figures, speakers: figures }

  it('says no one has spoken when there is no history', () => {
    const msg = buildFigureUserMessage({ ...base, figureName: 'Socrates', turns: [], framingNote: '' })
    expect(msg).toContain('No one has spoken yet.')
    expect(msg).toContain('You are Socrates.')
  })

  it('puts topic and participants, transcript, moderator note, then the instruction', () => {
    const msg = buildFigureUserMessage({ ...base, figureName: 'Ada Lovelace', framingNote: 'Respond to Socrates' })
    const parts = msg.split('\n\n')
    expect(parts).toHaveLength(4)
    expect(parts[0]).toBe('Debate topic: Can machines think?\nParticipants: Socrates, Ada Lovelace')
    expect(parts[1]).toBe('Transcript so far:\n' + historyFormatter(turns, figures))
    expect(parts[2]).toBe('[Moderator to Ada Lovelace: Respond to Socrates]')
    expect(parts[3]).toContain('Speak only as Ada Lovelace')
    expect(parts[3]).toContain('no stage directions. Write plain text, no markdown.')
  })
})

describe('buildModeratorUserMessage', () => {
  it('gives topic, participants, the turn tally and the transcript before the question', () => {
    const msg = buildModeratorUserMessage({ topic: 'Can machines think?', turns, figures, speakers: figures })
    expect(msg).toContain('Debate topic: Can machines think?')
    expect(msg).toContain('Participants: Socrates, Ada Lovelace')
    expect(msg).toContain('Turns taken so far: Socrates 1, Ada Lovelace 1')
    expect(msg).toContain('[Socrates]: What is virtue?')
    expect(msg).toContain('Eligible to speak next: Socrates')
    expect(msg).toContain('Choose only from the eligible participants')
  })
})

describe('resolveModel', () => {
  it('falls back to the default model when a role has no override', () => {
    expect(resolveModel(DEFAULT_MODEL_CONFIG, 'figure')).toBe(DEFAULT_MODEL_CONFIG.default)
  })

  it('uses the per-role override when set', () => {
    const config = { ...DEFAULT_MODEL_CONFIG, moderator: 'claude-sonnet-5-5' }
    expect(resolveModel(config, 'moderator')).toBe('claude-sonnet-5-5')
    expect(resolveModel(config, 'scrape')).toBe(config.default)
  })
})

describe('modelName', () => {
  it('gives the short name the settings show for "Default (...)"', () => {
    expect(modelName('claude-haiku-5-5')).toBe('Haiku 5.5')
    expect(modelName('claude-fable-5-2')).toBe('Fable 5.2')
    expect(MODELS.map((m) => m.id)).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'])
  })
})
