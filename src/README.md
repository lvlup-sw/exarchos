# `src/` — the shipped product

Everything that runs on a user's machine. If it is not in the published
binary, it does not belong here.

Remit is one CLI binary with plain verbs: `prepare`, `settle`, `capsule`,
`inspect`, `find`, `receipt`, `export`, `doctor`, `onboard`, `feedback`,
`describe` and the store-free `verify-receipt`. The CLI calls the dispatch core
in the same process. There is no MCP server and no wire protocol.

The tree expresses the published layer architecture: storage, the event store,
projections, workflow primitives, the contract and dispatch core, the verbs,
lifecycle bodies, the CLI adapter, and the cooperative-agent runtime.
`tools/audit/layer-map.json` maps every directory here onto that architecture,
and `tests/architecture/layer-map.test.ts` reads the live tree rather than the
map, so a directory the map cannot see fails the build.

## What belongs here

- Product code that ships, and that a production module imports.
  `tools/audit/gates/check-module-intent.mjs` fails a module with no production
  importer, with no allowlist.
- Declarations the product is derived from: the verb registry, the event
  schemas, the store DDL and the stage table.

## What does not

- **Tests.** They all live in `tests/`. A test beside its subject is rejected
  by `tests/architecture/test-tree-contract.test.ts`.
- **Repo automation.** Gates, build scripts, censuses and the conformance suite
  live in `tools/`. The distinction is whether it ships, not whether it is TypeScript.
- **Compatibility code.** v3 reads only v3 stores, capsules and bundles. There
  is no store upgrade, import, rename-on-read or placeholder stub.
  `tests/architecture/lean-vocabulary-census.test.ts` lists the words of the
  older shapes and fails if `src/` names one of them.
- **Generated files.** Anything rendered from `content/` belongs in
  `rendered/`. The two generated files that do live here — the embedded runtime
  table and the agent specs — are emitted by `npm run codegen:runtimes` and
  `npm run generate:agents`, and each carries a header saying so.

## Two rules worth knowing before editing

**Direction.** Layers may only import what their allowance declares, and the
allowances are the exact measured surface — so adding a cross-layer import
fails, and removing the last one of a kind also fails. See
`tools/conformance/src/censuses/layer-boundaries-seam.ts`; the rule is a
two-way ratchet on purpose, because an allowance nothing exercises is cover for
a dependency that no longer exists.

**Breadth.** No directory holds more than 25 non-test files at its own level.
`orchestrate/` once held 83, and no single commit that built it looked wrong.
Exemptions exist, but each names a reason and pins the count it was granted at.
