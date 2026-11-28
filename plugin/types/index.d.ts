import type { AgentInfo } from 'claude-code'

/** Which family a model belongs to; it picks the colour. */
export type ModelKey = 'opus' | 'sonnet' | 'haiku' | 'fable' | 'other'

/** One agent as its card shows it. */
export type AgentView = {
  id: string
  /** The ticket reference, "#12": the agent's label in the list of messages. */
  ref: string
  /** The card's title: the description the orchestrator gave, "#12 Export endpoint". */
  title: string
  /** scout, builder, expert, reviewer, or any other agent type. */
  role: string
  model: ModelKey
  /** "builder · sonnet 5.5 · medium" */
  sub: string
  /** The agent's latest progress line, or its status. */
  activity: string
  /** How full its context is, 0 to 1, rounded to one decimal. */
  fill: number
  state: 'running' | 'done' | 'failed'
}

/** One line of the list of messages. `from` and `to` are labels: "orch" or a ticket reference. */
export type MessageView = {
  time: string
  from: string
  fromModel: ModelKey
  to: string
  toModel: ModelKey
  text: string
}

/** Which links a message is travelling on, by agent id: down to the agent, or up to the orchestrator. */
export type Hot = Record<string, 'down' | 'up'>

/** Everything the pane draws, for one size of the pane. */
export type Scene = {
  /** The pane's body, in cells. */
  columns: number
  rows: number
  /** A cell's height over its width. */
  cell: number
  /** "3 agents · 130k tokens" */
  summary: string
  orchestrator: { model: ModelKey; sub: string }
  /** The agents that get a card, in spawn order. */
  agents: AgentView[]
  /** How many finished agents were left out of `agents`. */
  done: number
  messages: MessageView[]
  hot: Hot
  /** Whether dots drift along the links of running agents. */
  flow: boolean
  /** One line shown above a text tree, saying why there is no picture; null when there is one. */
  notice: string | null
}

/** A message as recorded: `from` and `to` are agent ids, or "orch" for the orchestrator. */
export type LogEntry = { time: string; from: string; to: string; text: string }
export type Log = LogEntry[]

export type SceneInput = {
  columns: number
  rows: number
  cell: number
  flow: boolean
  /** The main loop's model id and effort. */
  model: string
  effort: string | undefined
  agents: AgentInfo[]
  /** Spawn order by agent id, 1-based: the fallback reference of an agent whose description has none. */
  order: Map<string, number>
  log: Log
  hot: Hot
  notice: string | null
}

/** What /swarm demo plays: simulated agents, no model call. */
export type DemoEvent =
  | { kind: 'spawn'; id: string; description: string; role: string; model: string; effort: string; brief: string }
  | { kind: 'progress'; id: string; label: string; tokens: number }
  | { kind: 'report'; id: string; text: string }

/** Logical pixels: the pane is `columns * 8` wide and a row of cells is `8 * cell` high. */
export type Box = { x: number; y: number; w: number; h: number }

export type Layout = {
  width: number
  height: number
  /** The height of one row of cells. */
  row: number
  orchestrator: Box
  /** `anchor` is the x where the card's link leaves the orchestrator. */
  cards: (Box & { id: string; anchor: number })[]
  /** "✓ 4 done", "+2 more agents", or null. */
  pill: string | null
  /** How many lines of messages are drawn. */
  messages: number
  /** False when a running agent has no card: the pane then shows the text tree. */
  fits: boolean
}
