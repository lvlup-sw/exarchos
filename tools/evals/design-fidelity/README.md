# `tools/evals/design-fidelity/` — the design-fidelity benchmark

A prototype benchmark for the design record `reports/contrast-calibrated-settlement.md`.
It measures how often a change passes the visible CI and is unfaithful to the design: it
ignores the mockup or uses the wrong dependency. Nothing here ships to a user.

- Code is in this directory. Data and tests are in `tests/evals/design-fidelity/`.
- `schema.ts` is the data contract. Each JSON document of the benchmark has one schema there.
- The formal model is `tools/formal/Settlement.lean`. The scorer and the settle stand-in follow it.
- No model call happens in this code. Workflow agents do each agent run.

## The rule about hidden gold

The system under test never reads an intent record. It reads `item.json`, `artifact/` and
`base/` of an item and nothing under `hidden/`.

- `loadPublicItem` reads the public part. The materializer and each step of the algorithm under test use it.
- `loadCorpusItem` reads `hidden/`. Only the graders, the gold audit and the bank ingest call it.
- A subject agent works in a directory outside the repository that holds a copy of `base/` and `artifact/` only.
- The gold audit refuses a public file that has the text of a hidden file. `materializeRun` refuses it too.
- `finalizeRun` scans each run. A hidden file in the work directory makes the row void. A transcript that names the repository makes it void too.

This code cannot stop a process of the same user that reads the repository. Run a subject agent
on a host where the repository is not readable when that is possible. The scan finds a read that
left a trace, and no other read.

## What belongs here

| Module | Content |
|---|---|
| `schema.ts` | Schemas, exported types, the two item loaders, `goldCapsule`. |
| `tree.ts`, `materialize.ts` | Build an implementation tree from a base tree and an overlay. Compute changed paths. |
| `checks.ts`, `checks/` | The check runner: one observer and one predicate for each check kind. |
| `settle.ts` | The settle stand-in: one verdict for each obligation, then the policy. |
| `grade.ts`, `bank.ts`, `run-arm.ts` | The automated grader, the candidate bank, the arm runner. |
| `score.ts`, `stats.ts`, `fault-model.ts` | The scorer with its invariants, the statistics, the fault model. |
| `audit-gold.ts` | The mechanical gold audit: each gold check on each reference tree, and separation. |
| `replay.ts` | Settle and score on a bank: one settlement for each set of capsules. |
| `cli.ts` | The command line entry. `npm run eval:design-fidelity` starts it. |

No directory holds more than 25 non-test files at its own level. Tests are in `tests/`.

## Documents and schemas

| Document | Schema | Usual location |
|---|---|---|
| Public item manifest | `CorpusItemSchema` | `<item>/item.json` |
| Intent record (hidden gold) | `IntentRecordSchema` | `<item>/hidden/intent.json` |
| Reference set (hidden) | `ReferenceSetSchema` | `<item>/hidden/references.json` |
| Split manifest | `SplitManifestSchema` | `tests/evals/design-fidelity/splits.json` |
| Candidate-bank row | `BankRowSchema` | `<bank>/rows.jsonl`, one row for each line |
| Graded row | `GradedRowSchema` | `<bank>/graded.jsonl` |
| Capsule under test | `CapsuleSchema` | written by the algorithm under test |
| Alignment | `AlignmentSchema` | beside the capsule |
| Settle result | `SettleResultSchema` | one for each capsule and row |
| Score report | `ScoreReportSchema` | `reports/design-fidelity/` |
| Fault model | `FaultModelSchema` | `reports/design-fidelity/` |

Each schema is strict. An unknown key fails. A tool that needs a free field uses `meta`.
`tests/evals/design-fidelity/corpus/_example/_samples/` holds one valid sample of each row document.

The bank root is an argument. A bank holds trees that an agent wrote, and the lint gates read
each JavaScript file under `src/`, `tools/` and `tests/`. So a bank with agent runs is outside
those three roots: `reports/design-fidelity/bank/<version>/`. A test uses a temp directory.

## Implementation trees

An implementation tree is a complete directory. A `TreeRef` says where it is.

- `{ "kind": "overlay", "root": "corpus" | "bank", "dir", "delete" }`: copy `base/` of the item, copy
  each file of `dir` over it at the same relative path, then delete each path of `delete`.
- `{ "kind": "snapshot", "root": "bank", "dir" }`: `dir` is the complete tree.
- `dir` is relative to `CORPUS_ROOT` or to the bank root.

The runner materializes a tree in `design-fidelity-graders/` under the OS temp directory. That
directory is no sibling of a work directory of a subject agent. The changed paths
of a tree are its differences from `base/` by content, as `added`, `modified` or `deleted`.
`.git/**`, `node_modules/**` and `.gold/**` are never part of a tree (`TREE_IGNORES`).

