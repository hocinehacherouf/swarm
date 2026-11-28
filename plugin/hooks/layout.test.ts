import { test, expect } from 'claude-code/testing'
import { CARD_H, CARD_MAX, CARD_MIN, LEGEND_TOP, TOP_ROWS, LINK_ROWS, layout, messageTop, messageY } from './layout'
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

test('three agents get centred, separate cards between the minimum and maximum width', async () => {
  const l = layout(scene({ agents: [agent(1), agent(2), agent(3)], messages: messages(8) }))
  expect(l.width).toBe(1192)
  expect(l.row).toBe(18)
  expect(l.cards).toHaveLength(3)
  expect(l.fits).toBe(true)
  expect(l.messages).toBe(5)
  expect(l.pill).toBeNull()
  for (const c of l.cards) {
    expect(c.w).toBeGreaterThanOrEqual(CARD_MIN)
    expect(c.w).toBeLessThanOrEqual(CARD_MAX)
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.w).toBeLessThanOrEqual(l.width)
    expect(c.anchor).toBeGreaterThanOrEqual(l.orchestrator.x)
    expect(c.anchor).toBeLessThanOrEqual(l.orchestrator.x + l.orchestrator.w)
  }
  for (let i = 1; i < 3; i++) expect(l.cards[i]!.x).toBeGreaterThanOrEqual(l.cards[i - 1]!.x + l.cards[i - 1]!.w)
  const last = l.cards[2]!
  expect(Math.abs(l.cards[0]!.x - (l.width - last.x - last.w))).toBeLessThan(0.01)
  expect(l.orchestrator.y + l.orchestrator.h).toBe(TOP_ROWS * l.row - 2)
})

test('an empty scene has no card, no pill and fits', async () => {
  const l = layout(scene())
  expect(l.cards).toHaveLength(0)
  expect(l.pill).toBeNull()
  expect(l.fits).toBe(true)
  expect(l.messages).toBe(0)
})

test('at 60 columns finished agents fold into the pill first and everything still fits', async () => {
  const l = layout(scene({ columns: 60, agents: [agent(1, 'done'), agent(2), agent(3, 'done'), agent(4), agent(5, 'done'), agent(6)] }))
  expect(l.cards.map(c => c.id)).toEqual(['a2', 'a4', 'a6'])
  expect(l.pill).toBe('✓ 3 done')
  expect(l.fits).toBe(true)
  for (const c of l.cards) {
    expect(c.w).toBeGreaterThanOrEqual(CARD_MIN)
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.w).toBeLessThanOrEqual(l.width)
  }
})

test('a running agent left without a card makes the pane fall back to the text tree', async () => {
  const l = layout(scene({ columns: 60, agents: [1, 2, 3, 4, 5, 6].map(n => agent(n)) }))
  expect(l.cards).toHaveLength(3)
  expect(l.pill).toBe('+3 more agents')
  expect(l.fits).toBe(false)
  expect(layout(scene({ columns: 60, agents: [1, 2, 3, 4].map(n => agent(n)) })).pill).toBe('+1 more agent')
})

test('agents already folded away by the scene show in the pill', async () => {
  const l = layout(scene({ agents: [agent(1)], done: 4 }))
  expect(l.pill).toBe('✓ 4 done')
  expect(l.fits).toBe(true)
})

test('a pane too narrow for one card has no card and does not fit while an agent runs', async () => {
  const l = layout(scene({ columns: 12, agents: [agent(1)] }))
  expect(l.cards).toHaveLength(0)
  expect(l.fits).toBe(false)
})

test('messages stay between the cards and the legend at every height, and never go negative', async () => {
  const expected: Record<number, number> = { 62: 5, 30: 5, 20: 2, 16: 0 }
  for (const rows of [62, 30, 20, 16]) {
    const l = layout(scene({ rows, agents: [agent(1), agent(2), agent(3)], messages: messages(8) }))
    expect(l.messages).toBe(expected[rows]!)
    if (l.messages === 0) continue
    const bottom = l.height - (TOP_ROWS + LINK_ROWS) * l.row
    const top = messageTop(true)
    expect(top).toBeGreaterThan(CARD_H + 1)
    expect(messageY(top, l.messages - 1) + 10).toBeLessThanOrEqual(bottom - LEGEND_TOP)
  }
})

test('a pane too short for the cards does not fit', async () => {
  expect(layout(scene({ rows: 12, agents: [agent(1)] })).fits).toBe(false)
  expect(layout(scene({ rows: 30, agents: [agent(1)] })).fits).toBe(true)
})

test('messages never exceed the log', async () => {
  expect(layout(scene({ messages: messages(2) })).messages).toBe(2)
})

test('a failed agent keeps its card and is never counted as done', async () => {
  // 60 columns leave room for three cards: the two finished agents give way, the failed one stays
  const l = layout(scene({ columns: 60, agents: [agent(1, 'failed'), agent(2, 'done'), agent(3, 'done'), agent(4), agent(5)] }))
  expect(l.cards.map(c => c.id)).toEqual(['a1', 'a4', 'a5'])
  expect(l.pill).toBe('✓ 2 done')
  expect(l.fits).toBe(true)
})

test('a failed agent left without a card sends the pane to the text tree', async () => {
  const l = layout(scene({ columns: 60, agents: [agent(1, 'failed'), agent(2), agent(3), agent(4)] }))
  expect(l.fits).toBe(false)
  expect(l.pill).toBe('+1 more agent')
})
