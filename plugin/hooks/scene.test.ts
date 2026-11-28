import { test, expect } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'
import type { Log } from '../types'
import { addMessage, buildScene, demoEvents, modelKey, modelLabel, oneLine, parseTitle, toAgentView } from './scene'

const agent = (id: string, over: Partial<AgentInfo> = {}): AgentInfo =>
  ({
    id,
    description: '#1 Task ' + id,
    type: 'swarm:builder',
    status: 'running',
    kind: 'local_agent',
    taskStatus: 'running',
    label: '#1 Task ' + id,
    startTime: 0,
    cwd: '/work',
    model: 'claude-sonnet-5-5',
    effort: 'medium',
    contextWindowSize: 200000,
    tokenCount: 10000,
    tokenSamples: [],
    ...over,
  }) as AgentInfo

const input = (agents: AgentInfo[], over = {}) => ({
  columns: 100,
  rows: 40,
  cell: 2,
  flow: true,
  model: 'claude-opus-5-5',
  effort: 'medium' as string | undefined,
  agents,
  order: new Map(agents.map((a, i) => [a.id, i + 1] as [string, number])),
  log: [] as Log,
  hot: {},
  notice: null,
  ...over,
})

test('parseTitle reads the ticket ref and falls back to the running number', async () => {
  expect(parseTitle('#12 Export endpoint', 3)).toEqual({ ref: '#12', title: 'Export endpoint' })
  expect(parseTitle('look at the logs', 3)).toEqual({ ref: '#3', title: 'look at the logs' })
  expect(parseTitle('api#12 Fix', 1)).toEqual({ ref: '#1', title: 'api#12 Fix' })
})

test('oneLine collapses whitespace and cuts with an ellipsis', async () => {
  expect(oneLine('a\n\nb   c', 80)).toBe('a b c')
  const cut = oneLine('x'.repeat(200), 40)
  expect(cut.length).toBe(40)
  expect(cut.endsWith('…')).toBe(true)
})

test('modelLabel and modelKey', async () => {
  expect(modelLabel('claude-sonnet-5-5')).toBe('sonnet 5.5')
  expect(modelLabel('claude-opus-5-5[1m]')).toBe('opus 5.5')
  expect(modelKey('claude-fable-5-2')).toBe('fable')
  expect(modelKey(undefined)).toBe('other')
})

test('toAgentView maps state, fill and the sub line', async () => {
  expect(toAgentView(agent('a', { status: 'completed' }), 1).state).toBe('done')
  expect(toAgentView(agent('a', { status: 'failed' }), 1).state).toBe('failed')
  expect(toAgentView(agent('a', { status: 'killed' }), 1).state).toBe('failed')
  expect(toAgentView(agent('a', { status: 'waiting' }), 1).state).toBe('running')
  expect(toAgentView(agent('a', { tokenCount: 52000 }), 1).fill).toBe(0.3)
  expect(toAgentView(agent('a', { contextWindowSize: undefined }), 1).fill).toBe(0)
  expect(toAgentView(agent('a'), 1).sub).toBe('builder · sonnet 5.5 · medium')
  expect(toAgentView(agent('a', { effort: undefined }), 1).sub).toBe('builder · sonnet 5.5')
})

test('toAgentView: activity is the progress line, or the status word', async () => {
  expect(toAgentView(agent('a', { label: '#1 Task a' }), 1).activity).toBe('running')
  expect(toAgentView(agent('a', { label: '\n Reading files\nsecond line' }), 1).activity).toBe('▶ Reading files')
  expect(toAgentView(agent('a', { label: 'Reading files', status: 'completed' }), 1).activity).toBe('Reading files')
})

test('an agent whose description has no ref keeps it as it comes, with a running number', async () => {
  const v = toAgentView(agent('a', { description: 'look at the logs', type: 'general-purpose' }), 4)
  expect(v.ref).toBe('#4')
  expect(v.title).toBe('look at the logs')
  expect(v.role).toBe('general-purpose')
})

test('buildScene keeps running agents, folds finished ones, and counts everything in the summary', async () => {
  const done = Array.from({ length: 7 }, (_, i) => agent('d' + i, { status: 'completed', tokenCount: 10000 }))
  const run = [agent('r1', { tokenCount: 30000 }), agent('r2', { tokenCount: 30000 })]
  const scene = buildScene(input([...done, ...run]))
  expect(scene.agents.map(a => a.id)).toEqual(['d3', 'd4', 'd5', 'd6', 'r1', 'r2'])
  expect(scene.done).toBe(3)
  expect(scene.summary).toBe('9 agents · 130k tokens')
})

