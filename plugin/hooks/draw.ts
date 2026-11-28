import type { AgentView, Layout, MessageView, ModelKey, Scene } from '../types'
import { CARD_H, LEGEND_TOP, LINK_ROWS, TOP_ROWS, messageTop, messageY } from './layout'
import { cut } from './tree'

const C = {
  bg: '#0f1117', card: '#181b25', line: '#2a2f3d', text: '#e6e9f0', muted: '#8b93a7', failed: '#f87171',
  opus: '#a78bfa', sonnet: '#60a5fa', haiku: '#34d399', fable: '#fbbf24', other: '#94a3b8',
}
const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const f = (v: number) => Math.round(v * 10) / 10
const tint = (m: ModelKey, state?: AgentView['state']) => (state === 'failed' ? C.failed : C[m])
const text = (x: number, y: number, fill: string, size: number, s: string, extra = '') =>
  `<text x="${f(x)}" y="${f(y)}" fill="${fill}" font-size="${size}"${extra}>${esc(s)}</text>`

// the pixel size is the logical size times one density, so the three pictures keep the proportions of their cells
function open(w: number, h: number): string {
  const d = Math.min(2, 1800 / w)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * d)}" height="${Math.round(h * d)}" viewBox="0 0 ${f(w)} ${f(h)}" font-family="${FONT}"><rect x="-1" y="-1" width="${f(w + 2)}" height="${f(h + 2)}" fill="${C.bg}"/>`
}

type Face = { title: string; sub: string; activity: string | null; fill: number | null; colour: string; state: AgentView['state']; big: boolean }

function card(x: number, y: number, w: number, h: number, c: Face): string {
  const size = c.big ? 13 : 11.5
  let r = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${h}" rx="12" fill="${C.card}" stroke="${c.colour}" stroke-width="${c.big ? 2.4 : 1.4}"/>`
  r += text(x + 12, y + 19, C.text, size, cut(c.title, (w - 38) / (c.big ? 7.2 : 6.4)), ' font-weight="600"')
  r += text(x + 12, y + 34, c.colour, 9.5, cut(c.sub, (w - 24) / 5.2))
  if (c.activity) r += text(x + 12, y + 49, C.muted, 9.5, cut(c.activity, (w - 24) / 5.2))
  if (c.fill !== null) {
    const by = f(y + h - 10)
    r += `<rect x="${f(x + 12)}" y="${by}" width="${f(w - 24)}" height="3" rx="1.5" fill="${C.line}"/><rect x="${f(x + 12)}" y="${by}" width="${f((w - 24) * Math.max(0.02, Math.min(1, c.fill)))}" height="3" rx="1.5" fill="${c.colour}"/>`
  }
  if (c.state === 'running') r += `<circle cx="${f(x + w - 14)}" cy="${f(y + 15)}" r="4" fill="${c.colour}"/>`
  else r += text(x + w - 22, y + 20, c.state === 'failed' ? C.failed : C.haiku, 13, c.state === 'failed' ? '✗' : '✓')
  return r
}

const faceOf = (a: AgentView): Face => ({ title: a.title, sub: a.sub, activity: a.activity, fill: a.fill, colour: tint(a.model, a.state), state: a.state, big: false })

export function drawTop(s: Scene, l: Layout): string {
  const h = TOP_ROWS * l.row
  const o = l.orchestrator
  return open(l.width, h)
    + text(12, 20, C.text, 13, 'swarm', ' font-weight="700"')
    + text(l.width - 12, 20, C.muted, 10, s.summary, ' text-anchor="end"')
    + card(o.x, o.y, o.w, o.h, { title: 'Orchestrator', sub: s.orchestrator.sub, activity: null, fill: null, colour: C[s.orchestrator.model], state: 'running', big: true })
    + '</svg>'
}