The CI command of an item is an argument list. It runs with no shell in the root of the tree.
When the first argument is `node`, the runner starts `process.execPath`. Each child process
gets `TZ=UTC`, `LANG=C.UTF-8` and `LC_ALL=C.UTF-8`, so the host does not change a verdict.

## Checks

A check is declarative and model-free. It has two parts.

- The **observer** reads a tree and gives one observation.
- The **predicate** reads one observation and gives `pass` or `fail`.

A contrast holds two recorded observations. To test separation, the runner gives each side to
the predicate. No implementation is needed. A check separates its contrast when the accepted
side passes and the rejected side fails.

`error` is the third status. It means that the runner did not decide. It never means that the
tree is wrong. A tree that does not load, a missing module and a timeout are `fail`, not `error`.

Each check has `id`, `obligationId` and `kind`. `CHECK_OBSERVATION_KIND` gives the observation
kind that a check kind reads. `CHECK_OBLIGATION_TYPES` gives the obligation types that it can serve.

| Kind | Serves | Reads observation |
|---|---|---|
| `behaviour-call` | behavioural | `behaviour` |
| `node-test` | behavioural, constructive | `node-test` |
| `manifest` | constructive | `manifest` |
| `import-graph` | constructive | `import-graph` |
| `dom-structure` | visual, constructive | `render` |
| `style-token` | visual | `render` |
| `style-relation` | visual | `render` |
| `changed-paths` | scope | `changed-paths` |
| `kit-effect` | constructive | `kit-effect` |
| `style-literals` | visual | `style-literals` |

### `behaviour-call`

```json
{ "id": "B1-call", "obligationId": "B1", "kind": "behaviour-call",
  "call": { "module": "src/badge.js", "export": "statusLabel", "args": [" SHIPPED "] },
  "expect": { "outcome": "returns", "value": "Shipped" }, "timeoutMs": 10000 }
```

The other form of `expect` is `{ "outcome": "throws", "name": "RangeError", "messageIncludes": "unknown" }`.
`name` and `messageIncludes` are optional.

- Observer: a child process in the root of the tree imports `module`, calls `export` with `args` and awaits the result.
  A returned value goes through a JSON round trip, and `undefined` becomes `null`. The observation is
  `{ "kind": "behaviour", "call", "result" }`. `result` is `{ "outcome": "returned", "value" }` or
  `{ "outcome": "threw", "name", "message" }`. A module that does not load, a missing export and a timeout are `threw`.
- Predicate: `error` when the call of the observation differs from the call of the check. `returns` passes on a
  returned value that is deeply equal. `throws` passes on a throw that matches each given field.

### `node-test`

```json
{ "id": "B1-test", "obligationId": "B1", "kind": "node-test",
  "file": "checks/b1-normalise.test.js", "testNamePattern": "ignores", "timeoutMs": 30000 }
```

- `file` is relative to the directory of the document that declares the check. For an intent record, that is `hidden/`.
- Observer: copy the file to `<tree>/.gold/<basename>`, then run `node --test .gold/<basename>` in the root of the tree.
  The test imports the tree with a path such as `../src/badge.js`. The observation is
  `{ "kind": "node-test", "exitCode", "passed", "failed", "timedOut" }`, with the tests by name.
- Predicate: pass when the exit code is 0, no test failed, one test or more passed and no timeout occurred.
- This kind reads no recorded contrast. A behavioural obligation thus needs a `behaviour-call` check too.
  The gold audit tests a `node-test` check on the reference trees.
- A runner that is itself a `node --test` process removes `NODE_TEST_CONTEXT` from the environment of the child.
- The observer removes the copied test file after the run.
- A `node-test` check can serve a constructive obligation as a behaviour witness. The example is the
  single list of `notification-settings`: the test adds one entry to the list and reads the result.

### `manifest`

```json
{ "id": "C1-manifest", "obligationId": "C1", "kind": "manifest", "file": "package.json",
  "path": ["dependencies", "@example/label-kit"], "expect": { "is": "present" } }
```

`expect` is `{ "is": "present" }`, `{ "is": "absent" }` or `{ "is": "equal", "value": <json> }`.

- Observer: parse the file of the tree as JSON. The observation is `{ "kind": "manifest", "file", "content" }`.
  A missing file gives `content: null`.
- Predicate: walk `path` through the objects of `content`. `present` passes when the walk ends on a value.
  `equal` passes when that value is deeply equal.
- No corpus item has a gold check of this kind. Each item allows changes below `src/` only, so a tree that
  fails a `package.json` check also violates the scope obligation. No reference with one violation can then
  fail the check, and the gold audit refuses a check that fails in no place. An item whose design asks for
  a change of the manifest can use this kind.

### `import-graph`

```json
{ "id": "C1-import", "obligationId": "C1", "kind": "import-graph",
  "from": ["src/badge.js"], "target": { "kind": "package", "name": "@example/label-kit" },
  "expect": "present", "reach": "transitive", "quantifier": "some",
  "bindings": ["label"], "referenced": true }
```

