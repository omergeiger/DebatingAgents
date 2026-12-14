import { MODELS, DEFAULT_MODEL, modelName } from '../constants/models.js'
import { TURN_LENGTHS, DEFAULT_TURN_LENGTH } from '../constants/turnLengths.js'

function ModelSelect({ label, value, onChange, hint, defaultModel }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-gray-700">{label}</label>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="border border-gray-300 rounded px-2 py-1 text-sm"
      >
        {defaultModel && <option value="">Default ({modelName(defaultModel)})</option>}
        {MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  )
}

export default function ModelSettings({ modelConfig, onChange }) {
  function patch(key, val) {
    onChange({ ...modelConfig, [key]: val })
  }

  return (
    <div className="border border-gray-200 rounded-lg p-4 space-y-4">
      <h3 className="font-semibold text-gray-800">Model settings</h3>
      <ModelSelect
        label="Default model"
        value={modelConfig.default}
        onChange={(v) => patch('default', v ?? DEFAULT_MODEL)}
      />
      <div className="grid grid-cols-3 gap-3">
        <ModelSelect
          label="Figure turns"
          value={modelConfig.figure}
          defaultModel={modelConfig.default}
          onChange={(v) => patch('figure', v)}
        />
        <ModelSelect
          label="Moderator"
          value={modelConfig.moderator}
          defaultModel={modelConfig.default}
          onChange={(v) => patch('moderator', v)}
        />
        <ModelSelect
          label="Auto-scrape"
          value={modelConfig.scrape}
          defaultModel={modelConfig.default}
          onChange={(v) => patch('scrape', v)}
          hint="Sonnet/Opus improves scrape quality"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Turn length</label>
        <select
          value={modelConfig.turnLength ?? DEFAULT_TURN_LENGTH}
          onChange={(e) => patch('turnLength', e.target.value)}
          className="border border-gray-300 rounded px-2 py-1 text-sm"
        >
          {Object.entries(TURN_LENGTHS).map(([key, t]) => (
            <option key={key} value={key}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
