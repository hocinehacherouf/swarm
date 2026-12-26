// shortcut: reads the command's text, so a script or a respelled command gets past it; withhold the credentials when a hard barrier is needed.
const VALUE = String.raw`(?:"[^"]*"|'[^']*'|\S+)`
const OPTION = String.raw`(?:(?:-[cC]|--git-dir|--work-tree|--namespace)\s+${VALUE}|-(?![cC]\s)\S+)`
const GIT_PUSH = new RegExp(String.raw`\bgit(?:\s+${OPTION})*\s+push\b`)
const GH = /(?:^|[\s;&|("'`/])gh\s+(?:pr|issue|release|repo|api|gist|workflow|run)\b/

/** Whether a shell command would push or reach GitHub: a swarm agent does neither. */
export function publishes(command: string): boolean {
  const line = command.replace(/\\\n/g, ' ')
  return GIT_PUSH.test(line) || GH.test(line)
}

export const REFUSED = 'swarm: an agent never pushes and never calls gh; the owner does it after the hand-over. Finish the ticket locally and hand back. If the words are only text, such as a commit message, write them another way.'