test('buildScene keeps every running or failed agent even past six', async () => {
  const many = Array.from({ length: 7 }, (_, i) => agent('r' + i))
  const scene = buildScene(input([...many, agent('f', { status: 'failed' }), agent('d', { status: 'completed' })]))
  expect(scene.agents.length).toBe(8)
  expect(scene.done).toBe(1)
})

test('buildScene sorts by spawn order and names the orchestrator', async () => {
  const a = [agent('b'), agent('a')]
  const scene = buildScene(input(a, { order: new Map([['a', 1], ['b', 2]]) }))
  expect(scene.agents.map(x => x.id)).toEqual(['a', 'b'])
  expect(scene.orchestrator).toEqual({ model: 'opus', sub: 'opus 5.5 · medium' })
  expect(buildScene(input([], { effort: undefined })).orchestrator.sub).toBe('opus 5.5')
})

test('buildScene labels messages by ref, falls back to the order, and keeps the last five', async () => {
  const a = [agent('a', { description: '#12 Export' })]
  const log: Log = Array.from({ length: 8 }, (_, i) => ({ time: '23:0' + i, from: 'orch', to: 'a', text: 'm' + i }))
  log.push({ time: '23:09', from: 'gone', to: 'orch', text: 'bye' })
  const scene = buildScene(input(a, { log, order: new Map([['a', 1], ['gone', 7]]) }))
  expect(scene.messages.length).toBe(5)
  expect(scene.messages[3]).toMatchObject({ time: '23:07', from: 'orch', fromModel: 'opus', to: '#12', toModel: 'sonnet' })
  expect(scene.messages[4]).toMatchObject({ from: '#7', fromModel: 'other', to: 'orch', text: 'bye' })
})

test('a message with markup and newlines is one line with its characters intact', async () => {
  const log: Log = [{ time: '23:04', from: 'orch', to: 'orch', text: '<b>&\n\nline two\n' + 'x'.repeat(300) }]
  const [m] = buildScene(input([], { log })).messages
  expect(m!.text.startsWith('<b>& line two xxx')).toBe(true)
  expect(m!.text.includes('\n')).toBe(false)
  expect(m!.text.length).toBe(120)
})

test('addMessage keeps the last 50, in order', async () => {
  let log: Log = []
  for (let i = 0; i < 60; i++) log = addMessage(log, { time: '', from: 'orch', to: 'orch', text: String(i) })
  expect(log.length).toBe(50)
  expect(log.map(e => e.text)).toEqual(Array.from({ length: 50 }, (_, i) => String(i + 10)))
})

test('five overlapping messages are all kept', async () => {
  let log: Log = []
  await Promise.all(
    [0, 1, 2, 3, 4].map(async i => {
      for (let turn = 0; turn < 5 - i; turn += 1) await Promise.resolve()
      log = addMessage(log, { time: '', from: 'orch', to: 'orch', text: String(i) })
    }),
  )
  expect(log.map(e => e.text).sort()).toEqual(['0', '1', '2', '3', '4'])
})

test('demoEvents plays the script at exact ticks', async () => {
  const all = Array.from({ length: 260 }, (_, t) => demoEvents(t).map(e => [t, e] as const)).flat()
  const spawns = all.filter(([, e]) => e.kind === 'spawn')
  expect(spawns.map(([t, e]) => [t, e.id])).toEqual([[5, 'demo-1'], [25, 'demo-2'], [45, 'demo-3']])
  expect(spawns.map(([, e]) => e.kind === 'spawn' && e.description)).toEqual(['#12 README typos', '#14 Export endpoint', '#15 Schema migration'])
  const reports = all.filter(([, e]) => e.kind === 'report')
  expect(reports.map(([t]) => t)).toEqual([100, 150, 200])
  expect(reports.every(([, e]) => e.kind === 'report' && e.text.startsWith('done: '))).toBe(true)
  for (const [t, e] of all.filter(([, e]) => e.kind === 'progress')) {
    const at = spawns.find(([, s]) => s.id === e.id)![0]
    const end = reports.find(([, r]) => r.id === e.id)![0]
    expect(t > at && t < end).toBe(true)
  }
  expect(demoEvents(0)).toEqual([])
  expect(demoEvents(6)).toEqual([])
  expect(demoEvents(1000)).toEqual([])
})
