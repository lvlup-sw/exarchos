# AGENTS.md

## Project Overview

Remit verifies a coding agent’s implementation against a design. The local CLI prepares a versioned capsule and settles claims against Git evidence. The plugin connects the CLI to the coding app. Preserve the Remit command and persisted identifiers for existing workflows.

For changes to product visuals, use the root DESIGN.md in the source checkout and apply its review checklist.

## Tech Stack

- **Languages:** TypeScript (strict mode, ESM), Bash, Markdown (structured with YAML frontmatter)
- **Runtime:** Node.js >= 20, Bun (bundler)
- **Testing:** Vitest `*.test.ts` and bash `*.test.sh`, all under `tests/` in one tier per kind — never beside their subject. Tiers: `acceptance`, `architecture`, `benchmarks`, `core`, `e2e`, `evals`, `helpers`, `integration`, `migration`, `outcome`, `process`, `scripts`, `smoke`, `support`, `unit`
- **Request contract:** the linked MCP SDK transport and `zod`
- **Build:** `tsc` for type checking, `bun build` for bundling the CLI
- **Tools:** Claude Code CLI, GitHub CLI (`gh`) for PRs

## Code Organization

Six directories carry the repository's structure. Each holds a `README.md`
stating what belongs in it and — more usefully — what does not.

| Directory | Purpose |
|-----------|---------|
| `src/` | The shipped product. Arranged as the published layer architecture: storage, event store, projections, workflow, contract + dispatch, verbs, lifecycle, adapters, runtime. |
| `content/` | Authored skills, commands and rules, grouped by domain (`design/`, `delivery/`, `review/`, `synthesis/`, `continuity/`, `governance/`, `remediation/`, `harness/`, `_shared/`). The source of truth. |
| `rendered/` | Generated per-runtime projections of `content/`. Never hand-edited; `npm run render:guard` re-renders and diffs. |
| `tests/` | The single test tree, one tier per kind. |
| `tools/` | Repo automation that never ships: `audit/` (gates and censuses), `release/` (build and publish), `conformance/` (contract censuses), plus lint rules and migrations. |
| `docs/` | `system-design.html` and a README. The planning history — designs, plans, specs, guides, ADRs, RCAs — lives in the `lvlup-sw/docs` repository; `npm run docs:mount` brings it back locally. |

The top-level `binding/` directory contains the generated CLI orientation block. `manifest.json` is the package manifest the installer reads.

## CLI Architecture

The CLI sends validated requests through the linked transport to the dispatch core inside its own process. Stable action IDs remain in historical records.

`src/registry/` declares actions. The CLI verb tree, `describe` schemas, and the compiled contract are projections of those declarations. Define new actions there.

## Security Considerations

- No secrets stored in the repository
- Configuration templates use environment variables
- Remit opens no network listener
- Workflow state persists to a local SQLite event store (local filesystem only)

## Known Tech Debt

- `docs/` holds a large body of design and plan documents, many superseded — the
  relocation of that prose out of this repository is planned but not done.
- The dead-code allowlist sits at its budget: findings must be resolved rather
  than absorbed.

## Scan Preferences

- **Focus areas:** security vulnerabilities, code quality, outdated patterns, dead code
- **Ignore patterns:** `node_modules/`, `.git/`, `dist/`, `coverage/`, `rendered/` (generated), `.worktrees/`, `.serena/`, `.terraform/`, `*.tfstate*`, `*.local.json`
- **Severity threshold:** report Medium and above
- **Special files:** `*.md` under `content/` is structured content, not prose documentation — treat frontmatter as configuration

## Pull requests

When you create or update a pull request, follow `.agents/skills/write-pr/SKILL.md`.
Use only the five headings in `.github/PULL_REQUEST_TEMPLATE.md`.
Write the body in Simple English.
Keep the body short.