// the only animated picture: one link from the orchestrator to each card, and what travels on it
export function drawLinks(s: Scene, l: Layout, phase: number): string {
  const h = LINK_ROWS * l.row
  const my = h / 2
  let o = open(l.width, h)
  for (const c of l.cards) {
    const a = s.agents.find(x => x.id === c.id)
    if (!a) continue
    const col = tint(a.model, a.state)
    const run = a.state === 'running'
    const hot = s.hot[a.id]
    const cx = c.x + c.w / 2
    const at = (t: number): [number, number] => {
      const u = 1 - t
      return [u * u * u * c.anchor + 3 * u * u * t * c.anchor + 3 * u * t * t * cx + t * t * t * cx, 3 * u * u * t * my + 3 * u * t * t * my + t * t * t * h]
    }
    o += `<path d="M${f(c.anchor)} 0C${f(c.anchor)} ${f(my)} ${f(cx)} ${f(my)} ${f(cx)} ${f(h)}" fill="none" stroke="${col}" stroke-width="${hot ? 2.6 : 1.6}" stroke-linecap="round" opacity="${hot ? 1 : run ? 0.6 : 0.35}"/>`
    // the arrowhead is a path: the converter ignores markers. It always points at the agent.
    o += `<path d="M${f(cx - 4.5)} ${f(h - 9)}L${f(cx + 4.5)} ${f(h - 9)}L${f(cx)} ${f(h)}z" fill="${col}" opacity="${hot ? 1 : run ? 0.9 : 0.5}"/>`
    if (run && s.flow && !hot) {
      for (let j = 0; j < 2; j++) {
        const [x, y] = at((j + phase) / 2)
        o += `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="${col}" opacity=".22"/><circle cx="${f(x)}" cy="${f(y)}" r="2.1" fill="${col}"/>`
      }
    }
    if (hot) {
      // a comet: the message itself, travelling the way it goes
      for (let k = 3; k >= 0; k--) {
        const t = hot === 'down' ? phase - k * 0.07 : 1 - phase + k * 0.07
        if (t < 0 || t > 1) continue
        const [x, y] = at(t)
        if (!k) o += `<circle cx="${f(x)}" cy="${f(y)}" r="9" fill="${col}" opacity=".35"/>`
        o += `<circle cx="${f(x)}" cy="${f(y)}" r="${k ? f(3.4 - k * 0.6) : 4.2}" fill="${k ? col : '#fff'}" opacity="${k ? f(0.65 - k * 0.15) : 1}"/>`
      }
    }
  }
  return o + '</svg>'
}

const chip = (x: number, y: number, label: string, m: ModelKey) =>
  `<rect x="${f(x)}" y="${f(y - 11)}" width="36" height="15" rx="7.5" fill="none" stroke="${C[m]}" stroke-width="1.2"/>`
  + text(x + 18, y, C[m], 8.5, cut(label, 6), ' text-anchor="middle" font-weight="600"')

function line(x: number, y: number, w: number, m: MessageView): string {
  return text(x, y, C.muted, 8.5, m.time) + chip(x + 34, y, m.from, m.fromModel) + text(x + 76, y, C.muted, 11, '→') + chip(x + 92, y, m.to, m.toModel)
    + text(x + 138, y, C.text, 9.5, cut(m.text, (w - 140) / 5.3))
    + `<line x1="${f(x)}" y1="${f(y + 10)}" x2="${f(x + w)}" y2="${f(y + 10)}" stroke="${C.line}" stroke-width=".6"/>`
}

export function drawBottom(s: Scene, l: Layout): string {
  const h = Math.max(1, l.height - (TOP_ROWS + LINK_ROWS) * l.row)
  let o = open(l.width, h)
  for (const c of l.cards) {
    const a = s.agents.find(x => x.id === c.id)
    if (a) o += card(c.x, c.y, c.w, c.h, faceOf(a))
  }
  const cards = l.cards.length > 0
  if (l.pill) {
    o += cards ? text(l.width - 12, CARD_H + 18, C.muted, 10, l.pill, ' text-anchor="end"') : text(l.width / 2, 30, C.muted, 11, l.pill, ' text-anchor="middle"')
  } else if (!s.agents.length) o += text(l.width / 2, 30, C.muted, 11, 'waiting for tickets…', ' text-anchor="middle"')
  // messages take what the graph leaves: never drawn over it
  if (l.messages > 0) {
    const top = messageTop(cards)
    const w = Math.min(l.width - 24, 640)
    const x = (l.width - w) / 2
    o += text(x, top, C.muted, 9, 'MESSAGES', ' font-weight="700" letter-spacing="1"')
    s.messages.slice(-l.messages).forEach((m, i) => { o += line(x, messageY(top, i), w, m) })
  }
  ;(['opus', 'sonnet', 'haiku'] as const).forEach((m, i) => {
    o += `<circle cx="${18 + i * 64}" cy="${f(h - LEGEND_TOP + 4)}" r="4" fill="${C[m]}"/>` + text(27 + i * 64, h - LEGEND_TOP + 7.5, C.muted, 9.5, m)
  })
  return o + '</svg>'
}
