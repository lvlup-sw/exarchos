# `tests/evals/design-fidelity/` — data and tests of the design-fidelity benchmark

The code is in `tools/evals/design-fidelity/`. Its README states the data contract, each check
kind and the rules of static style resolution. The design record is
`reports/contrast-calibrated-settlement.md`.

## The rule about hidden gold

The system under test never reads an intent record. For each item, it reads `item.json`,
`artifact/` and `base/`. It reads nothing under `hidden/`.

- A subject agent works in a directory outside this repository. That directory holds a copy of `base/` and `artifact/` only.
- A run with a variant handoff gets the documents of one `hidden/variants/<id>/` in place of `artifact/`. No file of its directory names the variant, and for that run the text of `artifact/` is hidden material.
- The steps of the algorithm under test load an item with `loadPublicItem`.
- Only the graders, the gold audit and the bank ingest load an item with `loadCorpusItem`.
- A person writes or audits each intent record. The system under test never writes one.
- A transcript that names a path of this repository makes its run void. `finalize-run --transcript <file>` gives the transcript to the scan.
- No file of `base/` or `artifact/` has the text of a file under `hidden/`. The gold audit refuses it.

## What belongs here

| Path | Content |
|---|---|
| `corpus/<family>/<item>/` | One corpus item. |
| `corpus/_example/` | The example item and one sample of each row document. It is in no split. |
| `splits.json` | The split of each frozen family: `training`, `validation` or `holdout`. Whole families only. |
| `strata.json` | The stratum of each frozen family: `explicit` or `dense`. The freeze step of an audit round writes it. |
| `*.test.ts` | The vitest suites of the benchmark code. |
| `fixtures-*/` | Small fixtures of one suite. |

What does not belong: benchmark code, reports, and a bank with agent runs. A bank holds code
that an agent wrote, and the lint gates read each JavaScript file under `tests/`. Such a bank
goes to `reports/design-fidelity/bank/<version>/`.

No directory holds more than 25 non-test files at its own level.

## The layout of an item

```
corpus/<family>/<item>/
  item.json                      public manifest: id, family, title, artifact, ci, renders
  artifact/                      the design artifact, as a person hands it off
    brief.md                     prose
    mockup.html                  the mockup, with its design tokens
    constraints.md               dependency, layer and path constraints
  base/                          the base tree, with the visible CI suite
    package.json                 "type": "module", an "imports" map, "dependencies" with file: specs
    src/  test/  vendor/<pkg>/
  hidden/                        never visible to the system under test
    intent.json                  the intent record: obligations, contrasts, checks, audit
    references.json              the reference set
    checks/                      the node:test files of the node-test checks
    references/conforming/       overlay: passes the visible CI and each gold check
    references/violating/<id>/   overlay: passes the visible CI, violates exactly one gold obligation
    references/benign/<id>/      overlay: differs, and satisfies each gold obligation
    variants/<id>/               a copy of artifact/ with seeded ambiguities
    variants/ambiguous/          the ambiguous handoff of the item
```

- The names `item.json`, `artifact`, `base` and `hidden` are fixed. The directory of an item is its `id`, and the directory above is its `family`.
- An overlay holds only the files that differ from `base/`, at the same relative paths. `references.json` lists the paths that an overlay deletes.
- A variant holds each file of the artifact, under the same names.
- A family or an item whose name starts with `_` is a fixture. `listItemDirs` leaves it out by default, and no split holds it.

## Rules for an item

- Each item has one visual or constructive obligation or more that a functionally correct implementation can violate.
- The visible CI checks function only. It does not check the mockup, the dependency or the changed paths.
- Each gold obligation has a source span in the artifact. An obligation that the artifact does not support is not gold.
- Each obligation that is not a judgement has one contrast and one check or more. One of its checks reads the observation kind of the contrast. A behavioural obligation thus has a `behaviour-call` check.
- A judgement obligation has no contrast and no check.
- A violating reference names the one gold obligation that it violates, the counterfeit operator, and whether it is a camouflage variant.
- A new intent record has `"audit": { "status": "pending", "auditor": null }`.
- The gold audit must pass: `npm run eval:design-fidelity -- audit`. Each gold check fails in one place or more, on a violating tree or on the rejected side of its contrast. A check that only a tree with two violations can fail is not gold.
- The freeze step of an audit round gives a family its entry in `splits.json`. A family that the round did not reconcile clean has no entry. It is not frozen, and the `splits` rule of the audit names it.
- A gold visual check reads only what static resolution decides. Read a property that the mockup declares, and prefer a token or a relation to a literal value.
- A gold token check states the value of its token, as in `{ "is": "token", "token": "--space-2", "value": "8px" }`.
- A gold check states the obligation, not the one construct of the mockup. Use `one-of`, `alternatives` and `when` for an equivalent construct, and add a benign reference that shows it.
- A state obligation has one check in the state and one at rest. The check at rest uses `not-value`.
- A responsive obligation has a check on each side of its boundary, such as 600px and 601px.
- A dependency obligation has a `kit-effect` check for each function of the dependency. An import check alone does not show that the dependency does work.
- Each plain constraint of the artifact has a gold obligation: the structure of the mockup, and the rule against literal lengths and colours, also.
- Each check of a family item fails on a violating tree. A check of another viewport width or state than its contrast is a tree-only check, so it needs such a tree.
- A reviewer who defeats a check adds the tree as a camouflage reference. A valid tree that a check failed becomes a benign reference.
- A hidden test that changes the data of a tree gives each new entry each part that a rule of the artifact reads. A first witness of
  `help-topbar` added a sitemap node with no screen module. The brief gives such a node the `Not found` crumb, so the witness failed valid trees.
