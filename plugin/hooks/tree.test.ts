import { test, expect } from 'claude-code/testing'
import { cut, textTree } from './tree'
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

test('the tree lists the orchestrator, one line an agent, then the last messages', async () => {
  const lines = textTree(scene({
    summary: '3 agents · 130k tokens',
    agents: [agent(12, 'running', '#12 Export endpoint'), agent(14, 'done', '#14 Schema v3'), agent(15, 'failed', '#15 README typos')],
    messages: messages(8),
  }))
  expect(lines[0]).toContain('3 agents')
  expect(lines[1]).toContain('Orchestrator')
  const rows = lines.filter(l => l.includes('builder'))
  expect(rows).toHaveLength(3)
  expect(rows[0]).toContain('#12 Export endpoint')
  expect(rows[0]).toContain('sonnet 5.5')
  expect(rows[0]).toContain('medium')
  expect(rows[0]).toContain('running')
  expect(rows[1]).toContain('done')
  expect(rows[2]).toContain('failed')
  expect(lines).toContain('Messages')
  expect(lines.filter(l => l.includes('→'))).toHaveLength(5)
  expect(lines[lines.length - 1]).toContain('message 7')
  for (const l of lines) expect(Array.from(l).length).toBeLessThanOrEqual(80)
})

test('an agent whose title lacks its reference still shows the reference', async () => {
  const lines = textTree(scene({ agents: [{ ...agent(3), title: 'fix the thing' }] }))
  expect(lines.some(l => l.includes('#3 fix the thing'))).toBe(true)
})

test('an empty scene waits for tickets and a notice comes first', async () => {
  const lines = textTree(scene({ notice: 'no converter found: install librsvg' }))
  expect(lines[1]).toBe('no converter found: install librsvg')
  expect(lines.some(l => l.includes('waiting for tickets…'))).toBe(true)
  expect(textTree(scene()).some(l => l.includes('Messages'))).toBe(false)
})

test('the done count is listed', async () => {
  expect(textTree(scene({ agents: [agent(1)], done: 2 }))).toContain('  ✓ 2 done')
})

test('long or multi-line text stays on one line of 80 characters at most', async () => {
  const long = 'word '.repeat(100) + '\n' + 'x'
  const lines = textTree(scene({
    agents: [agent(1, 'running', long)],
    messages: [{ time: '10:00', from: 'orch', fromModel: 'opus', to: '#1', toModel: 'sonnet', text: long }],
  }))
  for (const l of lines) {
    expect(Array.from(l).length).toBeLessThanOrEqual(80)
    expect(l).not.toContain('\n')
  }
  expect(lines.some(l => l.endsWith('…'))).toBe(true)
  expect(lines.some(l => l.includes('running'))).toBe(true)
})

test('cut collapses blanks and control characters and counts characters, not code units', async () => {
  expect(cut('a\n b\t\x01c', 20)).toBe('a b c')
  expect(cut('abcdef', 4)).toBe('abc…')
  expect(cut('😀😀😀😀', 3)).toBe('😀😀…')
})

test('no line lets a control character through, short or long', async () => {
  const lines = textTree(scene({ notice: 'bad\x1b[31mnotice', agents: [{ id: 'a', ref: '#1', title: '#1 T', role: 'x', model: 'other', sub: 'ro\x07le', activity: '', fill: 0, state: 'running' }] }))
  for (const line of lines) expect(/[\x00-\x1f\x7f-\x9f]/.test(line), line).toBe(false)
})
