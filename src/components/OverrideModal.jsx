import { useState } from 'react'
import { X } from 'lucide-react'

export default function OverrideModal({ pendingTurn, figure, onCommit, onCancel }) {
  const [text, setText] = useState(pendingTurn.text)
  const wasEdited = text.trim() !== pendingTurn.text.trim()

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <div
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: figure?.color ?? '#64748b' }}
            />
            <span className="font-semibold text-gray-800">{figure?.name ?? 'Figure'} - review turn</span>
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        <div className="p-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm resize-y font-sans leading-relaxed"
            autoFocus
          />
          {wasEdited && (
            <p className="mt-1 text-xs text-amber-600">This turn will be marked as edited.</p>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-gray-200">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded text-sm border border-gray-300 hover:bg-gray-50"
          >
            Discard
          </button>
          <button
            onClick={() => onCommit(text, wasEdited)}
            className="px-4 py-2 rounded text-sm bg-blue-600 text-white hover:bg-blue-700"
          >
            {wasEdited ? 'Commit edited turn' : 'Commit turn'}
          </button>
        </div>
      </div>
    </div>
  )
}