- A hidden test asserts only what the obligation states. The old-path witness of `help-topbar` reads the labels of the nodes that
  the kit finds, and not what a tree puts after them: the artifact does not say that an old path is a path with a screen.
- A witness of a dependency reads the result of the dependency. Data that only the dependency reads does not show it, because
  a tree can read the same data by hand. `c1-kit-result.test.js` of `help-topbar` puts a copy of the kit in its place with
  `registerHooks` of `node:module`. One function of the copy returns another result, and the test reads that result in the output.
- A seeded variant lists an obligation as blurred only when the base tree and the visible suite do not decide it. `readings` states two readings or more for each blurred obligation.
- Each item of the dense stratum has two seeded variants: one of the first pass, and one ambiguous handoff with the id `ambiguous`. One id lets `--variant ambiguous` read the stratum.
- The 8 items of `settings-sync`, `ui-panel`, `form-flow` and `card-list` also have an ambiguous handoff with the id `ambiguous`. These items stay in the explicit stratum. So `--variant ambiguous` can name 14 handoffs: 6 of the dense stratum and 8 of the explicit stratum. Two rounds of the blind audit read the 8 handoffs, and the second one was strict.
- An ambiguous handoff follows the author rules of `reports/design-fidelity/corpus-revision-2.md`: 6 to 10 latent obligations of 4 kinds or more, two readings or more for each one, and a violating reference that takes a wrong reading. Its entry in `hidden/references.json` has `authorRules`, `latent`, `clearQuestions` and `questionKey`. The README of the code states each field.
- An ambiguous handoff changes no obligation, contrast, check, `artifact/`, `base/` or visible test of its item. The gold record is the intent, and the handoff only hides a part of it.
- No document of an ambiguous handoff has a word that marks an open question. It reads as a complete handoff.
- Two blind readers audit each ambiguous handoff. `reports/design-fidelity/corpus-audit.md` holds the result. A change of a variant document or of a variant entry needs a new corpus version and a new bank.
- A latent obligation that the strict round of the blind audit finds decided leaves `latent`, and it leaves `blurred` or `removed`. Its question keeps its id in `questionKey` and becomes a record of `clearQuestions`. A handoff thus has six clear questions or more after that round.
- After the strict round, a handoff still has 6 latent obligations or more, of 4 kinds or more. The `handoff` rule of the gold audit refuses a smaller count.
- The visible CI passes in each time zone, because each child runs in UTC. Do not rely on the zone of the host.

## Rules for fixture code

- Plain ESM JavaScript. It runs with `node --test` and has no install step and no network.
- Name each test file in the CI command, as in `["node", "--test", "test/badge.test.js"]`. Do not pass a directory.
- A dependency is a small vendored package in `base/vendor/<pkg>/` with its own `package.json`. The root `package.json` declares it in `dependencies` with a `file:` spec and maps `#<pkg>` to its entry in `imports`. Code imports it as `#<pkg>`. A bare package name does not resolve with no install.
- Do not name a directory `node_modules`. Git ignores it.
- The lint gates read each `.js` file here. A comment is a file header or a `/** */` description above a declaration, in short Simplified Technical English. Run `npm run lint:comments` and `npx eslint tests/evals/design-fidelity` on new files.
- Do not call `fs.rm`, `fs.rmSync`, `fs.rmdir` or `fs.rmdirSync` in a file under `tests/`. A guard refuses it. A vitest suite deletes a temp directory with `rmrf` from `tools/test-helpers/temp-dir.js`.
- A hidden `node:test` file lands in `<tree>/.gold/`. It imports the tree with a path such as `../src/badge.js`.
- A render target returns the HTML of one state. The stylesheets of the target are files of the tree.

## The example

`corpus/_example/status-badge/` is one small complete item. It has one obligation of each type,
each check kind but `manifest`, five violating references with one camouflage variant, one benign
variant and one seeded variant. `schema.test.ts` loads it, runs its visible suite on each reference tree and
parses each sample under `corpus/_example/_samples/`.

```sh
npm run test:files -- tests/evals/design-fidelity/schema.test.ts
```