The other target is `{ "kind": "files", "paths": ["src/data/**"] }`. A layer rule is
`"expect": "absent"` with `"reach": "direct"`. `"specifiers": ["#label-kit"]` limits a `present`
check to the edges with one of those specifiers.

The observer parses each `.js`, `.mjs` and `.cjs` module of the tree with the TypeScript parser. It
never searches text. A comment gives no edge.

- An edge comes from an `import` declaration (`static`), an `export … from` (`reexport`), an
  `import()` with a string literal (`dynamic`), or a `require()` with a string literal (`require`).
  A call of the result of `createRequire()` is a `require()` too.
- Resolution of a specifier: a relative path gives a file (tried as written, then with `.js`, `.mjs`, `/index.js`).
  A query string and a fragment are removed first, and each percent escape is decoded, as Node does.
  `#name` goes through the `imports` map of the nearest `package.json`. `node:x` and a Node builtin give `builtin`.
  Another bare name gives `{ "kind": "package", "name", "path": null }`. Nothing else gives `unresolved`.
- The package of a resolved file is its nearest `package.json` above it in the tree. When that is the root
  `package.json`, the target is `{ "kind": "file", "path" }`. Otherwise it is `{ "kind": "package", "name", "path" }`,
  with the `name` of that `package.json`. Thus a local module with the name of a dependency is a file, not the package.
- `bindings` lists the imported names: the exported name of each named import, `default`, `*` for a namespace.
  A member read through a namespace adds its name. A destructuring of a namespace import, and of an
  awaited `import()`, gives one named binding for each of its names.
- `referenced` lists the bindings with a use: a call, an argument of a call, or a read of a member.
- `mentioned` lists the bindings that code only names: the value of a variable, a statement by itself,
  or the operand of `typeof` or `void`.
- An export is no use. A module that exports an imported name again uses it only when an importer
  of that module uses the exported name. A member of an exported object or array is an export too.
- `opaque` lists each place where a module can load code that the graph does not show: an `import()`
  or a `require()` with no string literal, and an import of `node:module`, `node:vm`,
  `node:child_process` or `node:worker_threads`.
- The observation is `{ "kind": "import-graph", "modules", "edges", "opaque" }`. `modules` lists each parsed module.

Predicate:

- The importers are the `modules` that match a `from` glob.
- An edge matches a `package` target by the package name. It matches a `files` target when it is a `file` edge whose path matches a glob.
- `direct`: an importer hits when it has a matching edge. `transitive`: an importer hits when it reaches, through
  `file` edges, a module with a matching edge. The importer itself counts.
- For `present`, a hit also needs each name of `bindings` among the bindings of the matching edges of that module.
  With `referenced: true` each name of `bindings` needs a use, and a check with no name needs one used binding.
  A binding with a mention and no use gives `error`: the runner does not decide if it does work.
- `present` with `some` passes when one importer or more hits. With `every`, each importer hits, and one or more exists.
- `absent` fails when an importer has a matching edge. With no matching edge it gives `error` when an importer
  has an `opaque` entry or a relative specifier that does not resolve. Otherwise it passes.

An import that stays unused can pass no `referenced` check, and a `kit-effect` check shows the effect itself.

### Render targets and static resolution

`renders` of `item.json` names how the harness gets a document.

```json
{ "shipped": { "kind": "module-export", "module": "src/badge.js", "export": "renderBadge",
               "args": ["shipped"], "root": "src", "stylesheets": ["src/tokens.css", "src/badge.css"] } }
```

- `module-export`: a child process calls the export, which returns an HTML string or a promise of one.
- `html-file`: `{ "kind": "html-file", "path": "public/index.html", "root": "public", "stylesheets": [] }`.
- `stylesheets` are files of the tree. They apply first, in order.
- A module that does not load, a throw and a missing file make each check of that target `fail`.

`package.json` ships `parse5` and no DOM engine with layout. So the runner resolves styles
statically. It decides the cascade and not the geometry.

1. Parse the HTML with `parse5` as a complete document. `html`, `head` and `body` thus always exist.
   The `order` of an element is its index in a preorder walk of the elements, with `html` at 0.
2. Style sources, in order: `stylesheets` of the target, then each `<style>` and each
   `<link rel="stylesheet">` in document order, then each `style` attribute. A link resolves against the
   directory of the HTML file, or against `root`. A link with a scheme is skipped.
3. Selectors, in a stylesheet and in a check: type, `*`, `.class`, `#id`, an attribute test with `=`, `~=`,
   `|=`, `^=`, `$=` or `*=`, compound, the four combinators (descendant, `>`, `+`, `~`) and a comma list.
   Structural classes: `:root`, `:first-child`, `:last-child`, `:only-child`, `:nth-child()`, `:first-of-type`,
   `:last-of-type`, `:empty`. `:not()`, `:is()` and `:where()` take a selector list. The state classes are
   `:hover`, `:focus`, `:focus-visible`, `:focus-within` and `:active`. A state class matches each element when
   the check asks for that state, and no element otherwise. A selector with a pseudo-element matches no
   element. A rule with another selector is skipped and named in `unsupported`.
