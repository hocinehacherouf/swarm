// Checks that the agent definitions still carry the routing defaults the README documents.
import { readFileSync } from 'node:fs'

const WANT = {
  scout: { model: 'haiku', effort: 'medium' },
  builder: { model: 'sonnet', effort: 'medium' },
  expert: { model: 'opus', effort: 'medium' },
  reviewer: { model: 'opus', effort: 'medium' },
  orchestrator: { model: 'opus', effort: 'medium' },
}
const EDITING = ['Edit', 'Write', 'NotebookEdit']

const frontmatter = name => {
  const text = readFileSync(new URL(`../plugin/agents/${name}.md`, import.meta.url), 'utf8')
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!block) throw new Error(`${name}: no frontmatter`)
  return Object.fromEntries(block[1].split('\n').map(line => {
    const at = line.indexOf(':')
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()]
  }))
}

const problems = []
for (const [name, want] of Object.entries(WANT)) {
  let fm
  try {
    fm = frontmatter(name)
  } catch (error) {
    problems.push(error.message)
    continue
  }
  if (fm.name !== name) problems.push(`${name}: name is "${fm.name}"`)
  if (fm.model !== want.model) problems.push(`${name}: model is "${fm.model}", expected "${want.model}"`)
  if (fm.effort !== want.effort) problems.push(`${name}: effort is "${fm.effort}", expected "${want.effort}"`)
  if (!fm.tools) problems.push(`${name}: no explicit tools list (an agent without one starts with every tool and a heavy context)`)
  const tools = (fm.tools ?? '').split(',').map(tool => tool.trim())
  if (name === 'reviewer' && tools.some(tool => EDITING.includes(tool))) problems.push('reviewer: must not hold an editing tool')
  if (name === 'orchestrator' && !tools.some(tool => tool.startsWith('Agent'))) problems.push('orchestrator: needs the Agent tool')
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`${Object.keys(WANT).length} agent definitions match the routing defaults`)
