import { expect, test } from 'claude-code/testing'

import { publishes } from './guard'

const refused = [
  'git push',
  'git push -u origin swarm/12-export',
  'npm test && git push',
  'git -C /tmp/work push origin main',
  'git -C "/tmp/my work" push',
  'git -c push.default=current push',
  'git --git-dir /tmp/x/.git --no-pager push',
  'git \\\n  push',
  "sh -c 'git push'",
  '/usr/bin/git push',
  'gh pr create --fill',
  'cd x; gh issue comment 12 --body hi',
  '/opt/homebrew/bin/gh api repos/o/r/issues',
]
const allowed = [
  'git status',
  'git stash push -m wip',
  'git commit -m "Add a push button"',
  'git log --grep push',
  'git switch -c swarm/12-push',
  'npm run push-icons',
  'grep -rn weigh pr',
]

test('a command that pushes or calls gh is recognised', () => {
  for (const command of refused) expect(publishes(command), command).toBe(true)
})

test('ordinary commands pass', () => {
  for (const command of allowed) expect(publishes(command), command).toBe(false)
})

test('a long line of git options is read at once', () => {
  expect(publishes('git' + ' -c'.repeat(5000) + ' status')).toBe(false)
})

for (const [who, agentId, types, isRefused] of [
  ['a swarm agent', 'a1', [{ id: 'a1', type: 'swarm:builder' }], true],
  ['an agent the session does not list', 'a1', [], true],
  ['another plugin\'s agent', 'a1', [{ id: 'a1', type: 'general-purpose' }], false],
  ['the main session', undefined, [], false],
] as const) {
  test(who + (isRefused ? ' cannot push' : ' can push'), async ($, on) => {
    on('agent.list', () => ({ value: types }) as never)
    let ran = false
    on('tool.call', { tool: 'Bash' }, () => { ran = true; return { result: {} } as never })
    await $.tool.call({ tool: 'Bash', command: 'git push', ...(agentId ? { agentId } : {}) } as never)
    expect(ran).toBe(!isRefused)
  })
}

test('when the agents cannot be listed, the push is refused', async ($, on) => {
  on('agent.list', () => { throw new Error('no list') })
  let ran = false
  on('tool.call', { tool: 'Bash' }, () => { ran = true; return { result: {} } as never })
  await $.tool.call({ tool: 'Bash', command: 'git push', agentId: 'a1' } as never)
  expect(ran).toBe(false)
})