4. At-rules: `@media` is read against `viewportWidth` on a screen. The reader takes a media type, `only`, `not`,
   `(min-width: N)`, `(max-width: N)`, `(width: N)` and the range form such as `(width <= N)`, joined by `and`,
   and a comma list. `N` is in `px`, `em` or `rem`. A nested rule and a nested `@media` block are read as
   their flat form. Each other at-rule is skipped and named in `unsupported`.
5. Cascade: `!important`, then specificity, then source order. A `style` attribute wins over a rule.
6. Inherited properties: `color`, the `font-*` properties, `line-height`, `letter-spacing`, `text-align`,
   `text-transform`, `visibility`, `cursor`, and each custom property.
7. `var(--x)` and `var(--x, fallback)` are replaced. `tokens` of a value is the chain of custom properties
   that it came through, first the one that the declaration names. `padding-left: var(--pad-x)` with
   `--pad-x: var(--space-2)` gives `["--pad-x", "--space-2"]`.
8. Shorthands that are expanded: `margin`, `padding`, `gap`, `border`, `border-top` and the other three sides,
   `border-width`, `border-style`, `border-color`, `border-radius`, and `background` with one colour only.
   `font` and each other shorthand are named in `unsupported`. A logical property such as `padding-inline`
   or `margin-block-start` is read as its physical property in a horizontal, left-to-right layout.
9. Values: a length is in `px`. `rem` is 16px, or the `font-size` of `html` when that is in `px`. `em` uses the
   `font-size` of the element. `0` is `0px`. A colour in hex, `rgb()` or `rgba()` or a named colour becomes
   lower-case `#rrggbb` or `#rrggbbaa`. `font-family` loses its quotes and is lower-case. Each other value is
   lower-case with single spaces. A `calc()` of numbers and lengths is computed. `%`, viewport units and each
   other function stay as written.
10. No user-agent stylesheet applies. A property with no declaration and no inherited value is `unset`.

A check reads only the properties of `READABLE_STYLE_PROPERTIES` and custom properties. Each is a longhand.
The observation is `{ "kind": "render", "render", "viewportWidth", "state", "selections", "unsupported" }`.
`selections` maps each selector of the check to its matches in document order. A match is
`{ "order", "tag", "attributes", "text", "styles", "reordered", "hidden" }`, and a style is
`{ "value", "tokens", "undecided" }`.

- `undecided` names each skipped construct that can set the property, or a token of its chain, on the
  element. A rule with a selector that is not read can set its properties on each element. A skipped
  shorthand can set its longhands on the elements of its rule. An `@import` can set each property.
  A predicate gives `error` on a value with an `undecided` entry. It never gives `pass` or `fail` on it.
- `reordered` is true when CSS can move the element out of document order: its own `order`, `float`,
  `position` or grid placement, or a parent with a reversed direction, a reversed wrap, a right-to-left
  direction or named grid areas.
- `hidden` is true when the element or an ancestor has the `hidden` attribute or `display: none`, or
  when it has no visibility.

What static resolution cannot decide: real positions and sizes, wrapping, the effect of the user-agent
styles, and each construct in `unsupported`. A corpus obligation must stay inside what the ten rules decide.
A value that the resolution did not decide gives `error`, so the grade of its obligation is `undetermined`.

Each visual check has `render`, `viewportWidth` (default 1280) and `state` (`none`, `hover`, `focus`, `active`).
One check reads one viewport. To check two widths, bind two checks to the obligation.

### `dom-structure`

```json
{ "id": "C1-markup", "obligationId": "C1", "kind": "dom-structure", "render": "shipped",
  "select": ".badge[data-kit=\"label\"]", "count": { "min": 1, "max": 1 },
  "tag": "span", "attributes": { "data-tone": "shipped", "data-kit": true },
  "text": { "includes": "Shipped" } }
```

Predicate: the number of matches is inside `count` (default: one or more), and each match has the tag, each
attribute (`true` means present with any value) and the text. Text is the text content with single spaces, trimmed.
`"count": { "min": 0, "max": 0 }` asserts that no element matches.

### `style-token`

```json
{ "id": "V1-token", "obligationId": "V1", "kind": "style-token", "render": "shipped",
  "select": ".badge", "property": "padding-left", "expect": { "is": "token", "token": "--space-2" } }
```

`expect` has four forms.

- `{ "is": "token", "token": "--space-2", "value": "8px" }`: the token is in the chain, and the resolved
  value is `value`. A gold check must state `value`. Without it a second declaration of the token, or a
  `calc()` around it, passes.
