import { expect, test } from 'claude-code/testing'

import { LINK_ROWS, TOP_ROWS } from './layout'
import { DEFAULTS, parseCommand } from './register'
import { firstLine } from './scene'

const PANE = {
  plugin: 'swarm',
  component: 'Pane',
  requestId: 'swarm',
  props: {
    title: 'swarm',
    isFocused: false,
    bodyColumns: 120,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 50 },
    view: {},
  },
} as const

// A real one-pixel PNG: the surface checks the header of what it is given.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

type Seen = { runs: string[][]; stored: Record<string, unknown>; periods: (() => void)[] }

// Each hook here stands for the engine beneath the plugin.
function engine(on: any, has: { converter: boolean; clock?: boolean }, seen: Seen) {
  if (has.clock !== false) on('clock.now', () => ({ value: 0 }))
  // A hand-wound clock: a period of the mod's timer ends when the test says so.
  on('clock.every', () => new Promise(resolve => { seen.periods.push(() => resolve({ value: undefined })) }))
  on('agent.list', () => ({ value: [] }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.id', () => ({ value: 'test-session' }))
  on('session.machine', () => ({ value: { sysname: has.converter ? 'Darwin' : 'Linux', release: '', machine: '' } }))
  on('env.get', () => ({ value: '/tmp' }))
  on('fs.exists', () => ({ value: has.converter }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.read', () => ({ value: { base64: PNG } }))
  on('process.run', (_: unknown, e: any) => {
    seen.runs.push([...e.argv])
    return { value: { exitCode: has.converter ? 0 : 1, stdout: '', stderr: '' } }
  })
  on('store.get', (_: unknown, e: any) => ({ value: seen.stored[e.key] }))
  on('store.set', (_: unknown, e: any) => {
    seen.stored[e.key] = e.value
    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'swarm' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
}

// The tests give an event only the fields the mod reads.
const part = (fields: object) => fields as never

const fresh = (): Seen => ({ runs: [], stored: {}, periods: [] })

// The engine asks for the next period from a task of its own, so the test waits on the host's timer.
const pause = () => new Promise<void>(done => { (globalThis as unknown as { setTimeout: (fn: () => void, ms: number) => void }).setTimeout(done, 0) })

// Lets the mod's timer fire n times, with room after each for what the tick started.
async function ticks(seen: Seen, n: number): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    for (let turn = 0; turn < 50 && seen.periods.length === 0; turn += 1) await pause()
    const period = seen.periods.shift()
    if (!period) throw new Error('the mod asked for no timer period')
    period()
    await pause()
  }
}

test('parseCommand reads the arguments of /swarm', () => {
  expect(parseCommand('')).toEqual({ kind: 'open' })
  expect(parseCommand('  demo ')).toEqual({ kind: 'demo' })
  expect(parseCommand('flow 0')).toEqual({ kind: 'flow', value: 0 })
  expect(parseCommand('flow 99')).toEqual({ kind: 'flow', value: 10 })
  expect(parseCommand('flow 2.6')).toEqual({ kind: 'flow', value: 3 })
  expect(parseCommand('cell 2.2')).toEqual({ kind: 'cell', value: 2.2 })
  expect(parseCommand('cell 9')).toEqual({ kind: 'cell', value: 3 })
  expect(parseCommand('cell abc').kind).toBe('bad')
  expect(parseCommand('flow').kind).toBe('bad')
  expect(parseCommand('zoom 2').kind).toBe('bad')
})

test('firstLine is the first line that says something', () => {
  expect(firstLine('\n\n  done: 4 files fixed  \nBranch: x')).toBe('done: 4 files fixed')
  expect(firstLine('')).toBe('')
  expect(firstLine(undefined)).toBe('')
})

test('the defaults are the documented ones', () => {
  expect(DEFAULTS).toEqual({ flow: 5, cell: 2.25 })
})

test('a terminal with a converter gets three pictures that fill the pane', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: true }, seen)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ticks(seen, 4)

  const images = await ui.findAll({ type: 'Image' })
  expect(images).toHaveLength(3)
  const rows = images.map(image => Number((image as any).props?.rows ?? (image as any).rows))
  expect(rows[0]).toBe(TOP_ROWS)
  expect(rows[1]).toBe(LINK_ROWS)
  expect(rows.reduce((sum, n) => sum + n, 0)).toBe(50)
  // one converter process for the first drawing, whatever the number of pictures
  expect(seen.runs.filter(argv => argv[0] === '/bin/sh')).toHaveLength(1)
  await ui.unmount()
})

test('without a converter the pane is a text tree that says what is missing', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: false }, seen)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ticks(seen, 40)

  expect(await ui.findAll({ type: 'Image' })).toHaveLength(0)
  expect(await ui.find({ text: /rsvg-convert/ })).toBeDefined()
  expect(await ui.find({ text: /Orchestrator · opus 5\.5/ })).toBeDefined()
  expect(await ui.find({ text: /waiting for tickets/ })).toBeDefined()
  // the converter is looked for once, not at every check
  expect(seen.runs.filter(argv => argv[0] === 'which')).toHaveLength(1)
  await ui.unmount()
})

