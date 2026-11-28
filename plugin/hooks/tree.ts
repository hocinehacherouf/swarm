import type { Scene } from '../types'

const WIDTH = 80
const SHOWN = 5

/** One clean line of at most n characters: control characters and runs of blanks become one space, the rest is cut with an ellipsis. */
export function cut(text: string, n: number): string {
  const chars = Array.from(String(text).replace(/[\x00-\x1f\x7f-\x9f\s]+/g, ' ').trim())
  return chars.length > n ? chars.slice(0, Math.max(1, Math.floor(n) - 1)).join('') + '…' : chars.join('')
}

const MARK = { running: '●', done: '✓', failed: '✗' }

/** The pane as plain lines, for a terminal with no pictures or a pane too small for the graph. */
export function textTree(s: Scene): string[] {
  const out: string[] = ['swarm  ' + s.summary]
  if (s.notice) out.push(s.notice)
  out.push('Orchestrator · ' + s.orchestrator.sub)
  if (!s.agents.length && !s.done) out.push('  waiting for tickets…')
  for (const a of s.agents) {
    const tail = ` · ${a.sub} · ${a.state}`
    const head = `  ${MARK[a.state]} ${a.title.startsWith(a.ref) ? '' : a.ref + ' '}`
    out.push(head + cut(a.title, Math.max(8, WIDTH - head.length - tail.length)) + tail)
  }
  if (s.done) out.push(`  ✓ ${s.done} done`)
  if (s.messages.length) {
    out.push('Messages')
    for (const m of s.messages.slice(-SHOWN)) out.push(cut(`${m.time} ${m.from} → ${m.to}  ${m.text}`, WIDTH))
  }
  // every line is cleaned, its indentation kept
  return out.map(l => {
    const indent = /^ */.exec(l)?.[0] ?? ''
    return indent + cut(l, WIDTH - indent.length)
  })
}
