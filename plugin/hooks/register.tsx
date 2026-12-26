import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type { Hot, Log, Scene } from '../types'
import { drawBottom, drawLinks, drawTop } from './draw'
import { REFUSED, publishes } from './guard'
import { FRAMES, LINK_ROWS, TOP_ROWS, layout } from './layout'
import { findConverter, toPng, workDir } from './render'
import { addMessage, buildScene, demoEvents, firstLine } from './scene'
import { textTree } from './tree'

const PANE = 'swarm'
const BACKGROUND = '#0f1117'
const TICK_MS = 100
// A cell's height over its width. The API gives a pane no cell size in pixels, so it is a setting;
// 2.25 is a cell of 8 by 18 pixels. A wrong value shows as a gap between the links and the cards.
export const DEFAULTS = { flow: 5, cell: 2.25 }

const NO_PICTURES = 'The graph needs a terminal that draws pictures.'
const NO_CONVERTER = 'No picture converter found: install rsvg-convert and restart the session to see the graph.'
const TOO_SMALL = 'The pane is too small for the graph.'
const FAILED = 'The picture converter failed.'

type Shown =
  | { kind: 'none' }
  | { kind: 'tree'; lines: string[] }
  | { kind: 'graph'; columns: number; rows: number; top: string; bottom: string; links: string[]; alt: string }

export type Command =
  | { kind: 'open' }
  | { kind: 'demo' }
  | { kind: 'flow'; value: number }
  | { kind: 'cell'; value: number }
  | { kind: 'bad'; text: string }

const USAGE = 'Usage: /swarm, /swarm demo, /swarm flow <0-10>, /swarm cell <ratio between 1.5 and 3>.'

export function parseCommand(args: string): Command {
  const [word = '', value = ''] = args.trim().split(/\s+/)
  if (word === '') return { kind: 'open' }
  if (word === 'demo') return { kind: 'demo' }
  const n = Number(value)
  if (word === 'flow' && value !== '' && Number.isFinite(n)) return { kind: 'flow', value: Math.max(0, Math.min(10, Math.round(n))) }
  if (word === 'cell' && value !== '' && Number.isFinite(n)) return { kind: 'cell', value: Math.max(1.5, Math.min(3, n)) }
  return { kind: 'bad', text: USAGE }
}

const order = new Map<string, number>() // agent id -> spawn order
const names = new Map<string, string>() // an agent's name -> its id, for messages sent to it by name
const demo = new Map<string, AgentInfo>()
let log: Log = []
let hot: Hot = {}
let settings = { ...DEFAULTS }
let effort: string | undefined
let size = { columns: 0, rows: 0 }
let canDraw = false
let shown: Shown = { kind: 'none' }
let last = { top: '', bottom: '', links: '' } // the drawings the pictures in memory were made from
let pictures: { top: string; bottom: string; links: string[] } = { top: '', bottom: '', links: [] }
let failed = '' // the drawings the converter last failed on: not tried again until they change
let busy = false, again = false, dirty = false, started = false, opened = false, mounted = false, running = false
let ticks = 0, frame = 0, burst = 0, demoAt = -1
let timer: { cancel: () => void } | undefined

function number(id: string): number {
  if (!order.has(id)) order.set(id, Math.max(0, ...order.values()) + 1)
  return order.get(id) ?? 0
}

function isOver(agent: AgentInfo): boolean {
  return agent.status === 'completed' || agent.status === 'failed' || agent.status === 'killed'
}

async function stamp($: EngineInterface): Promise<string> {
  const now = new Date(await $.clock.now())
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
}

async function message($: EngineInterface, from: string, to: string, text: string, link: string, way: 'down' | 'up'): Promise<void> {
  const time = await stamp($) // read the clock before touching the log: messages overlap
  log = addMessage(log, { time, from, to, text })
  hot = { ...hot, [link]: way }
  dirty = true
}

function showTree($: EngineInterface, scene: Scene): void {
  const lines = textTree(scene)
  mounted = false
  if (shown.kind === 'tree' && shown.lines.join('\n') === lines.join('\n')) return
  shown = { kind: 'tree', lines }
  $.ui.invalidate('ui.render')
}

