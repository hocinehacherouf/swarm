// Turns the pane's SVG drawings into PNG bytes with the system's own converter.
import type { EngineInterface } from 'claude-code'

export type Converter = { name: 'sips' | 'rsvg-convert'; path: string }

const NAME = /^[a-z0-9-]+$/

// Names are fixed strings chosen by the caller: refused rather than quoted.
export function checkNames(names: readonly string[]): void {
  for (const name of names) if (!NAME.test(name)) throw new Error(`bad picture name: ${name}`)
}

const SHARED = /^\/(var\/)?tmp\/?$/

// The folder of one session; the id becomes a single path segment. A temporary folder every user
// of the machine can write to is passed over for a per-user one: a name there could be taken first.
export function sessionDir(env: { tmp?: string; runtime?: string; home?: string }, sessionId: string): string {
  const own = env.tmp && !SHARED.test(env.tmp) ? env.tmp : env.runtime || (env.home ? env.home + '/.cache' : '')
  const base = (own || '/tmp').replace(/\/+$/, '')
  return `${base}/swarm-${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}`
}

export function fromWhich(ran: { exitCode: number; stdout: string } | undefined): Converter | null {
  const path = ran?.exitCode === 0 ? ran.stdout.trim().split('\n')[0] : undefined
  return path ? { name: 'rsvg-convert', path } : null
}

// One lookup per key, a miss included: a pane must not start a process again and again.
export function once<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let hit = cache.get(key)
  if (!hit) cache.set(key, (hit = make()))
  return hit
}

// Arguments, not text spliced into the script: $0 is the folder, then the converter, then the names.
// It drops the folder's old pictures, converts every name at once, and fails when one PNG is missing.
const SCRIPT = [
  'cd "$0" || exit 1',
  'kind=$1; bin=$2; shift 2',
  'rm -f -- *.png',
  'for f in *.svg; do',
  '  case " $* " in *" ${f%.svg} "*) ;; *) rm -f -- "$f" ;; esac',
  'done',
  'for n; do',
  '  if [ "$kind" = sips ]; then "$bin" -s format png "$n.svg" --out "$n.png" >/dev/null 2>&1 &',
  '  else "$bin" "$n.svg" -o "$n.png" >/dev/null 2>&1 &',
  '  fi',
  'done',
  'wait',
  'for n; do [ -s "$n.png" ] || exit 1; done',
].join('\n')

export function convertArgv(converter: Converter, dir: string, names: readonly string[]): string[] {
  checkNames(names)
  return ['/bin/sh', '-c', SCRIPT, dir, converter.name, converter.path, ...names]
}

const found = new Map<string, Promise<Converter | null>>()

async function look($: EngineInterface): Promise<Converter | null> {
  const machine = await $.session.machine()
  if (machine.sysname === 'Darwin' && (await $.fs.exists('/usr/bin/sips'))) return { name: 'sips', path: '/usr/bin/sips' }
  return fromWhich(await $.process.run(['which', 'rsvg-convert']).catch(() => undefined))
}

export async function findConverter($: EngineInterface): Promise<Converter | null> {
  return once(found, await $.session.id(), () => look($).catch(() => null))
}

export async function workDir($: EngineInterface): Promise<string> {
  const [tmp, runtime, home] = await Promise.all([$.env.get('TMPDIR'), $.env.get('XDG_RUNTIME_DIR'), $.env.get('HOME')])
  return sessionDir({ tmp, runtime, home }, await $.session.id())
}

export async function toPng(
  $: EngineInterface,
  converter: Converter,
  dir: string,
  svgs: Record<string, string>,
): Promise<Record<string, string>> {
  const names = Object.keys(svgs)
  const argv = convertArgv(converter, dir, names)
  if (names.length === 0) return {}

  await Promise.all(names.map(name => $.fs.write(`${dir}/${name}.svg`, svgs[name] ?? '')))
  const ran = await $.process.run(argv, { timeoutMs: 20_000 })
  if (ran.exitCode !== 0) throw new Error(`${converter.name} failed (exit ${ran.exitCode})`)

  const out: Record<string, string> = {}
  for (const name of names) out[name] = (await $.fs.read(`${dir}/${name}.png`, { as: 'bytes' })).base64
  return out
}
