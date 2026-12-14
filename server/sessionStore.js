// Disk side of saved debates, used by the dev server (vite.config.js).
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { SESSION_ID_PATTERN, SESSION_FORMAT } from '../src/lib/sessions.js'

export const MAX_SESSION_BYTES = 5 * 1024 * 1024

function fileFor(dir, id) {
  if (!SESSION_ID_PATTERN.test(id)) throw Object.assign(new Error('Invalid debate id.'), { status: 400 })
  return path.join(dir, `${id}.json`)
}

// Newest first: id, topic, figure names, turn count, last update.
export async function listSessions(dir) {
  let names
  try {
    names = await fs.readdir(dir)
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  const summaries = []
  for (const name of names) {
    const id = name.replace(/\.json$/, '')
    if (!name.endsWith('.json') || !SESSION_ID_PATTERN.test(id)) continue
    try {
      const data = JSON.parse(await fs.readFile(path.join(dir, name), 'utf8'))
      if (data.format !== SESSION_FORMAT) continue
      summaries.push({
        id,
        topic: data.topic ?? '',
        figures: (data.figures ?? []).slice(1).map((f) => f.name),
        turns: (data.turns ?? []).length,
        updatedAt: data.updatedAt ?? null,
      })
    } catch {
      // unreadable or half-written file: leave it out of the list
    }
  }
  return summaries.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

export async function readSession(dir, id) {
  try {
    return JSON.parse(await fs.readFile(fileFor(dir, id), 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') throw Object.assign(new Error('No saved debate with that id.'), { status: 404 })
    throw e
  }
}

// Writes to a temp file, then renames, so a crash never leaves half a file.
export async function writeSession(dir, id, data) {
  if (data?.format !== SESSION_FORMAT || data.id !== id) {
    throw Object.assign(new Error('Body is not this saved debate.'), { status: 400 })
  }
  const file = fileFor(dir, id)
  await fs.mkdir(dir, { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  await fs.rename(tmp, file)
}
