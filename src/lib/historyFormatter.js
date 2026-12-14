// One line per turn. A moderator's framing note for a turn is kept, just before
// that turn, so later speakers and the moderator see what was asked.
export function historyFormatter(turns, figures) {
  if (!turns.length) return ''
  return turns
    .flatMap((turn) => {
      const figure = figures.find((f) => f.id === turn.figureId)
      const name = figure ? figure.name : 'Unknown'
      const lines = []
      if (turn.framingNote) lines.push(`[Moderator to ${name}]: ${turn.framingNote}`)
      lines.push(`[${name}]: ${turn.text}`)
      return lines
    })
    .join('\n')
}