async function refresh($: EngineInterface): Promise<void> {
  if (busy) { again = true; return }
  if (!size.columns) return
  busy = true
  try {
    const [listed, model] = await Promise.all([$.agent.list(), $.session.model()])
    const agents = [...listed, ...demo.values()]
    for (const agent of agents) {
      number(agent.id)
      if (agent.name) names.set(agent.name, agent.id)
    }
    running = agents.some(agent => !isOver(agent))
    const input = { columns: size.columns, rows: size.rows, cell: settings.cell, flow: settings.flow > 0, model, effort, agents, order, log, hot }
    const scene = buildScene({ ...input, notice: null })
    const l = layout(scene)
    const converter = canDraw ? await findConverter($) : null
    const why = !canDraw ? NO_PICTURES : !converter ? NO_CONVERTER : !l.fits ? TOO_SMALL : null
    if (why || !converter) return showTree($, buildScene({ ...input, notice: why }))

    const top = drawTop(scene, l), bottom = drawBottom(scene, l)
    const frames = Array.from({ length: FRAMES }, (_, i) => drawLinks(scene, l, i / FRAMES))
    const links = frames.join('')
    if (failed === top + bottom + links) return
    const todo: Record<string, string> = {}
    if (top !== last.top) todo.top = top
    if (bottom !== last.bottom) todo.bottom = bottom
    if (links !== last.links) frames.forEach((svg, i) => { todo['links-' + i] = svg })
    if (Object.keys(todo).length > 0) {
      try {
        const made = await toPng($, converter, await workDir($), todo)
        pictures = {
          top: made.top ?? pictures.top,
          bottom: made.bottom ?? pictures.bottom,
          links: links !== last.links ? frames.map((_, i) => made['links-' + i] ?? '') : pictures.links,
        }
      } catch {
        failed = top + bottom + links
        last = { top: '', bottom: '', links: '' }
        return showTree($, buildScene({ ...input, notice: FAILED }))
      }
      // a message is on its way: play its comet once, from the first frame
      if (links !== last.links && Object.keys(hot).length > 0) { burst = FRAMES; frame = 0 }
      last = { top, bottom, links }
      failed = ''
    } else if (shown.kind === 'graph' && shown.columns === size.columns && shown.rows === size.rows) {
      return
    }
    shown = { kind: 'graph', columns: size.columns, rows: size.rows, ...pictures, alt: textTree(scene).join('\n') }
    $.ui.invalidate('ui.render')
  } finally {
    busy = false
    if (again) { again = false; dirty = true }
  }
}

function send($: EngineInterface): void {
  const png = shown.kind === 'graph' ? shown.links[frame] : undefined
  if (!png) return
  void $.ui.blit({ requestId: PANE, key: 'links', source: { png } }).then(taken => { if (taken?.deny) mounted = false }, () => { mounted = false })
}

function playDemo($: EngineInterface): void {
  const at = ticks - demoAt
  for (const event of demoEvents(at)) {
    if (event.kind === 'spawn') {
      demo.set(event.id, {
        id: event.id, description: event.description, type: 'swarm:' + event.role, status: 'running', kind: 'local_agent',
        taskStatus: 'running', label: event.description, startTime: 0, cwd: '', model: event.model, effort: event.effort,
        contextWindowSize: 200_000, tokenCount: 14_000, tokenSamples: [], hasRow: false,
      } as AgentInfo)
      void message($, 'orch', event.id, event.brief, event.id, 'down').catch(() => {})
    } else {
      const agent = demo.get(event.id)
      if (!agent) continue
      if (event.kind === 'progress') {
        demo.set(event.id, { ...agent, label: event.label, tokenCount: event.tokens })
        dirty = true
      } else {
        demo.set(event.id, { ...agent, status: 'completed', taskStatus: 'completed', label: firstLine(event.text) })
        void message($, event.id, 'orch', firstLine(event.text), event.id, 'up').catch(() => {})
      }
    }
  }
  if (at > 260) {
    // the simulated agents leave with their messages and their numbers
    demoAt = -1
    for (const id of demo.keys()) order.delete(id)
    demo.clear()
    log = log.filter(entry => !entry.from.startsWith('demo-') && !entry.to.startsWith('demo-'))
    dirty = true
  }
}

// Ten ticks a second: the demo's script, the state check, a message's comet, then the slow flow.
function tick($: EngineInterface): void {
  ticks += 1
  if (demoAt >= 0) playDemo($)
  if (dirty || ticks % 30 === 0) {
    dirty = false
    void refresh($).catch(() => {})
  }
  if (!mounted || busy || shown.kind !== 'graph') return
  if (burst > 0) {
    frame = FRAMES - burst
    burst -= 1
    send($)
    if (burst === 0) { hot = {}; dirty = true }
    return
  }
  if (!settings.flow || !running || ticks % Math.max(1, Math.round(10 / settings.flow)) !== 0) return
  frame = (frame + 1) % FRAMES
  send($)
}

async function load($: EngineInterface): Promise<void> {
  const [flow, cell] = await Promise.all([$.store.get('flow'), $.store.get('cell')])
  settings = {
    flow: typeof flow === 'number' ? flow : DEFAULTS.flow,
    cell: typeof cell === 'number' ? cell : DEFAULTS.cell,
  }
  dirty = true
}

function start($: EngineInterface): void {
  if (started) return
  started = true
  void load($).catch(() => {})
  timer = $.clock.every(TICK_MS, () => { tick($) })
}

// A closed pane costs nothing: no timer, no state check, no converter.
function stop(): void {
  timer?.cancel()
  timer = undefined
  started = false
  mounted = false
}

