// How long each figure's turn is. The instruction goes into the prompt; the
// token cap is only a safety net, so a turn is not cut off mid-sentence. The
// cap also covers the model's thinking, so it is well above the reply length.
export const TURN_LENGTHS = {
  short: { label: 'Short (2-3 sentences)', instruction: 'Keep it short: 2 to 3 short sentences, under 60 words in total.', maxTokens: 2000 },
  medium: { label: 'Medium (1-2 paragraphs)', instruction: 'Keep it to 1 or 2 short paragraphs.', maxTokens: 3000 },
  long: { label: 'Long (no limit)', instruction: '', maxTokens: 4000 },
}

export const DEFAULT_TURN_LENGTH = 'short'

export function resolveTurnLength(key) {
  return TURN_LENGTHS[key] ?? TURN_LENGTHS[DEFAULT_TURN_LENGTH]
}
