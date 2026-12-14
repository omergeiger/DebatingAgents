import { historyFormatter } from './historyFormatter.js'
import { resolveTurnLength } from '../constants/turnLengths.js'

// Shared header for every debate call: what the debate is about and who is in it.
function contextHeader(topic, speakers) {
  const lines = []
  if (topic) lines.push(`Debate topic: ${topic}`)
  if (speakers.length) lines.push(`Participants: ${speakers.map((f) => f.name).join(', ')}`)
  return lines.join('\n')
}

function transcript(turns, figures) {
  const history = historyFormatter(turns, figures)
  return history ? `Transcript so far:\n${history}` : 'No one has spoken yet.'
}

export function buildFigureUserMessage({ figureName, topic, turns, figures, speakers, framingNote, turnLength }) {
  const parts = []
  const header = contextHeader(topic, speakers)
  if (header) parts.push(header)
  parts.push(transcript(turns, figures))
  if (framingNote) parts.push(`[Moderator to ${figureName}: ${framingNote}]`)
  parts.push(
    `You are ${figureName}. Give your next contribution to the discussion. ` +
      `Respond to what was just said where it concerns you. ` +
      `Speak only as ${figureName}; do not narrate or label your name, and use no stage directions. Write plain text, no markdown.` +
      (resolveTurnLength(turnLength).instruction ? ' ' + resolveTurnLength(turnLength).instruction : '')
  )
  return parts.join('\n\n')
}

// Who the moderator may pick next. Code, not the prompt, keeps the debate fair:
// nobody speaks twice in a row, and nobody already 2 turns ahead of the
// least-heard participant is eligible. Among the rest the moderator is free.
export function eligibleSpeakers(turns, speakers) {
  const spoken = turns.filter((t) => !t.isModerator)
  const count = (f) => spoken.filter((t) => t.figureId === f.id).length
  const least = Math.min(...speakers.map(count))
  const last = spoken.length ? spoken[spoken.length - 1].figureId : null
  const fair = speakers.filter((f) => count(f) - least < 2)
  const fresh = fair.filter((f) => f.id !== last)
  return fresh.length ? fresh : fair
}

export function buildModeratorUserMessage({ topic, turns, figures, speakers }) {
  const parts = []
  const header = contextHeader(topic, speakers)
  if (header) parts.push(header)
  const tally = speakers
    .map((f) => `${f.name} ${turns.filter((t) => t.figureId === f.id && !t.isModerator).length}`)
    .join(', ')
  if (speakers.length) {
    parts.push(`Turns taken so far: ${tally}`)
    parts.push(`Eligible to speak next: ${eligibleSpeakers(turns, speakers).map((f) => f.name).join(', ')}`)
  }
  parts.push(transcript(turns, figures))
  parts.push(
    'Who should speak next, and what is the framing for their turn? ' +
      'Choose only from the eligible participants. Among them, pick whoever was just addressed or challenged, ' +
      'or has the most at stake in the last point. Bring in a quieter participant when the exchange narrows to two. ' +
      'The framing note is one short sentence addressed to that speaker.'
  )
  return parts.join('\n\n')
}
