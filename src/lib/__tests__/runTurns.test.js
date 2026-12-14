import { describe, it, expect } from 'vitest'
import { runTurns, parseRunCount } from '../runTurns.js'

// A fake turn producer that records the transcript it was given each time.
function fakeProducer({ failAt } = {}) {
  const seen = []
  const produceTurn = async (turns) => {
    seen.push(turns.map((t) => t.text))
    if (failAt === seen.length) throw new Error('API error 529')
    return { figureId: `f${seen.length}`, text: `turn ${seen.length}`, framingNote: `note ${seen.length}` }
  }
  return { seen, produceTurn }
}

function base(overrides = {}) {
  const committed = []
  return {
    committed,
    args: {
      count: 3,
      review: false,
      startTurns: [{ figureId: 'x', text: 'earlier' }],
      commitTurn: (t) => committed.push(t),
      awaitReview: async () => null,
      ...overrides,
    },
  }
}

describe('runTurns', () => {
  it('runs exactly N turns, each seeing every turn committed before it', async () => {
    const p = fakeProducer()
    const { committed, args } = base({ produceTurn: p.produceTurn })
    const result = await runTurns(args)
    expect(result).toEqual({ done: 3, reason: 'complete' })
    expect(committed.map((t) => t.text)).toEqual(['turn 1', 'turn 2', 'turn 3'])
    expect(p.seen).toEqual([
      ['earlier'],
      ['earlier', 'turn 1'],
      ['earlier', 'turn 1', 'turn 2'],
    ])
    expect(committed[1]).toMatchObject({ framingNote: 'note 2', wasOverridden: false })
  })

  it('Stop lets the turn in progress finish, then halts', async () => {
    const p = fakeProducer()
    let stop = false
    const { committed, args } = base({
      count: 5,
      produceTurn: async (turns) => {
        const t = await p.produceTurn(turns)
        if (turns.length === 2) stop = true // Stop pressed during the 2nd turn
        return t
      },
      shouldStop: () => stop,
    })
    const result = await runTurns(args)
    expect(result).toEqual({ done: 2, reason: 'stopped' })
    expect(committed).toHaveLength(2)
  })

  it('an error ends the run and keeps the turns already committed', async () => {
    const p = fakeProducer({ failAt: 3 })
    const { committed, args } = base({ count: 5, produceTurn: p.produceTurn })
    const result = await runTurns(args)
    expect(result.reason).toBe('error')
    expect(result.error.message).toBe('API error 529')
    expect(result.done).toBe(2)
    expect(committed).toHaveLength(2)
  })

  it('with review on, each turn waits for the user and commits the edited text', async () => {
    const p = fakeProducer()
    const reviewed = []
    const { committed, args } = base({
      count: 2,
      review: true,
      produceTurn: p.produceTurn,
      awaitReview: async (draft) => {
        reviewed.push(draft.text)
        return { text: draft.text + ' (edited)', wasOverridden: true }
      },
    })
    await runTurns(args)
    expect(reviewed).toEqual(['turn 1', 'turn 2'])
    expect(committed.map((t) => t.text)).toEqual(['turn 1 (edited)', 'turn 2 (edited)'])
    expect(p.seen[1]).toEqual(['earlier', 'turn 1 (edited)']) // the next turn sees the edit
  })

  it('discarding a turn in review ends the run without committing it', async () => {
    const p = fakeProducer()
    let n = 0
    const { committed, args } = base({
      count: 3,
      review: true,
      produceTurn: p.produceTurn,
      awaitReview: async (draft) => (++n === 2 ? null : { text: draft.text, wasOverridden: false }),
    })
    const result = await runTurns(args)
    expect(result).toEqual({ done: 1, reason: 'discarded' })
    expect(committed.map((t) => t.text)).toEqual(['turn 1'])
  })

  it('reports progress before each turn', async () => {
    const progress = []
    const { args } = base({ produceTurn: fakeProducer().produceTurn, onProgress: (i) => progress.push(i) })
    await runTurns(args)
    expect(progress).toEqual([1, 2, 3])
  })
})

describe('parseRunCount', () => {
  it('clamps to 1-20 and treats junk or empty as 1', () => {
    expect(parseRunCount('5')).toBe(5)
    expect(parseRunCount('0')).toBe(1)
    expect(parseRunCount('')).toBe(1)
    expect(parseRunCount('abc')).toBe(1)
    expect(parseRunCount('99')).toBe(20)
  })
})
