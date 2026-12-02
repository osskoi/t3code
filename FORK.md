# Personal fork

This repository is a public, personal fork of T3 Code, tailored to its owner's workflows. These rules override [AGENTS.md](AGENTS.md) wherever the two conflict.

## Stay anonymous

Nothing in this repository may reveal or reference any private repository, internal system, or customer from the owner's work. Who the owner is and who they work for is not secret, and commits use the owner's normal git identity. The rule protects the work itself. It covers everything that reaches git or GitHub: code, identifiers, comments, tests, fixtures, seed data, docs, translations, commit messages, branch names, PR and issue text, screenshots, and recordings.

Never include:

- names of private repositories, internal products, teams, colleagues, or customers
- internal ticket keys or key prefixes, URLs, hostnames, account ids, or cloud resource names
- names of private skills, agents, CLIs, scripts, or the jargon of those projects
- data from those projects or from the owner's live T3 Code database (thread titles, prompts, logs), including inside screenshots

Agents on this machine can usually see private work context: T3 Code thread history, other repositories, memory files, global skills, MCP connectors. Use it to understand what the owner needs. Never copy its names, examples, or data into this repository.

## Build it generic

Every change must work for any repository and any user. Encode the owner's workflow as configuration with neutral defaults, never as hard-coded knowledge of a project:

- Conventions such as thread-title patterns, ticket-key formats, or stage names are user settings. Examples and tests use placeholders like `ABC-123`, `build:`, or `example-repo`.
- Integrations target a public product's API in general, never one organization's setup.
- If a feature only makes sense with knowledge of a private project, it belongs in that project (a skill, a script, an MCP server), not here.

Test every change: would it make sense, and reveal nothing, to a stranger reading it on GitHub? If not, generalize it or drop it.

## Before committing or opening a PR

- Read the whole diff, commit message, and PR text for anything listed above. When unsure, ask.
- Capture screenshots and videos from seeded dev data or the `Replay (dev)` provider, never the owner's real threads.
- PRs go to this fork, not upstream: `gh pr create --repo osskoi/t3code`. Never open anything on `pingdotgg/t3code` unless explicitly asked.
