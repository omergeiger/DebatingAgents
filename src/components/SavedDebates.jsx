import { useEffect, useState } from 'react'
import { History, Loader } from 'lucide-react'
import { listSessions, loadSession, fromSessionFile } from '../lib/sessions.js'

function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
}

// Debates saved in sessions/, newest first, each with a Continue button.
export default function SavedDebates({ dispatch }) {
  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState(null)
  const [opening, setOpening] = useState(null)

  useEffect(() => {
    listSessions().then(setSessions).catch((e) => setError(e.message))
  }, [])

  async function handleContinue(id) {
    setOpening(id)
    setError(null)
    try {
      const session = fromSessionFile(await loadSession(id))
      dispatch({ type: 'LOAD_SESSION', session })
    } catch (e) {
      setError(e.message)
      setOpening(null)
    }
  }

  if (error && !sessions) {
    return <p className="text-xs text-red-600">Saved debates could not be listed: {error}</p>
  }
  if (!sessions || sessions.length === 0) return null

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700">
        <History size={16} /> Saved debates
      </h2>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <ul className="max-h-64 overflow-y-auto divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">{s.topic || '(no topic)'}</p>
              <p className="text-xs text-gray-500 truncate">
                {s.figures.join(', ')} · {s.turns} {s.turns === 1 ? 'turn' : 'turns'} · {formatTime(s.updatedAt)}
              </p>
            </div>
            <button
              onClick={() => handleContinue(s.id)}
              disabled={opening !== null}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {opening === s.id && <Loader size={12} className="animate-spin" />}
              Continue
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
