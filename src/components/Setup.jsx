import { useEffect, useState } from 'react'
import { Plus, Sparkles, Loader } from 'lucide-react'
import FigureCard from './FigureCard.jsx'
import ModelSettings from './ModelSettings.jsx'
import ConnectionStatus from './ConnectionStatus.jsx'
import KeySetupBanner from './KeySetupBanner.jsx'
import SavedDebates from './SavedDebates.jsx'
import { DEFAULT_MODERATOR_PERSONA, FIGURE_COLORS } from '../constants/defaultPersonas.js'
import { suggestTopic, checkApiKey } from '../lib/anthropicClient.js'

export default function Setup({ state, dispatch }) {
  const [suggestingTopic, setSuggestingTopic] = useState(false)
  const [suggestError, setSuggestError] = useState(null)
  const [keyCheck, setKeyCheck] = useState({ state: 'checking' })

  useEffect(() => {
    checkApiKey().then(setKeyCheck)
  }, [])

  // Without a usable key every call would fail, so the debate cannot start.
  const keyBlocked = ['missing', 'placeholder', 'rejected'].includes(keyCheck.state)

  const moderator = state.figures[0]
  const nonModFigures = state.figures.slice(1)

  const canStart =
    !keyBlocked &&
    state.topic.trim().length > 0 &&
    nonModFigures.length >= 2 &&
    nonModFigures.every((f) => f.name.trim() && f.persona.trim())

  async function handleSuggestTopic() {
    setSuggestingTopic(true)
    setSuggestError(null)
    try {
      const topic = await suggestTopic(state.modelConfig)
      dispatch({ type: 'SET_TOPIC', topic })
    } catch (e) {
      setSuggestError(e.message)
    } finally {
      setSuggestingTopic(false)
    }
  }

  function addFigure() {
    const color = FIGURE_COLORS[(nonModFigures.length + 1) % FIGURE_COLORS.length]
    dispatch({ type: 'ADD_FIGURE', figure: { color } })
  }

  function moveFigure(id, dir) {
    const ids = nonModFigures.map((f) => f.id)
    const idx = ids.indexOf(id)
    if (dir === 'up' && idx > 0) {
      const next = [...ids]
      ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
      dispatch({ type: 'REORDER_FIGURES', ids: next })
    } else if (dir === 'down' && idx < ids.length - 1) {
      const next = [...ids]
      ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
      dispatch({ type: 'REORDER_FIGURES', ids: next })
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">Debate Simulator</h1>
          <ConnectionStatus check={keyCheck} />
        </div>
        <p className="text-xs text-gray-500 -mt-6">
          Figures are AI simulations; statements are not real quotes.
        </p>

        <KeySetupBanner state={keyCheck.state} />

        <SavedDebates dispatch={dispatch} />

        {/* Topic */}
        <section className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700">Debate topic</label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="What should the debate be about?"
              value={state.topic}
              onChange={(e) => dispatch({ type: 'SET_TOPIC', topic: e.target.value })}
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
            <button
              onClick={handleSuggestTopic}
              disabled={suggestingTopic}
              className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-60 whitespace-nowrap"
              title="Suggest a current topic from the news"
            >
              {suggestingTopic ? <Loader size={14} className="animate-spin" /> : <Sparkles size={14} />}
              Suggest
            </button>
          </div>
          {suggestError && <p className="text-xs text-red-600">{suggestError}</p>}
        </section>

        {/* Moderator */}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-700">Moderator persona</h2>
          <textarea
            value={moderator.persona}
            onChange={(e) =>
              dispatch({ type: 'UPDATE_MODERATOR', patch: { persona: e.target.value } })
            }
            rows={5}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono resize-y"
            placeholder="Moderator system prompt..."
          />
          <button
            onClick={() =>
              dispatch({
                type: 'UPDATE_MODERATOR',
                patch: { persona: DEFAULT_MODERATOR_PERSONA },
              })
            }
            className="text-xs text-gray-500 hover:text-gray-700 underline"
          >
            Reset to default
          </button>
        </section>

        {/* Figures */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">
              Figures{' '}
              <span className="text-gray-400 font-normal">
                ({nonModFigures.length} - need at least 2)
              </span>
            </h2>
            <button
              onClick={addFigure}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus size={14} /> Add figure
            </button>
          </div>
          {nonModFigures.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-6 border border-dashed border-gray-300 rounded-lg">
              No figures yet - add at least 2 to start.
            </p>
          )}
          {nonModFigures.map((f, idx) => (
            <FigureCard
              key={f.id}
              figure={f}
              modelConfig={state.modelConfig}
              canMoveUp={idx > 0}
              canMoveDown={idx < nonModFigures.length - 1}
              onUpdate={(patch) => dispatch({ type: 'UPDATE_FIGURE', id: f.id, patch })}
              onRemove={() => dispatch({ type: 'REMOVE_FIGURE', id: f.id })}
              onMoveUp={() => moveFigure(f.id, 'up')}
              onMoveDown={() => moveFigure(f.id, 'down')}
            />
          ))}
        </section>

        {/* Model settings */}
        <ModelSettings
          modelConfig={state.modelConfig}
          onChange={(config) => dispatch({ type: 'SET_MODEL_CONFIG', config })}
        />

        {/* Start */}
        <div className="flex flex-col items-center gap-2">
          <button
            onClick={() => dispatch({ type: 'START_DEBATE' })}
            disabled={!canStart}
            className="w-full py-3 rounded-lg font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Start Debate
          </button>
          {!canStart && (
            <p className="text-xs text-gray-400">
              {keyBlocked
                ? 'Need a working API key (see above).'
                : 'Need a topic, at least 2 figures with names and personas.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