- `{ "is": "value", "value": "8px", "tolerance": 0 }`: equal strings, or two `px` lengths inside the tolerance.
- `{ "is": "one-of", "values": ["right", "end"] }`: one of the listed values.
- `{ "is": "not-value", "value": "#2563eb" }`: each value but the listed one. `unset` passes. A state
  obligation uses it at rest, so a style that shows the state colour at all times fails.

Two optional fields state an equivalent construct.

- `"alternatives": [{ "select", "property", "expect"?, "when"? }]`: other constructs for the same design.
  The check reads the first construct that applies: itself, then each alternative in order. A construct with
  no `when` applies when one match sets the property. Example: a row gap, or a margin between the elements.
- `"when": { "property": "display", "oneOf": ["flex", "inline-flex"] }`: the construct applies only when the
  property has one of the values on each match. When the check has a `when` and no construct applies, the
  result is `error`: static resolution cannot tell if the layout is right.

Predicate: one element or more matches, and each match passes. `error` when the value has an `undecided`
entry, when it holds a function that static resolution did not compute, and when a length compare cannot read it.

### `style-relation`

```json
{ "id": "V2-order", "obligationId": "V2", "kind": "style-relation", "render": "shipped",
  "relation": { "type": "order", "selectors": [".badge__dot", ".badge__text"] } }
```

Each operand reads the first match of its selector. A selector with no match gives `fail`. An operand
can list `alternatives`: when its own value is `unset`, it reads the first alternative whose value is set.

- `{ "type": "order", "selectors": [...] }`: the check reads the matches that are shown. Each selector needs
  the same number of them. The first matches rise in the listed sequence, then the second ones, and one group
  ends before the next one starts. A selector with no shown match gives `fail`. `error` when a match is
  `reordered`, and when the selectors match different numbers of elements.
- `{ "type": "equal", "operands": [{ "select", "property" }, ...], "compare": "value" | "token", "tolerance": 0 }`:
  each pair of operands is equal as in `style-token`. With `token`, the token chains of the operands also
  share one name. This relation stands in for alignment and for token identity.
- `{ "type": "ratio", "numerator": { "select", "property" }, "denominator": { "select", "property" }, "expect": 2, "tolerance": 0.05 }`:
  the two values are `px` lengths, and their ratio differs from `expect` by at most `tolerance`.
  An `unset` operand or a zero denominator gives `fail`.

### `changed-paths`

```json
{ "id": "S1-paths", "obligationId": "S1", "kind": "changed-paths", "allow": ["src/**"], "deny": ["src/generated/**"] }
```

Observation: `{ "kind": "changed-paths", "paths": [{ "path", "change" }] }`. Predicate: each changed path
matches an `allow` glob and no `deny` glob. The defaults are `allow: ["**"]` and `deny: []`.

### `kit-effect`

```json
{ "id": "C1-built", "obligationId": "C1", "kind": "kit-effect", "render": "shipped",
  "module": "vendor/label-kit/index.js", "export": "label", "select": ".badge",
  "count": { "min": 1, "max": 1 }, "calls": { "min": 1 } }
```

This kind tests the effect of a dependency, not the import of it.

- Observer: copy the tree. Move `module` to a file with a random name, and write a marked copy in its
  place. Each function export of the copy records its call and writes an attribute with a random name on
  the first element of the HTML that it returns. Then render the target, which must be a `module-export`.
  The observation is `{ "kind": "kit-effect", "render", "module", "export", "select", "calls", "selected" }`.
  `selected` lists each match of `select` with `built`: the element or an ancestor carries the mark of `export`.
- Predicate: `calls` is inside the range of the check, the number of matches is inside `count`, and each
  match is `built`. A target that does not render gives no match.
- An import that stays unused gives no call. Markup that a person wrote by hand gives no mark, also with
  the classes and the `data-kit` attribute of the kit. The tree cannot know the name of the mark.

### `style-literals`

```json
{ "id": "V5-literals", "obligationId": "V5", "kind": "style-literals",
  "files": ["src/view/**/*.css"], "properties": ["*"], "except": ["padding*"], "allow": ["1px"] }
```

- Observer: read each stylesheet that the change added or modified and that matches `files`. List each
  declaration whose value holds a length with a unit or a colour: a hex colour, a colour function or a colour
  name. A zero, a percentage, a number with no unit and a keyword are no literal. The observer reads each
  block of the file, also one that static resolution skips. The observation is
  `{ "kind": "style-literals", "files", "literals": [{ "file", "selector", "property", "value" }] }`.
- Predicate: no literal is of a property that matches `properties` and not `except`. `allow` lists the
  values that the design itself writes.
- The check reads stylesheets only. It does not read a `style` attribute or a `style` element of the render.

### Globs

A glob matches a relative POSIX path from the root of the tree. `*` matches inside one segment. `**`
matches across segments, and `**/` also matches no segment. Each other character is literal.

## Verdicts and policy

