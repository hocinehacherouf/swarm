import type { Layout, Scene } from '../types'

export const TOP_ROWS = 6
export const LINK_ROWS = 3
export const CARD_MIN = 118
export const CARD_MAX = 230
export const FRAMES = 10

export const PAD = 12
export const GAP = 10
export const CARD_H = 68
export const ORCH_H = 58
const ORCH_W = 220
export const MSG_STEP = 26
const MAX_MESSAGES = 5
// The legend sits on the bottom edge of the bottom picture: its dots start 18 px above it.
export const LEGEND_TOP = 18
const LEGEND_ROOM = 22
const TOP_MIN = 90

/** Where the "MESSAGES" title sits in the bottom picture: under the cards, or under the "waiting" line. */
export const messageTop = (hasCards: boolean) => (hasCards ? CARD_H : 30) + 38
/** The baseline of message line i. */
export const messageY = (top: number, i: number) => top + 24 + i * MSG_STEP

export function layout(s: Scene): Layout {
  const width = s.columns * 8
  const row = 8 * s.cell
  const height = s.rows * row
  const ow = Math.min(ORCH_W, Math.max(0, width - 2 * PAD))
  // the orchestrator ends 2 px above the top picture's bottom edge
  const orchestrator = { x: (width - ow) / 2, y: TOP_ROWS * row - 2 - ORCH_H, w: ow, h: ORCH_H }

  // finished agents give way first, oldest first; a running or failed one is dropped only when none is left to drop
  const room = Math.max(0, Math.floor((width - 2 * PAD + GAP) / (CARD_MIN + GAP)))
  let over = s.agents.length - room
  const kept = s.agents.filter(a => a.state !== 'done' || over-- <= 0)
  const shown = kept.slice(0, room)
  const dropped = s.agents.filter(a => !shown.includes(a))
  const lost = dropped.some(a => a.state !== 'done')
  const folded = s.done + dropped.length
  const pill = lost
    ? `+${dropped.length} more agent${dropped.length > 1 ? 's' : ''}`
    : folded > 0 ? `✓ ${folded} done` : null

  const n = shown.length
  const w = n ? Math.min(CARD_MAX, (width - 2 * PAD - (n - 1) * GAP) / n) : 0
  const x0 = (width - (n * w + (n - 1) * GAP)) / 2
  const cards = shown.map((a, i) => {
    const x = x0 + i * (w + GAP)
    const anchor = Math.max(orchestrator.x + 20, Math.min(orchestrator.x + ow - 20, width / 2 + (x + w / 2 - width / 2) * 0.3))
    return { id: a.id, x, y: 1, w, h: CARD_H, anchor }
  })

  const bottom = height - (TOP_ROWS + LINK_ROWS) * row
  const top = messageTop(n > 0)
  const space = Math.floor((bottom - top - 40) / MSG_STEP)
  const messages = Math.max(0, Math.min(MAX_MESSAGES, space, s.messages.length))
  const fits = !lost && width >= CARD_MIN + 2 * PAD && TOP_ROWS * row >= TOP_MIN && bottom >= (n ? CARD_H + 1 : 30) + LEGEND_ROOM
  return { width, height, row, orchestrator, cards, pill, messages, fits }
}
