# Contributing to swarm

Thanks for your interest. swarm is maintained by one person in their spare time, so please keep changes small and focused.

## Before you start

- **Bugs and ideas:** open an issue first, with the templates. For a larger change, wait for a reply before writing code.
- **Security issues:** never in a public issue. See [SECURITY.md](SECURITY.md).
- **Privacy:** never paste tokens, keys, private code or private ticket content into an issue or a pull request.

## Development

The rules of the project are in [AGENTS.md](AGENTS.md); they apply to human contributors too. You need Claude Code 2.1.332 or later. Try your change from a clone:

```sh
claude --plugin-dir plugin --agent swarm:orchestrator
```

Inside it, `/swarm demo` plays a simulated run without spending tokens.

Before opening a pull request, run what the CI runs:

```sh
claude plugin validate . --strict
claude plugin validate plugin --strict
claude plugin test plugin
node scripts/check-agents.mjs
```

## Pull requests

- One topic per pull request. Code, comments, commit messages and docs are in English.
- The title is one sentence that says what changes for the user ("Show who spoke each segment"). Pull requests are squash-merged: the title and description become the commit message.
- A pull request that adds a network call, a dependency or a new process says why. The mod makes none of these today.
- A pull request that needs a newer Claude Code also moves the version pinned in `.github/workflows/plugin.yml`.
- The `plugin` and `zizmor` jobs only reach the hosts in their Harden-Runner `allowed-endpoints`. If a change needs a new host, the job fails: the StepSecurity insights link in the Harden-Runner step's log shows the blocked call, and the pull request adds that host to the job's list.
- Do not change the version: the maintainer does it when releasing.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE) and you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