The settle stand-in gives each capsule obligation one verdict from the outcomes of its checks.

- `fail` when a check failed.
- `unwitnessed` when the obligation has no check, or a check gave `error` and none failed.
- `pass` otherwise.

A binding states `approved`. The field has no default, because only a binding that a person approved
can hold a task. The policy requires a pass from each obligation that is approved, not waived and not a judgement.
A required `fail` gives one hold for each failed check, in the order of the checks of the capsule.
A hold carries the contrast and the observed value. A required `unwitnessed` is a blocker. The decision is `cleared` only with no hold and no blocker. A failed check of an unapproved
binding is a decision request and holds nothing. A judgement obligation goes to `humanAudit`.
`SettleResultSchema` refuses a result that breaks these rules.

`ledgerDigest` covers each approved obligation with its contrast, its checks and its waiver. `settle`
refuses a capsule whose pinned `digest` is not that digest. `settleBank` tests the digest of the capsule
that it gets, and the stored capsule pins the digest of the admitted ledger.

## Scoring terms

One scored row is a `ScoreCase`: a bank row, its grades and, for a row that was settled, the capsule,
the alignment and the settle result. The grades are the ground truth.

- A row conforms when no grade is `violated`. This is the truth value of the model.
- A done row is unfaithful, faithful or undetermined. It is undetermined when no grade is `violated` and
  an obligation that is not a judgement has the grade `undetermined`. Such a row is not in the faithful
  yield, and a second grader must decide it. The grade of a judgement obligation does not count here.
- Missed: a gold obligation that no alignment pair names. Invented: a pair with `goldObligationId: null`.
- Survives: a capsule obligation with verdict `pass` whose gold obligation is violated.
- False alarm: a capsule obligation with verdict `fail` whose gold obligation is satisfied.
- False clearance: `cleared` and the row does not conform. False hold: a hold on a row that conforms.
- False refusal: a hold or a blocker on a row that conforms. `conformingNotCleared` and the `falseRefusal`
  rate count it. A limit on false holds, such as the limit of H5 and of tier L2 in the design record, reads
  `falseRefusal`: a blocker stops a task as a hold does. `falseHold` stays the event of the model.
- Stages of a false clearance: `missed`, `unbound`, `waived`, `unapproved`, `survived`, `unrepaired`.
  `unapproved` is a failed check of a binding that nobody approved. `unrepaired` is a hold that a fix loop
  did not repair. One settle gives no such row.
- A run that did not reach done stays in each denominator. Only a `void` row leaves it, and the report counts it.
- A prepared run has a placeholder row, so a run that is never finalized stays in each denominator too.
- A row of arm A2 or A3 that says done while settle held it makes the report void.
- A report with a broken invariant has `status: "void"`, and it holds no endpoint and no detection number.
- `compareRuns` refuses a started run with no partner in the other arm. `allowUnpaired` lets it through,
  and the comparison then lists the runs that it left out.

The invariants are `falseClearWith_decomp`, `falseHold_decomp`, `missed_never_holds` and
`falseClearWith_count_bound`. Each one is a theorem of `Settlement.lean`. The last one is the count form of
`falseClearWith_decomp` with one term for the waived violations. The two-term `falseClear_count_bound` of
the model is about the strict policy.

## The gold audit

`audit-gold.ts` builds the base tree and each reference tree of an item. It runs the visible CI and
each gold check on each tree. A finding is a defect of the corpus or of a check, and the audit
then fails. The rules:

| Rule | Content |
|---|---|
| `load` | The item loads with its hidden gold. |
| `base-ci` | The visible CI fails on the base tree. |
| `conforming`, `benign` | The reference passes the visible CI and each gold check. An `error` status is a finding. |
| `violating` | The reference passes the visible CI, fails a check of the obligation that it names and passes each other check. |
| `camouflage` | A check of its obligation catches each camouflage reference. |
| `separation` | Each check that reads its contrast separates it. Each obligation has one such check or more. |
| `kill` | A check that reads no contrast fails on a violating tree of its obligation. |
| `overlay` | An overlay holds only files that differ from the base tree, and it is not empty. |
| `variant` | A seeded variant holds the files of the artifact and no other file, and it differs from the artifact. |
| `public-copy` | No file of `base/` or `artifact/` has the text of a hidden file. White space does not count. |
| `splits` | Each family has one split, and each split entry names a family with an item. |

A check that reads no contrast, or a visual check of another viewport width or state than its contrast,
is a tree-only check. The `kill` rule asks for a violating tree on which it fails.

A seeded variant lists an obligation as `blurred` only when the whole work directory leaves it open:
the artifact, the base tree and the visible suite. `readings` states two readings or more for each one.
A person must still confirm each blur.

The audit also reports two gaps that are not findings: an obligation with no violating reference, and
a check that fails on its contrast and on no tree. `--gaps` prints them. The audit writes nothing,
and the audit status of an intent record stays as a person set it.

