# swarm

A Claude Code plugin that turns one session into an orchestrator of ticket-working agents. You hand it tickets. It gives each one to the cheapest agent that can do it and runs them in parallel, each in its own worktree. A live pane beside the chat shows who does what, on which model, and the messages that pass between them.

Nothing is pushed unless you ask. The orchestrator shows its plan and waits for your go before it starts any agent.

This is an early version. Each agent and the pane have been run on small repositories; expect rough edges on a first real batch of tickets, and please report them.

## Requirements

- Claude Code 2.1.332 or later. The mod API is early access: it can change between Claude Code releases, and the pane may need a fix after an update.
- A terminal that draws pictures, for the graph: kitty, Ghostty, iTerm2 3.5 or later, WezTerm. In any other terminal the pane shows a text tree instead.
- On Linux, `rsvg-convert` (package `librsvg2-bin` on Debian and Ubuntu). macOS uses its built-in `sips`. Without a converter the pane shows the text tree; after installing one, restart the session.

## Install

```
/plugin marketplace add hocinehacherouf/swarm
/plugin install swarm@swarm
```

Or in one step:

```
/plugin install swarm --marketplace hocinehacherouf/swarm
```

## Use it

Start the session as the orchestrator, from the repository you want to work on:

```
claude --agent swarm:orchestrator
```

It waits. It never picks a ticket by itself. Give it one or several: an issue number, a URL or plain text. It rates each ticket, shows one plan line per ticket with the reason, and waits for your go. You can correct a line first ("#14 on opus", "leave #15"). Say "auto" to skip the wait for the rest of the session.

Agents that edit work in their own worktree, on their own branch, and commit locally. A reviewer checks the work of a builder or an expert. When a ticket is ready, the orchestrator gives you the branch, a summary and the reviewer's answer, or "not reviewed" for a scout's change. You push.

You can add a ticket while others run. At most 5 agents run at once; the rest wait.

### Keep it running

The orchestrator is a normal session. Leave it open in a terminal tab, or run it in the background:

```
claude --bg --agent swarm:orchestrator
claude agents          # list background sessions
claude attach <id>     # open one, to see the pane
```

To hand it a ticket from another session, use Claude Code's cross-session messaging. It keeps a ledger of tickets in `.swarm/ledger.md`, a folder git never sees, so it can carry on after `/clear` or a restart.

## Routing

| Ticket | Agent | Model and effort |
|---|---|---|
| Search, read, summarise; a mechanical change that is fully described | scout | Haiku, medium |
| A clear, bounded, low-risk feature | builder | Sonnet, medium |
| A clear ticket where checking matters (a bug in existing code, likely edge cases) | builder | Sonnet, high |
| A vague, cross-cutting or to-be-designed ticket | expert | Opus, medium |
| Hard and risky (a migration, security, data) | expert | Opus, high |
| Reviewing a builder's or an expert's work | reviewer | Opus, medium |
| The orchestrator itself | | Opus, medium |

After a failure it proposes one retry on the next row down, as a new plan line, then it asks you. xhigh, max and Fable are only used when you ask. The choice is a judgment by the orchestrator and can be wrong: that is why the plan is shown first. Change the orchestrator's own model with `/model` and `/effort`, between batches.

## Commands

- `/swarm` opens the pane.
- `/swarm demo` plays a simulated run. It spends no tokens.
- `/swarm flow <0-10>` sets how many times a second the links move. 0 keeps only the message animation.
- `/swarm cell <ratio>` sets the height of a terminal cell over its width (default 2.25). Change it if you see gaps between the pictures.

For a hard limit on parallel agents, set `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=5` before you start. The orchestrator also keeps to 5 by itself.

## What it costs

Every agent lists its tools, so it starts with a small context: about 14,000 tokens in a session where a default agent starts at 43,000. The method and the figures are in [docs/agent-start-cost.md](docs/agent-start-cost.md).

Measured on a toy repository with Claude Code 2.1.332, as total tokens per agent:

| Step | Tokens |
|---|---|
| The orchestrator plans five tickets and waits for the go | 17,000 |
| A scout explores and reports | 18,000 to 27,000 |
| A builder fixes a small bug, test first | 19,000 |
| An expert fixes a harder bug and explains its design | 23,000 |
| A reviewer checks a branch | 19,000 |

These are floors: a real ticket in a real codebase costs more. Your own start cost depends on how many tools, MCP servers and skills your session loads.

## What the mod does on your machine

- It draws the pane from the agents of the current session and the messages the orchestrator sends them.
- It builds SVG drawings and turns them into pictures with `sips` (macOS) or `rsvg-convert` (Linux). The only processes it starts are that converter, through `/bin/sh`, and `which` to find it.
- It writes its drawings to a work folder of its own: the system's temporary folder, or a per-user folder where the temporary one is shared by every user. It keeps two settings (`flow` and `cell`) in the plugin's store.
- It refuses `git push` and most `gh` commands when a swarm agent runs them; your own session is not affected. It reads the command's text, so it stops mistakes and simple injections, not a determined script. For a hard barrier, start the session without GitHub credentials.
- It makes no network call, declares no host and has no runtime dependency.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports go through [SECURITY.md](SECURITY.md). The project is released under the [MIT License](LICENSE).
