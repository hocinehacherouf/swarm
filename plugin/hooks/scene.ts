import type { AgentInfo } from 'claude-code'
import type { AgentView, DemoEvent, Log, LogEntry, MessageView, ModelKey, Scene, SceneInput } from '../types'

const MAX_CARDS = 6
const MAX_LOG = 50
const MAX_MESSAGES = 5

export function modelKey(id: string | undefined): ModelKey {
  const found = (['opus', 'sonnet', 'haiku', 'fable'] as const).find(k => String(id ?? '').includes(k))
  return found ?? 'other'
}

/** "claude-opus-5-5" gives "opus 5.5"; an id that does not follow the pattern is shown as it is. */
export function modelLabel(id: string | undefined): string {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|\[|$)/.exec(String(id ?? ''))
  return m ? m[1] + ' ' + m[2] + (m[3] ? '.' + m[3] : '') : String(id ?? '?')
}

/** One line of at most `max` characters: whitespace collapsed, cut with an ellipsis. */
export function oneLine(text: string, max: number): string {
  const t = String(text).replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  return max < 1 ? '' : t.slice(0, max - 1) + '…'
}

/** "#12 Export endpoint" gives ref "#12"; anything else keeps its text and gets the running number. */
export function parseTitle(description: string, fallback: number): { ref: string; title: string } {
  const m = /^(#\d+)\s+(\S[\s\S]*)$/.exec(description.trim())
  return m ? { ref: m[1]!, title: m[2]! } : { ref: '#' + fallback, title: description }
}

const firstLine = (text: string | undefined) => String(text ?? '').split('\n').map(l => l.trim()).find(Boolean) ?? ''

export function toAgentView(info: AgentInfo, order: number): AgentView {
  const state = info.status === 'completed' ? 'done' : info.status === 'failed' || info.status === 'killed' ? 'failed' : 'running'
  const role = info.type.replace(/^[^:]*:/, '')
  const label = firstLine(info.label)
  const activity = label && label !== info.description.trim() ? (state === 'running' ? '▶ ' : '') + label : info.status
  const fill = info.contextWindowSize ? Math.min(1, Math.round((info.tokenCount / info.contextWindowSize) * 10) / 10) : 0
  return {
    id: info.id,
    ref: parseTitle(info.description, order).ref,
    title: info.description,
    role,
    model: modelKey(info.model),
    sub: [role, info.model ? modelLabel(info.model) : null, info.effort === undefined ? null : String(info.effort)].filter(Boolean).join(' · '),
    activity: oneLine(activity, 60),
    fill,
    state,
  }
}

/** Callers must assign the result at once, after any await, so that overlapping messages all land. */
export function addMessage(log: Log, entry: LogEntry): Log {
  return [...log, entry].slice(-MAX_LOG)
}

export function buildScene(input: SceneInput): Scene {
  const orderOf = (id: string) => input.order.get(id) ?? Number.MAX_SAFE_INTEGER
  const views = [...input.agents]
    .sort((a, b) => orderOf(a.id) - orderOf(b.id) || a.startTime - b.startTime)
    .map((a, i) => toAgentView(a, input.order.get(a.id) ?? i + 1))
  const finished = views.filter(v => v.state === 'done')
  // the most recent finished agents are the last ones in spawn order
  const keep = new Set(finished.slice(Math.max(0, finished.length - Math.max(0, MAX_CARDS - (views.length - finished.length)))).map(v => v.id))
  const agents = views.filter(v => v.state !== 'done' || keep.has(v.id))

  const byId = new Map(views.map(v => [v.id, v]))
  const label = (id: string): { name: string; model: ModelKey } => {
    if (id === 'orch') return { name: 'orch', model: modelKey(input.model) }
    const v = byId.get(id)
    return v ? { name: v.ref, model: v.model } : { name: '#' + (input.order.get(id) ?? '?'), model: 'other' }
  }
  const messages: MessageView[] = input.log.slice(-MAX_MESSAGES).map(e => {
    const from = label(e.from)
    const to = label(e.to)
    return { time: e.time, from: from.name, fromModel: from.model, to: to.name, toModel: to.model, text: oneLine(e.text, 120) }
  })

  const tokens = Math.round(input.agents.reduce((n, a) => n + a.tokenCount, 0) / 10000) * 10
  return {
    columns: input.columns,
    rows: input.rows,
    cell: input.cell,
    summary: input.agents.length + (input.agents.length === 1 ? ' agent' : ' agents') + ' · ' + tokens + 'k tokens',
    orchestrator: {
      model: modelKey(input.model),
      sub: modelLabel(input.model) + (input.effort ? ' · ' + input.effort : ''),
    },
    agents,
    done: finished.length - keep.size,
    messages,
    hot: input.hot,
    flow: input.flow,
    notice: input.notice,
  }
}

// The /swarm demo script: [tick, event], ten ticks a second.
const DEMO: [number, DemoEvent][] = [
  [5, { kind: 'spawn', id: 'demo-1', description: '#12 README typos', role: 'scout', model: 'claude-haiku-5-5', effort: 'medium', brief: 'Fix the typos in the README' }],
  [15, { kind: 'progress', id: 'demo-1', label: 'Reading README.md', tokens: 12000 }],
  [25, { kind: 'spawn', id: 'demo-2', description: '#14 Export endpoint', role: 'builder', model: 'claude-sonnet-5-5', effort: 'medium', brief: 'Add a CSV export endpoint' }],
  [35, { kind: 'progress', id: 'demo-1', label: 'Fixing 4 typos', tokens: 30000 }],
  [45, { kind: 'spawn', id: 'demo-3', description: '#15 Schema migration', role: 'expert', model: 'claude-opus-5-5', effort: 'high', brief: 'Migrate the orders schema without downtime' }],
  [60, { kind: 'progress', id: 'demo-2', label: 'Writing the export route', tokens: 40000 }],
  [80, { kind: 'progress', id: 'demo-3', label: 'Reading the migration history', tokens: 50000 }],
  [100, { kind: 'report', id: 'demo-1', text: 'done: 4 typos fixed in README.md' }],
  [120, { kind: 'progress', id: 'demo-2', label: 'Running the tests', tokens: 80000 }],
  [140, { kind: 'progress', id: 'demo-3', label: 'Writing the migration', tokens: 90000 }],
  [150, { kind: 'report', id: 'demo-2', text: 'done: tests green, branch ready' }],
  [200, { kind: 'report', id: 'demo-3', text: 'done: migration ready, 3 tables' }],
]

/** The events due at exactly this tick (ten a second, counted from 0); none otherwise. */
export function demoEvents(tick: number): DemoEvent[] {
  return DEMO.filter(([at]) => at === tick).map(([, e]) => e)
}
