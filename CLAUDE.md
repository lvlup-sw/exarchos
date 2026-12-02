# CLAUDE.md

Remit is a local design verifier for coding agents. It ships as one CLI binary. `remit prepare` compiles an approved typed plan into an immutable capsule. The harness does the work with no Remit call. `remit settle` judges the result against the capsule and records a receipt. This guide covers development of Remit itself.

## Build & Test

```bash
npm run build          # tsc + bun → dist/ (the remit binaries and the release verifier)
npm run test:run       # the `unit` project ONLY — not the whole root suite
npm run test:integration   # every root project but `process`
npm run test:files -- <files>   # only these test files, each in its own vitest project (refuses with no file)
npx vitest run         # every root project (unit + core + process + outcome + acceptance + conformance)
npm run test:outcome   # the CLI outcome tests, through the compiled binary
npm run test:conformance   # just the extracted conformance suite (tools/conformance/)
npm run typecheck      # tsc --noEmit, root, tools/conformance and tests
npm run build:skills   # render content/ → rendered/
npm run render:guard   # CI: fails if rendered/ drifts from content/
npm run ci:pr:static -- --base origin/main --dry-run   # plan the Buildkite PR lane (also ci:pr:tests)
```

The `process` tier runs the `remit` binary on PATH. To test the working tree, build it and put
`dist/bin/remit-<os>-<arch>` on PATH as `remit`. The PR lane does this for you.

**PR validation** runs on Buildkite when a maintainer posts `/bk`. The lane is
`tools/ci/pr-lane.mjs` + `tools/ci/pr-lane.json`. It selects tests by diff and never collects
coverage. Buildkite is the only check on a change to `main`: no workflow runs on a push to
`main`. The full suite and the coverage ratchet run in `release.yml` on a release tag, and in
`ci.yml` only when a maintainer dispatches it. A new `ci.yml` step fails
`tests/scripts/pr-lane-parity.test.ts` until `pr-lane.json` maps it to a lane step or gives a
reason. `npm run measure:tree-ratio` prints the `src/`, `tests/` and `tools/` line counts and the
test-to-source ratio that a size report compares. A stacked PR must be in a GitHub stack (`gh stack link`)
before `/bk` admits it. A merge to `main` needs Buildkite and one approval, which a repository
admin gives with an `/approve` comment.

## Tooling

Global tooling (rtk/sem/weave/serena, context7/exa research) is covered by USER-CONTEXT — not repeated here. Remit-specific notes:

- **Dogfood Remit itself.** Drive non-trivial features through `remit prepare` and `remit settle`.
  `remit inspect`, `remit receipt`, `remit find` and `remit export` read the results.
  `remit describe` returns the schema of each verb.
- For serena symbol tools, call `activate_project` with project `remit` first (it errors otherwise).

## Architecture

Orientation only. Each of the six top-level directories has a `README.md`
saying what belongs in it and what does not, and the layer model is asserted
from the live tree by `tools/audit/layer-map.json` +
`tests/architecture/layer-map.test.ts` — read those rather than a prose copy
that nothing compares against the tree.

The accumulated designs, plans, guides and RCAs now live in the `lvlup-sw/docs`
repository; `npm run docs:mount` symlinks them back into `docs/` if you want
them locally.

- **Semantic workflow plane** — `prepare` compiles one immutable capsule per workflow, the
  harness executes it with zero Remit calls, and `settle` judges the evidence. Before planning or
  changing prepare/settle, stages, gates, events, knowledge binding, runtime adapters or the
  roadmap trackers, read `.remit/knowledge/semantic-plane.context.yaml`. It holds the design, the
  dated decisions, the design-vs-built drift, re-checkable facts and the issue map. Update it in
  the same PR as any leg or decision.
- **Verbs** — `prepare`, `settle`, `read_prepared_capsule` (alias `capsule`), `inspect`, `find`,
  `receipt`, `export`, `doctor`, `onboard`, `feedback` and `describe`, plus the store-free
  `verify-receipt`. Each is declared once in `src/registry/`. The CLI flags, `describe` and the
  release contract digest are projections of those declarations. The CLI calls the dispatch core
  in the same process. There is no MCP server.
- **Stages** — a fixed table keyed by workflow type, track and synthesis policy gives each stage
  path (`src/workflow/stages/`). Settle walks the pinned path by index or by rework.
- **Installer** — `tools/release/get-remit.{sh,ps1}` download the single-file binary from GitHub
  Releases. The plugin packaging (`.claude-plugin/`, `.codex-plugin/`) carries skills and commands
  and registers no MCP server.
- **Content layers** — Author skills, commands and rules as structured Markdown under
  `content/<domain>/`. The build puts the shared skill catalog and host integration artifacts in
  `rendered/`.
- **Skill catalog** (`src/install/build-skills/`) — `npm run build:skills` copies each shared
  `SKILL.md` and its referenced files into `rendered/skills/standard/`. The runtime declarations
  select install paths and optional command aliases. `npm run render:guard` checks generated files
  for drift.
- **Toolchain resolution** — `src/config/toolchains.ts` is the single source of truth for toolchain
  *identity*; consumers (`test-runtime-resolver.ts`, `static-analysis.ts`) hold no
  independent marker/command lists. `resolveTestRuntime` is a synchronous, per-field **layered
  resolver**: override > `.remit.yml` direct > user `toolchains:` > task-runner > built-in
  registry > unresolved. The resolver's own header states the layer order.
