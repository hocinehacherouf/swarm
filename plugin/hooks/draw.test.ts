import { test, expect } from 'claude-code/testing'
import { LINK_ROWS, TOP_ROWS, layout } from './layout'
import { drawBottom, drawLinks, drawTop } from './draw'
import type { AgentView, MessageView, Scene } from '../types'

const agent = (n: number, state: AgentView['state'] = 'running', title = `#${n} Task ${n}`): AgentView => ({
  id: 'a' + n, ref: '#' + n, title, role: 'builder', model: 'sonnet', sub: 'builder · sonnet 5.5 · medium', activity: 'writing tests', fill: 0.3, state,
})
const messages = (n: number): MessageView[] =>
  Array.from({ length: n }, (_, i) => ({ time: '10:0' + (i % 10), from: 'orch', fromModel: 'opus', to: '#' + (i + 1), toModel: 'sonnet', text: 'message ' + i }))
const scene = (o: Partial<Scene> = {}): Scene => ({
  columns: 149, rows: 62, cell: 2.25, summary: '0 agents · 0k tokens', orchestrator: { model: 'opus', sub: 'opus 5.5 · medium' },
  agents: [], done: 0, messages: [], hot: {}, flow: true, notice: null, ...o,
})

// no DOM here: a small tag-balance and entity check
function problem(svg: string): string | null {
  const stack: string[] = []
  const tag = /<(\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g
  let last = 0
  let m: RegExpExecArray | null
  let roots = 0
  const text = (t: string) => (/<|&(?!(?:amp|lt|gt|quot);)|[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(t) ? 'bad text: ' + t.slice(0, 40) : null)
  while ((m = tag.exec(svg))) {
    const bad = text(svg.slice(last, m.index))
    if (bad) return bad
    last = tag.lastIndex
    const [, close, name, attrs, self] = m
    if (!close && !/^(\s+[\w:-]+="[^"<]*")*\s*$/.test(attrs!) ) return 'bad attributes on ' + name
    if (close) { if (stack.pop() !== name) return 'unbalanced </' + name + '>' }
    else if (!self) { if (!stack.length) roots++; stack.push(name!) }
    else if (!stack.length) roots++
  }
  if (text(svg.slice(last))) return 'trailing text'
  if (stack.length) return 'unclosed <' + stack.pop() + '>'
  return roots === 1 && svg.startsWith('<svg') ? null : 'not one svg root'
}

const all = (s: ReturnType<typeof scene>) => {
  const l = layout(s)
  return [drawTop(s, l), drawLinks(s, l, 0.3), drawBottom(s, l)]
}
const num = (svg: string, attr: string) => Number(new RegExp(' ' + attr + '="([\\d.]+)"').exec(svg)![1])

test('the checker itself catches a broken picture', async () => {
  expect(problem('<svg><g></svg>')).not.toBeNull()
  expect(problem('<svg><text>a < b</text></svg>')).not.toBeNull()
  expect(problem('<svg><text>a & b</text></svg>')).not.toBeNull()
  expect(problem('<svg><g/></svg>')).toBeNull()
})

test('every picture is well-formed for an empty scene, three agents and hostile text', async () => {
  const hostile = '#9 <b>"x" & y</b>\nsecond line \x01 end'
  const scenes = [
    scene(),
    scene({ agents: [agent(1), agent(2, 'done'), agent(3, 'failed')], messages: messages(8), hot: { a1: 'down', a3: 'up' } }),
    scene({ agents: [agent(1, 'running', hostile), agent(2)], messages: [{ time: '1<2', from: '<&>', fromModel: 'other', to: '"q"', toModel: 'fable', text: hostile.repeat(20) }], summary: 'a < b & c' }),
    scene({ columns: 60, agents: [1, 2, 3, 4, 5, 6].map(n => agent(n, n % 2 ? 'running' : 'done')), done: 2 }),
  ]
  for (const s of scenes) for (const svg of all(s)) expect(problem(svg)).toBeNull()
  const hostileSvg = all(scenes[2]!).join('')
  expect(hostileSvg).toContain('&lt;b&gt;')
  expect(hostileSvg).not.toContain('<b>')
})

test('long text is cut on one line with an ellipsis', async () => {
  const [, , bottom] = all(scene({ agents: [agent(1, 'running', 'x'.repeat(300))] }))
  expect(bottom).toContain('…')
  expect(bottom).not.toContain('x'.repeat(100))
})

test('every arrowhead ends at the bottom edge, at the centre of a card, running or not', async () => {
  const s = scene({ agents: [agent(1), agent(2, 'done'), agent(3, 'failed')] })
  const l = layout(s)
  const svg = drawLinks(s, l, 0.4)
  const tips = [...svg.matchAll(/<path d="M[\d.-]+ [\d.-]+L[\d.-]+ [\d.-]+L([\d.-]+) ([\d.-]+)z"/g)].map(m => [Number(m[1]), Number(m[2])])
  expect(tips).toHaveLength(3)
  const h = LINK_ROWS * l.row
  l.cards.forEach((c, i) => {
    expect(Math.abs(tips[i]![0]! - (c.x + c.w / 2))).toBeLessThan(0.06)
    expect(tips[i]![1]).toBe(h)
  })
  expect(svg).not.toContain('<marker')
})

test('the links move with the phase while an agent runs and flow is on, and stand still otherwise', async () => {
  const run = (o: Partial<ReturnType<typeof scene>>, p: number) => { const s = scene(o); return drawLinks(s, layout(s), p) }
  const base = { agents: [agent(1)] }
  expect(run(base, 0)).not.toBe(run(base, 0.5))
  expect(run({ ...base, flow: false }, 0)).toBe(run({ ...base, flow: false }, 0.5))
  expect(run({ agents: [agent(1, 'done')] }, 0)).toBe(run({ agents: [agent(1, 'done')] }, 0.5))
})

test('a comet runs down for a message to an agent and up for a report', async () => {
  const head = (hot: 'down' | 'up', p: number) => {
    const s = scene({ agents: [agent(1)], hot: { a1: hot } })
    const m = /<circle cx="[\d.-]+" cy="([\d.-]+)" r="4.2" fill="#fff"/.exec(drawLinks(s, layout(s), p))
    return Number(m![1])
  }
  expect(head('up', 0.7)).toBeLessThan(head('up', 0.2))
  expect(head('down', 0.7)).toBeGreaterThan(head('down', 0.2))
})

test('each picture has the proportions of its box of cells', async () => {
  const s = scene({ agents: [agent(1), agent(2)] })
  const [top, links, bottom] = all(s)
  const rows = [TOP_ROWS, LINK_ROWS, s.rows - TOP_ROWS - LINK_ROWS]
  ;[top!, links!, bottom!].forEach((svg, i) => {
    const want = s.columns / (rows[i]! * s.cell)
    expect(Math.abs(num(svg, 'width') / num(svg, 'height') / want - 1)).toBeLessThan(0.01)
    expect(num(svg, 'width')).toBeLessThanOrEqual(1800)
  })
})

test('labels are English', async () => {
  const empty = all(scene()).join('')
  for (const word of ['Orchestrator', 'waiting for tickets…']) expect(empty).toContain(word)
  const busy = all(scene({ agents: [agent(1)], messages: messages(3) })).join('')
  expect(busy).toContain('MESSAGES')
  for (const french of ['Orchestrateur', 'ÉCHANGES', 'en attente', 'autres agents', 'essaim']) expect(empty + busy).not.toContain(french)
})

test('the pill and the orchestrator line are drawn', async () => {
  const s = scene({ agents: [agent(1)], done: 3, orchestrator: { model: 'opus', sub: 'opus 5.5 · high' } })
  const [top, , bottom] = all(s)
  expect(top).toContain('opus 5.5 · high')
  expect(bottom).toContain('✓ 3 done')
})
