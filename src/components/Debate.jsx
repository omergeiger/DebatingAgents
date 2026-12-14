import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Play, Square, Zap, MessageSquarePlus, UserPlus, AlertCircle, RefreshCw, Save } from 'lucide-react'
import TurnBubble from './TurnBubble.jsx'
import OverrideModal from './OverrideModal.jsx'
import TopicInjectModal from './TopicInjectModal.jsx'
import FigureCard from './FigureCard.jsx'
import { generateFigureTurn, moderate } from '../lib/anthropicClient.js'
import { FIGURE_COLORS } from '../constants/defaultPersonas.js'
import { runTurns, parseRunCount, MAX_RUN_TURNS } from '../lib/runTurns.js'
import { resolveModel } from '../constants/models.js'

// Where round-robin picks up: after the last figure who spoke (0 for a new debate).
export function nextRoundRobinIndex(turns, speakers) {
  const last = [...turns].reverse().find((t) => !t.isModerator)
  const idx = last ? speakers.findIndex((f) => f.id === last.figureId) : -1
  return idx + 1
}

export default function Debate({ state, dispatch, saveStatus }) {
  const { topic, figures, turns, isLoading, turnMode, modelConfig, pendingTurn, pendingError, runCountText, reviewEach } = state
  const moderator = figures[0]
  const nonModFigures = figures.slice(1)

  const [showInjectModal, setShowInjectModal] = useState(false)
  const [showAddFigure, setShowAddFigure] = useState(false)
  const roundRobinIdx = useRef(nextRoundRobinIndex(turns, nonModFigures))
  const [run, setRun] = useState(null) // { total, current, stopping } while a run is going
  const stopRef = useRef(false)
  const reviewResolver = useRef(null)
  const bottomRef = useRef(null)
  const runCount = parseRunCount(runCountText)
  const busy = isLoading || run !== null

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns, pendingTurn])

  function nextRoundRobinFigure() {
    const idx = roundRobinIdx.current % nonModFigures.length
    roundRobinIdx.current = idx + 1
    return nonModFigures[idx]
  }

  // One turn, generated from `currentTurns` (the transcript so far).
  async function produceTurn(currentTurns) {
    dispatch({ type: 'SET_LOADING', value: true })
    let nextFigure
    let framingNote = ''

    if (turnMode === 'moderated') {
      const result = await moderate({
        moderator,
        topic,
        turns: currentTurns,
        figures,
        speakers: nonModFigures,
        modelConfig,
      })
      nextFigure = result.nextSpeaker
      framingNote = result.framingNote
    } else {
      nextFigure = nextRoundRobinFigure()
    }

    dispatch({ type: 'SET_CURRENT_SPEAKER', id: nextFigure.id })

    const text = await generateFigureTurn({
      figure: nextFigure,
      topic,
      turns: currentTurns,
      figures,
      speakers: nonModFigures,
      framingNote,
      modelConfig,
    })
    return { figureId: nextFigure.id, text, framingNote, model: resolveModel(modelConfig, 'figure') }
  }

  function awaitReview(draft) {
    dispatch({ type: 'SET_PENDING_TURN', turn: draft })
    return new Promise((resolve) => {
      reviewResolver.current = resolve
    })
  }

  function commitTurn(turn) {
    dispatch({
      type: 'COMMIT_TURN',
      figureId: turn.figureId,
      text: turn.text,
      framingNote: turn.framingNote,
      wasOverridden: turn.wasOverridden,
      isModerator: false,
      model: turn.model,
    })
  }

  async function startRun(count, review) {
    if (busy || nonModFigures.length === 0) return
    stopRef.current = false
    setRun({ total: count, current: 0, stopping: false })
    const result = await runTurns({
      count,
      review,
      startTurns: turns,
      produceTurn,
      commitTurn,
      awaitReview,
      shouldStop: () => stopRef.current,
      onProgress: (current) => setRun((r) => ({ ...r, current })),
    })
    setRun(null)
    if (result.reason === 'error') {
      dispatch({ type: 'SET_PENDING_ERROR', error: result.error.message })
    } else {
      dispatch({ type: 'SET_LOADING', value: false })
    }
  }

  function handleStop() {
    stopRef.current = true
    setRun((r) => (r ? { ...r, stopping: true } : r))
  }

  function resolveReview(decision) {
    const resolve = reviewResolver.current
    reviewResolver.current = null
    resolve?.(decision)
  }

  function handleCommit(text, wasOverridden) {
    resolveReview({ text, wasOverridden })
  }

  function handleDiscard() {
    dispatch({ type: 'CANCEL_PENDING' })
    resolveReview(null)
  }

  function handleInject(text) {
    dispatch({ type: 'INJECT_TOPIC', text })
    setShowInjectModal(false)
  }

  function handleAddFigure() {
    const color = FIGURE_COLORS[figures.length % FIGURE_COLORS.length]
    dispatch({ type: 'ADD_FIGURE', figure: { color } })
    setShowAddFigure(true)
  }

  const pendingFigure = pendingTurn
    ? figures.find((f) => f.id === pendingTurn.figureId)
    : null

  const newFigure = showAddFigure ? figures[figures.length - 1] : null

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
        <button
          onClick={() => dispatch({ type: 'BACK_TO_SETUP' })}
          disabled={busy}
          className="text-gray-500 hover:text-gray-700 disabled:opacity-40"
          title="Back to setup"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-400 uppercase tracking-wide">Debate</p>
          <p className="text-sm font-semibold text-gray-800 truncate">{topic}</p>
          {saveStatus?.state === 'saved' && (
            <p className="text-xs text-gray-400 truncate flex items-center gap-1" title="Saved after every change">
              <Save size={11} /> Saved to sessions/{saveStatus.id}.json
            </p>
          )}
          {saveStatus?.state === 'error' && (
            <p className="text-xs text-red-600 truncate flex items-center gap-1">
              <AlertCircle size={11} /> Not saved: {saveStatus.message}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 text-xs text-gray-500">
          {figures.slice(1).map((f) => (
            <span
              key={f.id}
              className="px-2 py-0.5 rounded-full text-white text-xs"
              style={{ backgroundColor: f.color }}
            >
              {f.name}
            </span>
          ))}
        </div>
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-2 py-4 max-w-3xl w-full mx-auto space-y-2">
        {turns.length === 0 && (
          <p className="text-center text-gray-400 text-sm py-12">
            No turns yet - press Next Turn to begin.
          </p>
        )}
        {turns.map((turn, i) => {
          const figure = figures.find((f) => f.id === turn.figureId)
          return <TurnBubble key={i} turn={turn} figure={figure} />
        })}
        <div ref={bottomRef} />
      </div>

      {/* Controls */}
      <div className="bg-white border-t border-gray-200 px-4 py-3 sticky bottom-0">
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Error state */}
          {pendingError && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3">
              <AlertCircle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-red-700">{pendingError}</p>
              </div>
              <button
                onClick={() => startRun(1, true)}
                disabled={busy}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-red-600 text-white hover:bg-red-700 whitespace-nowrap"
              >
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}

          {/* Mode + actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Turn mode toggle */}
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs">
              <button
                onClick={() => dispatch({ type: 'SET_TURN_MODE', mode: 'moderated' })}
                className={`px-3 py-1.5 transition-colors ${
                  turnMode === 'moderated'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                Moderated
              </button>
              <button
                onClick={() => dispatch({ type: 'SET_TURN_MODE', mode: 'round-robin' })}
                className={`px-3 py-1.5 transition-colors ${
                  turnMode === 'round-robin'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                Round-robin
              </button>
            </div>

            <div className="flex-1" />

            <button
              onClick={() => setShowInjectModal(true)}
              disabled={busy}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              <MessageSquarePlus size={14} /> Inject topic
            </button>

            <button
              onClick={handleAddFigure}
              disabled={busy}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
            >
              <UserPlus size={14} /> Add figure
            </button>

            {runCount > 1 && (
              <label className="flex items-center gap-1 text-xs text-gray-600 select-none">
                <input
                  type="checkbox"
                  checked={reviewEach}
                  disabled={busy}
                  onChange={(e) => dispatch({ type: 'SET_RUN_SETTINGS', patch: { reviewEach: e.target.checked } })}
                />
                Review each turn
              </label>
            )}

            <input
              type="number"
              min={1}
              max={MAX_RUN_TURNS}
              value={runCountText}
              disabled={busy}
              aria-label="Number of turns to run"
              onChange={(e) => dispatch({ type: 'SET_RUN_SETTINGS', patch: { runCountText: e.target.value } })}
              onBlur={() => dispatch({ type: 'SET_RUN_SETTINGS', patch: { runCountText: String(runCount) } })}
              className="w-14 border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-center disabled:opacity-50"
            />
            <span className="text-sm text-gray-600">{runCount === 1 ? 'turn' : 'turns'}</span>

            {run && run.total > 1 ? (
              <button
                onClick={handleStop}
                disabled={run.stopping}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Square size={14} /> {run.stopping ? 'Stopping...' : 'Stop'}
              </button>
            ) : (
              <button
                onClick={() => startRun(runCount, runCount === 1 || reviewEach)}
                disabled={busy || nonModFigures.length === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy ? (
                  <>
                    <Zap size={14} className="animate-pulse" /> Generating...
                  </>
                ) : (
                  <>
                    <Play size={14} /> {runCount === 1 ? 'Next Turn' : `Run ${runCount} turns`}
                  </>
                )}
              </button>
            )}
          </div>

          {/* Figures indicator */}
          {run && run.total > 1 ? (
            <p className="text-xs text-gray-500 text-right">
              Turn {run.current} of {run.total}
              {isLoading && state.currentSpeakerId && (
                <>
                  {' - '}
                  <span className="font-medium">
                    {figures.find((f) => f.id === state.currentSpeakerId)?.name ?? '...'}
                  </span>{' '}
                  is speaking...
                </>
              )}
              {run.stopping && ' (stopping after this turn)'}
            </p>
          ) : (
            isLoading &&
            state.currentSpeakerId && (
              <p className="text-xs text-gray-500 text-right">
                Generating turn for{' '}
                <span className="font-medium">
                  {figures.find((f) => f.id === state.currentSpeakerId)?.name ?? '...'}
                </span>
              </p>
            )
          )}
        </div>
      </div>

      {/* Add figure panel */}
      {showAddFigure && newFigure && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-gray-800">Add figure mid-debate</span>
              <button
                onClick={() => {
                  if (!newFigure.name.trim() || !newFigure.persona.trim()) {
                    dispatch({ type: 'REMOVE_FIGURE', id: newFigure.id })
                  }
                  setShowAddFigure(false)
                }}
                className="text-gray-400 hover:text-gray-600 text-lg leading-none"
              >
                x
              </button>
            </div>
            <FigureCard
              figure={newFigure}
              modelConfig={modelConfig}
              canMoveUp={false}
              canMoveDown={false}
              onUpdate={(patch) => dispatch({ type: 'UPDATE_FIGURE', id: newFigure.id, patch })}
              onRemove={() => {
                dispatch({ type: 'REMOVE_FIGURE', id: newFigure.id })
                setShowAddFigure(false)
              }}
              onMoveUp={() => {}}
              onMoveDown={() => {}}
            />
            <div className="flex justify-end">
              <button
                disabled={!newFigure.name.trim() || !newFigure.persona.trim()}
                onClick={() => setShowAddFigure(false)}
                className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Add to debate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Override modal */}
      {pendingTurn && (
        <OverrideModal
          pendingTurn={pendingTurn}
          figure={pendingFigure}
          onCommit={handleCommit}
          onCancel={handleDiscard}
        />
      )}

      {/* Inject modal */}
      {showInjectModal && (
        <TopicInjectModal
          onInject={handleInject}
          onClose={() => setShowInjectModal(false)}
        />
      )}
    </div>
  )
}
