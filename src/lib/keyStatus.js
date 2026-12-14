// Where to get a key, shown in the terminal, the app and the README.
export const KEY_URL = 'https://console.anthropic.com/settings/keys'

// The value .env.example ships with.
export const PLACEHOLDER_KEY = 'sk-ant-...'

// What the dev server can tell about the key without calling Anthropic:
// 'missing' (unset or empty), 'placeholder' (still the example value) or 'set'.
export function keyStatus(key) {
  const k = (key ?? '').trim()
  if (!k) return 'missing'
  if (k === PLACEHOLDER_KEY || k.includes('...')) return 'placeholder'
  return 'set'
}

// The steps to fix a missing or placeholder key, one line each.
export function keySetupSteps(status) {
  const first =
    status === 'placeholder'
      ? 'ANTHROPIC_API_KEY in .env is still the example value.'
      : 'ANTHROPIC_API_KEY is not set.'
  return [
    first,
    `1. Create a key at ${KEY_URL}`,
    '2. In the project folder: cp .env.example .env (if you have not yet)',
    '3. Paste the key after ANTHROPIC_API_KEY= in .env and save',
    '4. The dev server restarts by itself; reload the page',
  ]
}
