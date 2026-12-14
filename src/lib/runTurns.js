// Runs up to `count` turns one after another. Each turn sees every turn
// committed before it, including turns committed earlier in this run.
//
// - produceTurn(turns) -> { figureId, text, framingNote }
// - review: when true, awaitReview(draft) pauses the run until the user
//   commits ({ text, wasOverridden }) or discards (null, which ends the run).
// - shouldStop() is checked before each turn, so Stop lets the turn in
//   progress finish, then halts.
// - An error ends the run; turns already committed stay.
export async function runTurns({
  count,
  review,
  startTurns,
  produceTurn,
  commitTurn,
  awaitReview,
  shouldStop = () => false,
  onProgress = () => {},
}) {
  let turns = startTurns
  let done = 0
  for (let i = 0; i < count; i++) {
    if (shouldStop()) return { done, reason: 'stopped' }
    onProgress(i + 1)
    let draft
    try {
      draft = await produceTurn(turns)
    } catch (error) {
      return { done, reason: 'error', error }
    }
    let final = { ...draft, wasOverridden: false }
    if (review) {
      const decision = await awaitReview(draft)
      if (!decision) return { done, reason: 'discarded' }
      final = { ...draft, text: decision.text, wasOverridden: decision.wasOverridden }
    }
    commitTurn(final)
    turns = [...turns, { ...final, isModerator: false }]
    done++
  }
  return { done, reason: 'complete' }
}

export const MAX_RUN_TURNS = 20

// The number field holds raw text while typing; this is the count it means.
export function parseRunCount(text) {
  const n = parseInt(text, 10)
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(n, MAX_RUN_TURNS)
}
