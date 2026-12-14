import { CheckCircle, XCircle, Loader } from 'lucide-react'

const PROBLEM_LABELS = {
  missing: 'No API key',
  placeholder: 'No API key',
  rejected: 'API key rejected',
}

export default function ConnectionStatus({ check }) {
  if (check.state === 'checking') {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-gray-500">
        <Loader size={14} className="animate-spin" /> Checking API connection...
      </span>
    )
  }

  if (check.state === 'ok') {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-green-600">
        <CheckCircle size={14} /> API connected
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 text-sm text-red-600">
      <XCircle size={14} />{' '}
      {PROBLEM_LABELS[check.state] ?? check.message ?? 'API not reachable'}
    </span>
  )
}