- **State** — one SQLite store per state directory (`~/.remit/state` or `WORKFLOW_STATE_DIR`).
  Its DDL is `src/storage/sqlite/schema.ts`, version 9, with no migration: any other stamp is
  refused with the removal message. Each event row carries a `row_hash` chain. The store is the
  only record of whether a workflow exists; check it with `inspect` → `_meta.workflowExists`.
  Capsules and bundles live in the content-addressed run-bundle store beside it, bytes first and
  then the ledger row that pins them. A read never compiles a capsule again to fill a miss.

## Safety

- **NEVER:** `rm -rf /`, `rm -rf ~`, `rm -rf .` in home/root, `rm` with unset vars (`$UNSET_VAR/*`).
- **ALWAYS:** use specific paths, `ls` before deleting, avoid `-f` unless needed, verify `-r`
  targets. When uncertain, preview with `echo rm …` or ask.

## Conventions

- **All tests live in `tests/`** — never beside their subject. Pick the tier by what the
  test *is*, then let the tier decide its runtime policy: `acceptance`, `architecture`,
  `benchmarks`, `core`, `e2e`, `evals`, `helpers`, `integration`, `migration`, `outcome`,
  `process`, `scripts`, `smoke`, `support`, `unit`. Vitest
  (`import { describe, it, expect, vi } from 'vitest'`); shell suites are `*.test.sh`.
  Tier → vitest project is declared in `tests/architecture/test-tree-contract.test.ts`, which
  fails if a tier is collected by no project or by two.
- **Strict TypeScript** — no `any`; use `unknown` + type guards. (ESM / NodeNext / Node ≥20 per `package.json` + `tsconfig.json`.)
  New `as` casts count against the budget in `tests/unit/tsconfig-strictness.test.ts`; prefer a zod parse or a type guard.
- **One version of everything** — no migration, import, compatibility shim or reserved stub.
  `tests/architecture/lean-vocabulary-census.test.ts` fails if `src/` names `legacy`, `retired`,
  `migrat`, `RESERVED(`, MCP or a composite tool name. Every `src/` module needs a production
  importer (`tools/audit/gates/check-module-intent.mjs`).
- **Content is source-of-truth at `content/`** — edit there, run `npm run build:skills`, commit
  both the source and the regenerated `rendered/` tree. Direct edits under `rendered/**` fail
  `render:guard`.
- **Skill frontmatter** — `name` (kebab-case), `description` (≤1,024 chars), `metadata`.
- **Reference files** (`content/<domain>/skills/<name>/references/*.md`) MUST NOT carry YAML
  frontmatter — frontmatter is reserved for entry points (`SKILL.md`, commands, rules).
- **No directory holds more than 25 non-test files at its own level** — exemptions exist but each
  names a reason and pins its count (`tests/architecture/locality.test.ts`).
- **Comments are a file header or a `/** */` description, nowhere else** — a description sits
  directly above a module-level declaration, a member, a module-level literal element, or a
  `describe`/`it`/`test` call. No comments inside function or test bodies, no trailing comments,
  no section banners. Put the reason in the description, or delete the comment.
- **Headers and descriptions are short and in Simplified Technical English** — write them with the
  `simple-english` skill (`.agents/skills/simple-english/`, mirrored in `.claude/skills/`) in
  pragmatic mode: at most 25 words per sentence and six sentences per paragraph, no semicolons, no
  `should`/`would`/`may`/`might`/`could`, no contractions, no `has been`, no `e.g.`/`i.e.`/`etc.`,
  no filler words. A file header holds at most 15 lines of text, and a description at most 10.
- **Comments name no planning ordinal** — no `DR-<n>`, `task <n>`, `INV-<n>`, `wave <n>`, or
  `docs/specs/…` path. State the constraint in words; the policy and its rationale are in
  `.remit/comment-policy.json`. `npm run lint:comments` enforces all three rules. Existing
  violations sit in `tools/audit/comment-quality/baseline.tsv`, which only shrinks: an edited
  comment must pass.
- **Pinned counts are regenerated, not hand-edited** — the verb set has one checked-in pin,
  `tools/audit/registered-actions-snapshot.json`. A new verb moves only that file. Regenerate it
  with `npx tsx tools/audit/registered-actions-denominator.ts`.
  `tests/acceptance/action-contract-projections.test.ts` compares it with `src/registry/`.

## Workflow Dispatch

- Dispatch parallel sub-agents from the correct feature/phase branch, **never from `main`** — verify
  base-branch topology before launching waves.
- Run merge commands only from the **main worktree** (not a sub-agent worktree).
- Insert explicit checkpoints every ~10 tasks or before any phase transition.

## Design Philosophy

- New feature designs follow **agent-first CLI patterns (Aspire-inspired)** — not config-file-centric
  or human-first designs.
- Validate every design against the invariants catalog (`.remit/invariants.md`), Aspire, and
  roadmap conventions before presenting.

## Local Repro & Verification

- Before claiming local repro needs new seeding/test accounts, check for existing demo admin
  credentials and wired databases (e.g., Turso).
- For browser automation, default to `playwright-cli` — don't reach for the Chrome extension first.

## Pull requests

When you create or update a pull request, follow `.claude/skills/write-pr/SKILL.md`.
Use only the five headings in `.github/PULL_REQUEST_TEMPLATE.md`.
Write the body in Simple English.
Keep the body short.
