import { KeyRound } from 'lucide-react'
import { KEY_URL } from '../lib/keyStatus.js'

const HEADINGS = {
  missing: 'Add your Anthropic API key to start',
  placeholder: 'Add your Anthropic API key to start',
  rejected: 'Anthropic rejected the API key in .env',
}

const INTROS = {
  missing: 'ANTHROPIC_API_KEY is not set.',
  placeholder: 'ANTHROPIC_API_KEY in .env is still the example value, sk-ant-... .',
  rejected: 'The key may be mistyped, revoked or from another account. Replace it with a valid key.',
}

// Shown on the setup screen while the key is missing, the placeholder, or rejected.
export default function KeySetupBanner({ state }) {
  if (!HEADINGS[state]) return null
  return (
    <section
      role="alert"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 space-y-2"
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <KeyRound size={16} /> {HEADINGS[state]}
      </h2>
      <p>{INTROS[state]}</p>
      <ol className="list-decimal pl-5 space-y-1">
        <li>
          Create a key in the Anthropic Console:{' '}
          <a href={KEY_URL} target="_blank" rel="noreferrer" className="underline">
            {KEY_URL}
          </a>
          . API use is billed to that account, separately from a Claude.ai plan.
        </li>
        <li>
          In the project folder, if you have not yet: <code>cp .env.example .env</code>
        </li>
        <li>
          Paste the key after <code>ANTHROPIC_API_KEY=</code> in <code>.env</code> and save.
        </li>
        <li>
          The dev server restarts by itself when <code>.env</code> changes; then reload this page.
        </li>
      </ol>
    </section>
  )
}
