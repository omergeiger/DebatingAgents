import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { topicSlug, makeSessionId, toSessionFile, fromSessionFile, SESSION_ID_PATTERN } from '../sessions.js'
import { listSessions, readSession, writeSession } from '../../../server/sessionStore.js'
import { reducer } from '../../App.jsx'
import { nextRoundRobinIndex } from '../../components/Debate.jsx'
import { DEFAULT_MODEL_CONFIG } from '../../constants/models.js'

const moderator = { id: 'moderator', name: 'Moderator', persona: 'You moderate.' }
const ada = { id: 'a', name: 'Ada Lovelace', persona: 'You are Ada.', sourceUrls: ['https://example.org/ada'] }
const rene = { id: 'd', name: 'René Descartes', persona: 'You are Descartes.' }

function debateState(overrides = {}) {
  return {
    screen: 'setup', topic: 'Can machines think?', figures: [moderator, ada, rene], turns: [],
    turnMode: 'moderated', modelConfig: DEFAULT_MODEL_CONFIG, sessionId: null, sessionCreatedAt: null,
    pendingTurn: null, pendingError: null, isLoading: false, ...overrides,
  }
}

describe('session ids', () => {
  it('are <date>_<hh-mm-ss>_<topic slug>, safe as file names', () => {
    const id = makeSessionId('Can machines think?', new Date(2026, 11, 14, 9, 5, 7))
    expect(id).toBe('2026-12-14_09-05-07_can-machines-think')
    expect(SESSION_ID_PATTERN.test(id)).toBe(true)
  })

  it('slugs drop accents and punctuation, cap at 40 characters at a word break, and never come out empty', () => {
    expect(topicSlug('René: ¿Cogito?')).toBe('rene-cogito')
    expect(topicSlug('Should cities ban cars from their centers?')).toBe('should-cities-ban-cars-from-their')
    expect(topicSlug('a'.repeat(60))).toHaveLength(40)
    expect(topicSlug('???')).toBe('debate')
  })
})

describe('session file', () => {
  it('round-trips the debate, without the screen state', () => {
    const state = debateState({
      sessionId: '2026-12-14_09-05-07_can-machines-think', sessionCreatedAt: '2026-12-14T07:05:07.000Z',
      turns: [{ figureId: 'a', text: 'T1', framingNote: 'Open.', model: 'claude-haiku-5-5' }],
      pendingTurn: { figureId: 'd', text: 'draft' }, isLoading: true,
    })
    const file = JSON.parse(JSON.stringify(toSessionFile(state)))
    expect(file).not.toHaveProperty('pendingTurn')
    expect(file).not.toHaveProperty('isLoading')
    const back = fromSessionFile(file)
    expect(back).toMatchObject({
      sessionId: state.sessionId, topic: state.topic, figures: state.figures, turns: state.turns, turnMode: 'moderated',
    })
  })

  it('rejects files that are not saved debates', () => {
    expect(() => fromSessionFile({})).toThrow('Not a saved debate')
    const good = toSessionFile(debateState({ sessionId: '2026-12-14_09-05-07_x' }))
    expect(() => fromSessionFile({ ...good, version: 99 })).toThrow('version')
    expect(() => fromSessionFile({ ...good, id: '../etc' })).toThrow('invalid id')
    expect(() => fromSessionFile({ ...good, figures: [ada] })).toThrow('moderator')
  })
})

describe('reducer', () => {
  it('Start gives the debate a new id; Back clears it', () => {
    let s = reducer(debateState(), { type: 'START_DEBATE', now: new Date(2026, 11, 14, 9, 5, 7) })
    expect(s.sessionId).toBe('2026-12-14_09-05-07_can-machines-think')
    expect(s.screen).toBe('debate')
    s = reducer(s, { type: 'BACK_TO_SETUP' })
    expect(s.sessionId).toBeNull()
  })

  it('Continue restores the saved debate where it stopped', () => {
    const saved = { sessionId: '2026-12-14_09-05-07_x', sessionCreatedAt: 'c', topic: 'T', turnMode: 'round-robin',
      modelConfig: { default: 'claude-opus-5-5' }, figures: [moderator, ada, rene], turns: [{ figureId: 'a', text: 'hi' }] }
    const s = reducer(debateState(), { type: 'LOAD_SESSION', session: saved })
    expect(s).toMatchObject({ screen: 'debate', sessionId: saved.sessionId, turnMode: 'round-robin', turns: saved.turns })
    expect(s.modelConfig).toMatchObject({ default: 'claude-opus-5-5', turnLength: 'short' })
  })

  it('each committed turn records the model that wrote it', () => {
    const s = reducer(debateState(), { type: 'COMMIT_TURN', figureId: 'a', text: 'x', model: 'claude-sonnet-5-5' })
    expect(s.turns[0].model).toBe('claude-sonnet-5-5')
  })

  it('round-robin continues after the last figure who spoke', () => {
    const speakers = [ada, rene]
    expect(nextRoundRobinIndex([], speakers)).toBe(0)
    expect(nextRoundRobinIndex([{ figureId: 'a' }], speakers)).toBe(1)
    expect(nextRoundRobinIndex([{ figureId: 'd' }, { figureId: 'moderator', isModerator: true }], speakers)).toBe(2)
  })
})

describe('session store (disk)', () => {
  let dir
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'debates-')) })
  afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  it('writes, lists newest first and reads back', async () => {
    const older = toSessionFile(debateState({ sessionId: '2026-12-14_09-00-00_old', topic: 'Old' }), new Date('2026-12-14T09:00:00Z'))
    const newer = toSessionFile(debateState({ sessionId: '2026-12-14_10-00-00_new', topic: 'New', turns: [{ figureId: 'a', text: 'x' }] }), new Date('2026-12-14T10:00:00Z'))
    await writeSession(dir, older.id, older)
    await writeSession(dir, newer.id, newer)
    const list = await listSessions(dir)
    expect(list.map((s) => s.id)).toEqual([newer.id, older.id])
    expect(list[0]).toMatchObject({ topic: 'New', figures: ['Ada Lovelace', 'René Descartes'], turns: 1 })
    expect(await readSession(dir, newer.id)).toEqual(newer)
    expect(await readdir(dir)).toEqual(expect.not.arrayContaining([expect.stringMatching(/\.tmp$/)]))
  })

  it('refuses ids that could leave the folder, and a body for another id', async () => {
    const file = toSessionFile(debateState({ sessionId: '2026-12-14_09-00-00_x' }))
    await expect(writeSession(dir, '../escape', file)).rejects.toMatchObject({ status: 400 })
    await expect(readSession(dir, '../../etc/passwd')).rejects.toMatchObject({ status: 400 })
    await expect(writeSession(dir, '2026-12-14_09-00-00_y', file)).rejects.toMatchObject({ status: 400 })
  })

  it('skips files that are not saved debates and lists an empty or missing folder as none', async () => {
    await writeFile(path.join(dir, 'notes.json'), '{}')
    await writeFile(path.join(dir, '2026-12-14_09-00-00_broken.json'), '{not json')
    expect(await listSessions(dir)).toEqual([])
    expect(await listSessions(path.join(dir, 'missing'))).toEqual([])
  })

  it('an unknown id is a 404', async () => {
    await expect(readSession(dir, '2026-12-14_09-00-00_none')).rejects.toMatchObject({ status: 404 })
  })
})