test('desktop, VS Code and mobile get the text tree', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: true }, seen)

  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ticks(seen, 4)
    expect(await ui.findAll({ type: 'Image' }), surface).toHaveLength(0)
    expect(await ui.find({ text: /terminal that draws pictures/ }), surface).toBeDefined()
    await ui.unmount()
  }
})

test('a start and a hand-back each become a message', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: false }, seen)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'agent-1' }))
  on('agent.report', (_: unknown, e: any) => ({ text: e.text }))

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await $.agent.spawn(part({ prompt: 'Implement the export endpoint.\n\nTicket: ...', description: '#12 Export endpoint', subagentType: 'swarm:builder' }))
  await $.agent.report(part({ agentId: 'agent-1', subagentType: 'swarm:builder', status: 'completed', text: 'done: 4 files fixed\nBranch: swarm/12-export' }))
  await ticks(seen, 6)

  expect(await ui.find({ text: /orch → #1\s+Implement the export endpoint\./ })).toBeDefined()
  expect(await ui.find({ text: /#1 → orch\s+done: 4 files fixed/ })).toBeDefined()
  await ui.unmount()
})

test('a spawn is never lost to the pane', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: false, clock: false }, seen)
  on('clock.now', () => { throw new Error('no clock') })
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-2' }))

  const spawned = await $.agent.spawn(part({ prompt: 'x', description: '#3 Typos', subagentType: 'swarm:scout' }))
  expect(spawned.agentId).toBe('agent-2')
})

test('/swarm stores its settings and answers in English', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: false }, seen)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(part({ command: 'swarm', args: 'flow 99' }))).text).toMatch(/10 times a second/)
  expect(seen.stored.flow).toBe(10)
  expect((await $.command.run(part({ command: 'swarm', args: 'flow 0' }))).text).toMatch(/only move when a message is sent/)
  expect(seen.stored.flow).toBe(0)
  await $.command.run(part({ command: 'swarm', args: 'cell 2.2' }))
  expect(seen.stored.cell).toBe(2.2)
  expect((await $.command.run(part({ command: 'swarm', args: 'cell abc' }))).text).toMatch(/^Usage/)
  expect(seen.stored.cell).toBe(2.2)
})

test('/swarm demo plays simulated agents', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: false }, seen)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await $.command.run(part({ command: 'swarm', args: 'demo' }))).text).toMatch(/No tokens are spent/)
  await ticks(seen, 60)

  expect(await ui.find({ text: /#12 README typos/ })).toBeDefined()
  expect(await ui.find({ text: /#15 Schema migration/ })).toBeDefined()
  await ui.unmount()
})

test('a resize is drawn at the new size', async ($, on) => {
  const seen = fresh()
  engine(on, { converter: true }, seen)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ticks(seen, 4)
  await ui.redraw({ ...PANE.props, bodyColumns: 90, scroll: { offset: 0, bodyRows: 40 } })
  await ticks(seen, 4)

  const images = await ui.findAll({ type: 'Image' })
  const rows = images.map(image => Number((image as any).props?.rows ?? (image as any).rows))
  expect(rows.reduce((sum, n) => sum + n, 0)).toBe(40)
  await ui.unmount()
})
