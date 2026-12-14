import { PencilLine } from 'lucide-react'

export default function TurnBubble({ turn, figure }) {
  const name = figure?.name ?? 'Unknown'
  const color = figure?.color ?? '#64748b'

  if (turn.isModerator) {
    return (
      <div className="flex justify-center my-3">
        <div className="max-w-xl px-4 py-2 bg-gray-100 rounded-lg text-center">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-0.5">
            {name}
          </p>
          <p className="text-sm italic text-gray-600">{turn.text}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex gap-3 px-2 py-1">
      <div
        className="w-2 flex-shrink-0 rounded-full mt-1"
        style={{ backgroundColor: color, minHeight: '1rem' }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm font-semibold" style={{ color }}>
            {name}
          </span>
          {turn.wasOverridden && (
            <span className="inline-flex items-center gap-0.5 text-xs text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">
              <PencilLine size={10} /> edited
            </span>
          )}
        </div>
        {turn.framingNote && (
          <p className="text-xs italic text-gray-500 mb-1">Moderator: {turn.framingNote}</p>
        )}
        <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{turn.text}</p>
      </div>
    </div>
  )
}
