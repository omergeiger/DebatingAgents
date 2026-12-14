import { useState } from 'react'
import { Trash2, Globe, User, ChevronUp, ChevronDown, RefreshCw } from 'lucide-react'
import { scrapeFigure } from '../lib/anthropicClient.js'
import { FIGURE_COLORS } from '../constants/defaultPersonas.js'

export default function FigureCard({
  figure,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  modelConfig,
}) {
  const [scraping, setScraping] = useState(false)
  const [scrapeError, setScrapeError] = useState(null)

  async function handleScrape() {
    if (!figure.name.trim()) return
    setScraping(true)
    setScrapeError(null)
    try {
      const result = await scrapeFigure(figure.name.trim(), modelConfig)
      onUpdate({
        persona: result.persona,
        summary: result.summary,
        sourceUrls: result.sourceUrls,
        isPublicFigure: true,
      })
    } catch (e) {
      setScrapeError(e.message)
    } finally {
      setScraping(false)
    }
  }

  return (
    <div className="border border-gray-200 rounded-lg p-4 space-y-3 bg-white">
      <div className="flex items-center gap-2">
        <div
          className="w-4 h-4 rounded-full flex-shrink-0 border border-gray-300"
          style={{ backgroundColor: figure.color }}
        />
        <input
          type="text"
          placeholder="Figure name"
          value={figure.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          className="flex-1 border border-gray-300 rounded px-2 py-1 text-sm font-medium"
        />
        <div className="flex items-center gap-1">
          <button
            onClick={onMoveUp}
            disabled={!canMoveUp}
            className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30"
            title="Move up"
          >
            <ChevronUp size={16} />
          </button>
          <button
            onClick={onMoveDown}
            disabled={!canMoveDown}
            className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30"
            title="Move down"
          >
            <ChevronDown size={16} />
          </button>
          <button
            onClick={onRemove}
            className="p-1 text-red-400 hover:text-red-600"
            title="Remove figure"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="flex gap-2">
        <button
          onClick={() => onUpdate({ isPublicFigure: false })}
          className={`flex items-center gap-1 px-3 py-1 rounded text-sm border transition-colors ${
            !figure.isPublicFigure
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <User size={12} /> Manual
        </button>
        <button
          onClick={() => onUpdate({ isPublicFigure: true })}
          className={`flex items-center gap-1 px-3 py-1 rounded text-sm border transition-colors ${
            figure.isPublicFigure
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <Globe size={12} /> Public figure
        </button>
      </div>

      {figure.isPublicFigure ? (
        <div className="space-y-2">
          <button
            onClick={handleScrape}
            disabled={scraping || !figure.name.trim()}
            className="flex items-center gap-1 px-3 py-1 rounded text-sm bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <RefreshCw size={12} className={scraping ? 'animate-spin' : ''} />
            {scraping ? 'Scraping...' : 'Scrape persona'}
          </button>
          {scrapeError && (
            <p className="text-xs text-red-600">{scrapeError}</p>
          )}
          {figure.summary && (
            <div className="text-xs text-gray-600 bg-gray-50 rounded p-2">
              <p className="font-medium mb-1">Summary</p>
              <p>{figure.summary}</p>
              {figure.sourceUrls?.length > 0 && (
                <div className="mt-2 space-y-0.5">
                  <p className="font-medium">Sources</p>
                  {figure.sourceUrls.slice(0, 5).map((url, i) => (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-blue-600 hover:underline truncate"
                    >
                      {url}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Persona textarea (always shown so user can edit) */}
      <textarea
        placeholder={
          figure.isPublicFigure
            ? 'Persona will appear here after scraping (editable)'
            : 'Write a persona system prompt...'
        }
        value={figure.persona}
        onChange={(e) => onUpdate({ persona: e.target.value })}
        rows={4}
        className="w-full border border-gray-300 rounded px-2 py-1 text-sm font-mono resize-y"
      />

      {/* Color picker */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">Color:</span>
        {FIGURE_COLORS.map((c) => (
          <button
            key={c}
            onClick={() => onUpdate({ color: c })}
            className={`w-5 h-5 rounded-full border-2 transition-transform ${
              figure.color === c ? 'border-gray-800 scale-110' : 'border-transparent'
            }`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    </div>
  )
}
