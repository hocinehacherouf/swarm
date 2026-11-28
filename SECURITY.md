# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub private vulnerability reporting](https://github.com/hocinehacherouf/swarm/security/advisories/new), not in a public issue.

Include the swarm version (in `plugin/.claude-plugin/plugin.json`), your Claude Code version (`claude --version`), your platform, and the steps to reproduce. Never attach tokens, keys or private code: use synthetic data.

swarm is maintained by one person in their spare time. You should get an answer within 7 days. A fix is released as soon as possible, and the advisory is published with the fix.

## Scope

In scope: the agent definitions, the mod (which starts an image converter and writes to a temporary folder), and the release workflow.

Out of scope: vulnerabilities in Claude Code itself, in the models, or in `sips` and `rsvg-convert`. Report those to their vendors.
