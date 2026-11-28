# What an agent costs to start

Every agent starts with a context before it reads a single line of its brief: the system prompt, the tool definitions, the list of skills, the instruction files. With several agents in parallel that start cost is paid once per agent, so it decides whether a swarm is worth it.

## Method

Each probe was started once from the same session, with the prompt "Reply with the single word ok", on Haiku 5.5. The figure is the agent's total token use for that one answer, as Claude Code reports it. The session was a heavily configured one: 8 MCP servers, about 150 tools and more than 1,300 skills installed.

Measured on 2026-11-28 with Claude Code 2.1.332.

## Figures

| Agent definition | Tokens to answer "ok" |
|---|---|
| The built-in general-purpose agent | 43,263 |
| A plugin agent with no `tools` list (it gets every tool) | 42,849 |
| `tools: Read, Grep, Glob` | 14,223 |
| `tools: Read, Grep, Glob, Edit, Write, Bash` | 14,056 |
| `tools: Read, Grep, Glob` and `omitClaudeMd: true` | 10,425 |

## What it shows

- An explicit `tools` list cuts the start cost by two thirds. Without it an agent carries the definition of every tool of the session, MCP servers included, and the list of every skill.
- Which built-in tools are listed hardly matters: six tools cost the same as three.
- Leaving out the instruction files saves about 3,800 tokens more in this setup. The swarm's agents keep them: an agent that edits a repository has to follow that repository's rules.

## The rule

Every agent of the plugin lists its tools explicitly and carries no skill and no MCP server. `node scripts/check-agents.mjs` fails when a definition has no `tools` list.

Your own figures depend on what your session loads. The fewer MCP servers and skills you have, the smaller the gap between the first two rows and the others.
