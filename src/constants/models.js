export const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', label: 'Haiku 5.5 (fast, default)' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', label: 'Sonnet 5.5 (stronger)' },
  { id: 'claude-opus-5-5', name: 'Opus 5.5', label: 'Opus 5.5 (most capable for the price)' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', label: 'Fable 5.2 (top model, priciest)' },
]

export const DEFAULT_MODEL = 'claude-haiku-5-5'

export const DEFAULT_MODEL_CONFIG = {
  default: DEFAULT_MODEL,
  figure: null,
  moderator: null,
  scrape: null,
  turnLength: 'short',
}

// How much each role thinks before answering. All current models think by
// default; debate turns and moderator picks need little, research needs more.
export const ROLE_EFFORT = {
  figure: 'low',
  moderator: 'low',
  scrape: 'medium',
}

export function resolveModel(modelConfig, role) {
  return modelConfig[role] ?? modelConfig.default
}

export function modelName(id) {
  return MODELS.find((m) => m.id === id)?.name ?? id
}
