// Saved debates: one JSON file per debate in the project's sessions/ folder,
// written by the dev server. This module holds the file format and the
// browser-side calls; server/sessionStore.js does the disk work.

export const SESSION_FORMAT = 'debating-agents-session'
export const SESSION_VERSION = 1

// <YYYY-MM-DD>_<HH-MM-SS>_<topic-slug>, local time. Doubles as the file name.
export const SESSION_ID_PATTERN = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[a-z0-9-]{1,40}$/

export function topicSlug(topic) {
  const slug = (topic ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (slug.length <= 40) return slug || 'debate'
  // Too long: cut at the last word break within 40 characters.
  const cut = slug.slice(0, 41)
  const lastBreak = cut.lastIndexOf('-')
  return lastBreak > 0 ? cut.slice(0, lastBreak) : slug.slice(0, 40)
}

export function makeSessionId(topic, date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  const day = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
  const time = `${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`
  return `${day}_${time}_${topicSlug(topic)}`
}

// What goes into the file: the debate itself, not the screen's temporary state.
export function toSessionFile(state, now = new Date()) {
  return {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    id: state.sessionId,
    createdAt: state.sessionCreatedAt,
    updatedAt: now.toISOString(),
    topic: state.topic,
    turnMode: state.turnMode,
    modelConfig: state.modelConfig,
    figures: state.figures, // figures[0] is the moderator
    turns: state.turns,
  }
}

// Checks a loaded file and returns the parts the app restores; throws on a bad file.
export function fromSessionFile(data) {
  if (data?.format !== SESSION_FORMAT) throw new Error('Not a saved debate file.')
  if (data.version !== SESSION_VERSION) throw new Error(`Unsupported saved debate version ${data.version}.`)
  if (!SESSION_ID_PATTERN.test(data.id ?? '')) throw new Error('Saved debate has an invalid id.')
  if (!Array.isArray(data.figures) || data.figures[0]?.id !== 'moderator') {
    throw new Error('Saved debate has no moderator.')
  }
  if (!Array.isArray(data.turns)) throw new Error('Saved debate has no turns list.')
  return {
    sessionId: data.id,
    sessionCreatedAt: data.createdAt,
    topic: data.topic ?? '',
    turnMode: data.turnMode === 'round-robin' ? 'round-robin' : 'moderated',
    modelConfig: data.modelConfig,
    figures: data.figures,
    turns: data.turns,
  }
}

async function request(url, init) {
  const res = await fetch(url, init)
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error?.message ?? `Saved debates: error ${res.status}`)
  return data
}

export function listSessions() {
  return request('/api/sessions').then((d) => d.sessions)
}

export function loadSession(id) {
  return request(`/api/sessions/${encodeURIComponent(id)}`)
}

export function saveSession(file) {
  return request(`/api/sessions/${encodeURIComponent(file.id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(file),
  })
}