async function open($: EngineInterface): Promise<void> {
  start($)
  await $.ui.open({ id: PANE, title: 'swarm', backgroundColor: BACKGROUND })
  // set once it is open: a pane that could not open is tried again at the next agent
  opened = true
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'swarm', description: 'The swarm pane: /swarm, /swarm demo, /swarm flow <0-10>, /swarm cell <ratio>' })
    return next(e)
  })

  on('command.run', { command: 'swarm' }, async ($, e) => {
    const command = parseCommand(e.args)
    if (command.kind === 'bad') return { text: command.text }
    await open($)
    if (command.kind === 'demo') {
      demo.clear()
      log = log.filter(entry => !entry.from.startsWith('demo-') && !entry.to.startsWith('demo-'))
      demoAt = ticks
      dirty = true
      return { text: 'swarm: playing a simulated run. No tokens are spent.' }
    }
    if (command.kind === 'flow') {
      settings = { ...settings, flow: command.value }
      await $.store.set('flow', command.value)
      dirty = true
      return { text: command.value === 0 ? 'swarm: the links only move when a message is sent.' : 'swarm: the links move ' + command.value + ' times a second.' }
    }
    if (command.kind === 'cell') {
      settings = { ...settings, cell: command.value }
      await $.store.set('cell', command.value)
      dirty = true
      return { text: 'swarm: cell ratio set to ' + command.value + '.' }
    }
    return { text: 'swarm: pane opened.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const spawned = await next(e)
    // never let the pane's bookkeeping fail a spawn
    try {
      if (spawned?.agentId) {
        number(spawned.agentId)
        if (!opened && e.subagentType.startsWith('swarm:')) void open($).catch(() => {})
        void message($, e.parentAgentId ?? 'orch', spawned.agentId, firstLine(e.prompt) || e.description, spawned.agentId, 'down').catch(() => {})
      }
    } catch {}
    return spawned
  }).catch(($, e, next) => next(e))

  on('agent.report', async ($, e, next) => {
    try {
      void message($, e.agentId, e.parentAgentId ?? 'orch', firstLine(e.text) || e.status, e.agentId, 'up').catch(() => {})
    } catch {}
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.close', ($, e, next) => {
    if (e.id === PANE) stop()
    return next(e)
  }).catch(($, e, next) => next(e))

  // A finished agent resumed with a message: the only sign is the main loop's own SendMessage call.
  on('tool.call', { tool: 'SendMessage' }, async ($, e, next) => {
    try {
      const named = typeof e.to === 'string' ? e.to : ''
      const to = order.has(named) ? named : names.get(named)
      if (to && e.agentId === undefined) void message($, 'orch', to, firstLine(typeof e.message === 'string' ? e.message : ''), to, 'down').catch(() => {})
    } catch {}
    return next(e)
  }).catch(($, e, next) => next(e))

  // The main session keeps its right to push: the orchestrator does it when the owner asks.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (e.agentId === undefined || !publishes(e.command)) return next(e)
    const agent = (await $.agent.list()).find(one => one.id === e.agentId)
    return agent && !agent.type.startsWith('swarm:') ? next(e) : { deny: REFUSED }
  }).catch(($, e, next) => next.called ? next(e) : { deny: REFUSED })

  // The main loop's effort is on its model requests and nowhere else: read it, change nothing.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && e.effort !== undefined && String(e.effort) !== effort) {
      effort = String(e.effort)
      dirty = true
    }
    return yield* next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => {
    start($)
    const columns = Math.max(20, Math.min(255, e.props?.bodyColumns ?? 60))
    const rows = Math.max(8, Math.min(255, e.props?.scroll?.bodyRows ?? 30))
    // only the terminal's table of elements has pictures
    const can = e.surface === 'terminal'
    if (columns !== size.columns || rows !== size.rows || can !== canDraw) {
      size = { columns, rows }
      canDraw = can
      dirty = true
    }
    if (e.surface !== 'terminal' || shown.kind !== 'graph') {
      const { Box, Text } = $.ui.resolve(e)
      if (shown.kind !== 'tree') return <Text dimColor>swarm</Text>
      return <Box flexDirection="column">{shown.lines.map(line => <Text>{line}</Text>)}</Box>
    }
    const { Box, Image } = $.ui.resolve(e)
    mounted = true
    return (
      <Box flexDirection="column">
        <Image key="top" source={{ png: shown.top }} columns={shown.columns} rows={TOP_ROWS} alt={shown.alt} />
        <Image key="links" source={{ png: shown.links[frame % FRAMES] ?? '' }} columns={shown.columns} rows={LINK_ROWS} alt=" " />
        <Image key="bottom" source={{ png: shown.bottom }} columns={shown.columns} rows={shown.rows - TOP_ROWS - LINK_ROWS} alt=" " />
      </Box>
    )
  })
}