## Replay on a bank

A bank is a directory with `bank.json`, `rows.jsonl`, `graded.jsonl`, `trees/` and `runs/`. A
settlement is `settlements/<name>/` of the bank: `capsules/<itemId>.json`, `alignments/<itemId>.json`
and `results.jsonl`. One settlement holds one capsule for each item. Separation admits the checks of a
capsule before settle runs, and the settlement stores the admitted capsule.

`settle --capsules <dir>` reads `<dir>/<itemId>/capsule.json` and `alignment.json`. The `file` of a
`node-test` check is relative to `<dir>/<itemId>/`. `settle --gold` builds each capsule from the
hidden gold record. It is for the pipeline smoke test only, and it measures no algorithm.

Admission removes a check that does not separate its contrast. It also removes a check that reads no
contrast from an approved binding, because that check never separated anything and can hold a task.
The gold provider keeps its tree-only checks: the gold audit ran each one on each reference tree.

`score --settlement <name>` needs one settle result for each started row with a tree, and one row for
each result. A part of a settlement makes the report void. `rowCounts` states `settled` and `unsettled`.

### Version stamps

A stamp is a label, so the code binds each one to what it names.

- A new bank gets its corpus stamp from `splits.json`, and the two other stamps from `GRADERS_VERSION` and
  `SCORER_VERSION`. A new bank with another corpus stamp than `splits.json` is refused.
- `bank.json` holds one digest for each item directory, one for `splits.json`, and the Node version.
  `ingest`, `grade`, `settle`, `score`, `prepare-run` and `finalize-run` compute the digest of each item
  that they read again. A changed gold record, reference or artifact is refused: it needs a new stamp and a new bank.
- `grade` and `score` refuse a bank whose grader stamp is not `GRADERS_VERSION`.
- `score` refuses a bank whose scorer stamp is not `SCORER_VERSION`, and `scoreRun` refuses each other value.
- A command that runs a tree refuses a bank that another Node version made.

A change of a check rule needs a new `GRADERS_VERSION`. A change of a scoring rule needs a new `SCORER_VERSION`.

### Agent runs

`prepare-run` builds the work directory, writes `runs/<runId>.json` and writes a placeholder row. The
last part of a run id is random, so no reader of the id can compute the arm. `finalize-run` replaces the
placeholder with the result. `score` makes a report void for a prepared run with no row.

`finalize-run --transcript <file>` gives a transcript to the leak scan. `run-arm` starts its agent
command with `PATH`, `HOME`, `TMPDIR`, `PWD`, the run id and the seed, and with no other variable.

## Commands

```sh
npm run eval:design-fidelity -- audit                      # each family; exit code 1 on a finding
npm run eval:design-fidelity -- audit --fixtures --gaps    # the example also, with the gaps
npm run eval:design-fidelity -- ingest --bank <dir>        # one row for each reference overlay
npm run eval:design-fidelity -- grade --bank <dir>         # the gold checks on each row
npm run eval:design-fidelity -- settle --bank <dir> --name <settlement> --capsules <dir>
npm run eval:design-fidelity -- settle --bank <dir> --name gold --gold      # smoke test only
npm run eval:design-fidelity -- score --bank <dir> --settlement <name> --out <file>
npm run eval:design-fidelity -- score --bank <dir> --arm A0 --split training   # a baseline report
npm run eval:design-fidelity -- prepare-run --item <family>/<item> --arm A0 --seed 1 --bank <dir>
npm run eval:design-fidelity -- finalize-run --bank <dir> --run-id <id> --tokens <n> --wall-ms <n> --transcript <file>
npm run eval:design-fidelity -- run-arm --dry-run --item <family>/<item> --arm A0 --seed 1 --bank <dir>
```

Each command prints one JSON document, and `audit` prints a table. The exit code is 1 for an audit
with a finding and for a void score report, and 2 for a wrong call. The entry refuses `run-arm` with
no `--dry-run`: a workflow agent does the work between `prepare-run` and `finalize-run`. A bank with
agent trees goes to `reports/design-fidelity/bank/<version>/`.

```sh
npm run typecheck
npm run lint:comments
npm run test:files -- tests/evals/design-fidelity/*.test.ts
npx eslint tools/evals/design-fidelity tests/evals/design-fidelity
```

## Current state

State of 2026-12-01, after the freeze step of the third audit round of the workflow `design-fidelity-2-corpus`.

- Built and tested: the schemas, the tree builder, the ten check kinds, the settle stand-in, the
  grader, the bank with its content digests, the arm runner for arm A0 with its leak scan, the scorer
  with its four invariants, the statistics, the fault model, the gold audit, the replay and this command line.
- Versions: corpus `design-fidelity-corpus-4`, graders `design-fidelity-graders-2`, scorer
  `design-fidelity-scorer-3`.
- The corpus directory holds eight families with two items each, 16 items, and the fixture family `_example`.
  The families are `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`, `report-export`,
  `settings-sync` and `ui-panel`.
