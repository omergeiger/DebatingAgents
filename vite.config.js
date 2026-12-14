import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { keyStatus, keySetupSteps } from './src/lib/keyStatus.js'
import { listSessions, readSession, writeSession, MAX_SESSION_BYTES } from './server/sessionStore.js'

function sendJson(res, status, message) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ error: { message } }))
}

// Origins allowed to use the proxy: the dev server's own origin on localhost.
// Requests without an Origin header (e.g. curl) are allowed; any other origin
// is rejected, so another web page open in the browser cannot spend the key.
function allowedOrigins(server) {
  const port = server.httpServer?.address()?.port ?? server.config.server.port
  return new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`])
}

// Reads a request body up to `limit` bytes; beyond it, drops the rest and
// rejects with status 413 once the request ends, so the client gets the answer.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size <= limit) chunks.push(c)
    })
    req.on('end', () => {
      if (size > limit) reject(Object.assign(new Error('Saved debate is too large.'), { status: 413 }))
      else resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', reject)
  })
}

// A box around the setup steps, printed under Vite's own startup lines.
function keyWarning(status) {
  const lines = keySetupSteps(status)
  const width = Math.max(...lines.map((l) => l.length))
  const bar = '-'.repeat(width + 4)
  return ['', bar, ...lines.map((l) => `| ${l.padEnd(width)} |`), bar, ''].join('\n')
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const status = keyStatus(env.ANTHROPIC_API_KEY)
  return {
    plugins: [
      react(),
      {
        name: 'anthropic-proxy',
        configureServer(server) {
          if (status !== 'set') {
            server.httpServer?.once('listening', () => {
              setTimeout(() => server.config.logger.warn(keyWarning(status)), 0)
            })
          }

          // Tells the app whether a key is configured: only the status word, never the key.
          server.middlewares.use('/api/key-status', (req, res) => {
            if (req.method !== 'GET') { res.statusCode = 405; return res.end() }
            const origin = req.headers.origin
            if (origin !== undefined && !allowedOrigins(server).has(origin)) {
              return sendJson(res, 403, 'Proxy rejects requests from other origins.')
            }
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ status }))
          })

          // Saved debates: one JSON file per debate in sessions/ (gitignored).
          const sessionsDir = path.resolve(process.cwd(), 'sessions')
          server.middlewares.use('/api/sessions', async (req, res) => {
            const origin = req.headers.origin
            if (origin !== undefined && !allowedOrigins(server).has(origin)) {
              return sendJson(res, 403, 'Proxy rejects requests from other origins.')
            }
            const id = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\//, ''))
            try {
              if (req.method === 'GET' && id === '') {
                res.setHeader('content-type', 'application/json')
                return res.end(JSON.stringify({ sessions: await listSessions(sessionsDir) }))
              }
              if (req.method === 'GET') {
                res.setHeader('content-type', 'application/json')
                return res.end(JSON.stringify(await readSession(sessionsDir, id)))
              }
              if (req.method === 'PUT' && id !== '') {
                const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
                if (contentType !== 'application/json') {
                  return sendJson(res, 415, 'Saved debates accept only content-type application/json.')
                }
                let data
                try {
                  data = JSON.parse(await readBody(req, MAX_SESSION_BYTES))
                } catch (e) {
                  if (e.status) throw e
                  return sendJson(res, 400, 'Body is not valid JSON.')
                }
                await writeSession(sessionsDir, id, data)
                res.setHeader('content-type', 'application/json')
                return res.end(JSON.stringify({ ok: true }))
              }
              res.statusCode = 405
              res.end()
            } catch (e) {
              sendJson(res, e.status ?? 500, e.message)
            }
          })

          server.middlewares.use('/api/anthropic', (req, res) => {
            if (req.method !== 'POST') { res.statusCode = 405; return res.end() }

            const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
            if (contentType !== 'application/json') {
              return sendJson(res, 415, 'Proxy accepts only content-type application/json.')
            }

            const origin = req.headers.origin
            if (origin !== undefined && !allowedOrigins(server).has(origin)) {
              return sendJson(res, 403, 'Proxy rejects requests from other origins.')
            }

            if (status !== 'set') {
              return sendJson(res, 500, keySetupSteps(status).join(' '))
            }

            let body = ''
            req.on('data', (c) => (body += c))
            req.on('end', async () => {
              try {
                const upstream = await fetch('https://api.anthropic.com/v1/messages', {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/json',
                    'x-api-key': env.ANTHROPIC_API_KEY,
                    'anthropic-version': '2023-06-01',
                  },
                  body,
                })
                res.statusCode = upstream.status
                res.setHeader('content-type', 'application/json')
                res.end(await upstream.text())
              } catch (e) {
                sendJson(res, 502, String(e))
              }
            })
          })
        },
      },
    ],
  }
})
