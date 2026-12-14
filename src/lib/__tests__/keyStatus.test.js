import { describe, it, expect, vi, afterEach } from 'vitest'
import { keyStatus, keySetupSteps, KEY_URL } from '../keyStatus.js'
import { checkApiKey } from '../anthropicClient.js'

describe('keyStatus', () => {
  it('tells missing, placeholder and set apart', () => {
    expect(keyStatus(undefined)).toBe('missing')
    expect(keyStatus('')).toBe('missing')
    expect(keyStatus('   ')).toBe('missing')
    expect(keyStatus('sk-ant-...')).toBe('placeholder')
    expect(keyStatus('sk-ant-abc...')).toBe('placeholder')
    expect(keyStatus('sk-ant-api03-realLookingKey')).toBe('set')
  })

  it('setup steps name the problem and where to get a key', () => {
    expect(keySetupSteps('missing')[0]).toMatch(/not set/)
    expect(keySetupSteps('placeholder')[0]).toMatch(/example value/)
    expect(keySetupSteps('missing').join('\n')).toContain(KEY_URL)
  })
})

describe('checkApiKey', () => {
  afterEach(() => vi.unstubAllGlobals())

  // keyStatusWord: what /api/key-status says; probeStatus: the proxy's HTTP status.
  function stub(keyStatusWord, probeStatus = 200, probeBody = {}) {
    const calls = []
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      calls.push(url)
      if (url === '/api/key-status') {
        return { ok: true, status: 200, json: async () => ({ status: keyStatusWord }) }
      }
      return { ok: probeStatus < 400, status: probeStatus, json: async () => probeBody }
    }))
    return calls
  }

  it('a missing or placeholder key makes no API call', async () => {
    for (const word of ['missing', 'placeholder']) {
      const calls = stub(word)
      expect(await checkApiKey()).toEqual({ state: word })
      expect(calls).toEqual(['/api/key-status'])
    }
  })

  it('a key Anthropic rejects (401) is reported, not shown as connected', async () => {
    stub('set', 401)
    expect(await checkApiKey()).toEqual({ state: 'rejected' })
  })

  it('a working key is ok', async () => {
    const calls = stub('set', 200)
    expect(await checkApiKey()).toEqual({ state: 'ok' })
    expect(calls).toEqual(['/api/key-status', '/api/anthropic'])
  })

  it('a server error passes its message through', async () => {
    stub('set', 502, { error: { message: 'upstream down' } })
    expect(await checkApiKey()).toEqual({ state: 'error', message: 'upstream down' })
  })
})