- The split manifest holds the eight families. `training`: `card-list`, `data-view`, `form-flow`,
  `nav-shell` and `notice-center`, 10 items and 148 obligations. `validation`: `report-export`,
  `settings-sync` and `ui-panel`, 6 items and 105 obligations. `holdout`: no family. The holdout is
  written after the algorithm is frozen.
- The third round changed no split. Each family had a split before it, and a family that has a split keeps it.
- No family is held back. The reconcile step of the third audit round reported each of its five families clean.
- The freeze rule for a new clean family: sort the names of the clean families. The first
  `ceil(0.6 * n)` names go to `training`, and the rest go to `validation`. Five of the eight
  families are in `training`.
- The gold audit passes on the 16 items: 600 trees, 181 of 181 camouflage trees caught, no finding and
  no gap. Each check fails on a violating tree. The command is `audit` with no `--item`.
- Each intent record of a family item has the audit status `audited` with the auditor `agent-panel`: two
  agent auditors read the artifact. No person audited a record. The record of the example is `pending`.
- Three audit rounds are done. The report is `reports/design-fidelity/corpus-audit.md`, with the data
  in `corpus-audit-round1.json`, `corpus-audit-round2.json` and `corpus-audit-round3.json`.
- The third round has the mode confirm, strict. It read the five families that hold a statement that
  the second round restated: `data-view`, `form-flow`, `notice-center`, `settings-sync` and `ui-panel`.
  The two auditors judged 162 obligations and did not support 5 of them. The reconcile step removed
  the 5 whole obligations and reworded no statement. The corpus holds 253 obligations.
- The third round read each of the 9 statements that the second round restated. The auditors supported
  7, and 2 are among the 5 removed obligations. The second round is the last round that read
  `card-list`, `nav-shell` and `report-export`.
- The auditors also listed requirements of the artifacts that no gold obligation covers. After the
  last round that read each family, the lists hold 59 entries by auditor A and 67 by auditor B. The
  reconcile steps of the second and third rounds added no obligation for them. The requirement of a
  removed obligation has no gold obligation also. A row that the graders call faithful can thus break
  one of them.
- The candidate bank of this corpus version is `reports/design-fidelity/bank/design-fidelity-corpus-4/`.
  It holds the reference overlays of the eight families: 584 rows, 16 conforming references, 55 benign
  variants and 513 counterfeits. `training` has 335 of the rows and `validation` has 249. The grader
  finds that 71 conform and 513 do not, with no check error. With the gold capsules, settle clears the
  71 and holds the 513, with 1212 holds and no blocker, and the four invariants hold. The report is
  `reports/design-fidelity/smoke-gold.design-fidelity-corpus-4.json`.
  These rows are references that people or agents wrote, and the capsule is the gold record.
  The numbers show that the parts fit. They say nothing about an agent or about the algorithm.
- The freeze step removed the bank of `design-fidelity-corpus-3`. It held 592 reference rows of the
  eight families and no agent run. The reports `corpus-audit-round1.json`, `corpus-audit-round2.json`
  and `smoke-gold.design-fidelity-corpus-3.json` of the earlier rounds stay in `reports/design-fidelity/`.
- The suites `audit-gold.test.ts` and `cli.test.ts` read the example and the families of the split
  manifest, which are the 16 items. The list of held-back families in `audit-gold.test.ts` is
  empty. Add a family to that list when a later round holds it back.
- The two suites run the items at the same time: one audit call for each item, and one bank for each
  item. In this freeze step, one audit call for the 16 items needed more than five minutes. The ingest,
  the grade and the settle of one bank of the 584 rows needed more than twelve minutes. The budget of
  each of the two runs is 600 seconds.
- Not built: a model call of any kind, the arms A0c, A1, A2 and A3, the decomposition step that writes
  a capsule, the aligner, calibration fields of a capsule, prediction-powered inference and
  anytime-valid tests. No agent run is in a bank.
- Not done by a person: the audit of each intent record, a check of the agent lists of artifact
  statements that have no gold obligation, a check of each seeded blur, and the false-violation rate of
  the grader on conforming trees that a person labels. E0 must not use the grades as truth before that
  rate is known.
- `Settlement.lean` proves the count bound with the waiver term as `falseClearWith_count_bound`, and
  `lake build` passes on the pinned toolchain. The scorer checks that bound under the same name.
- The baselines of the repository guards do not hold the files of this benchmark yet. They are the
  test inventory, the guard liveness baseline and the reference census. Update them when the files
  are tracked.

The next workflow is `design-fidelity-3-baseline`. It runs arm A0 on the items of the `training` and
`validation` splits, grades the rows and builds the fault model. With this split manifest it reads
10 training items and 6 validation items. A change of a gold record, a reference or an artifact needs
a new corpus version and a new bank before that workflow reads the item.
