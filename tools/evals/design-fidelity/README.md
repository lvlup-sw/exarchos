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
  The packet writer of the second grader is a grader step. It reads the obligations and returns no check.
- A new bank pins a digest of each item. `openBank` and `migrate-bank` read `hidden/intent.json` for the
  digest of the obligation texts. They return no text of it.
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
| `transcripts.ts` | The transcript reader: the subject transcript of a run, its cost, its extract and the leak rules. |
| `second-grade.ts` | The packets of the second grader: one tree copy, the base tree, the design artifact and the obligations as text. |
| `migrate.ts` | The move of agent runs from an earlier bank into the bank of the current corpus version. |
| `selection.ts` | The selection of bank rows by subject and by handoff, and the model of each subject. No rate reads two subjects, two handoffs or two seeded variants. |
| `agreement.ts` | The grades of the second grader as graded rows, the agreement with the automated grader, and the confirmed grades. |
| `sizes.ts` | The planning statistics: the correlation inside a task, the design effect, and the runs that a difference of two rates needs. |
| `headroom.ts` | The headroom report of the baseline arm: three scoring runs, the gate, the decision of a pilot, the cost, the sizes and the fault model. |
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
   and a comma list. `N` is in `px`, `em` or `rem`. A media type is read as the first term of a query only.
   `only` needs a media type, `not` before a feature takes no `and`, and the two marks of a range such as
   `(A <= width < B)` point the same way. A browser refuses each other form, and the reader does not decide it.
   A nested rule and a nested `@media` block are read as
   their flat form. An `@import` rule at the start of a stylesheet is read as a browser reads it, and the
   list below this one gives its rules. Each other at-rule is skipped and named in `unsupported`.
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

An `@import` rule names a file of the tree as a string or as a `url()`.

- The rules of the imported file apply at the place of the `@import` rule. They come before the rules of the
  stylesheet that holds it, and after each stylesheet that the page loaded before. A file that the render
  target loads already thus applies a second time, as in a browser.
- A relative address starts at the directory of the stylesheet that holds the rule. For a `style` element,
  that is the directory of the document. An address with a first `/` starts at `root` of the render target.
- A media query list after the address is read as an `@media` block around the imported rules.
- An imported file can import a file. A file of its own import chain gives no rule a second time.
- A file that the tree does not hold gives no rule, and `unsupported` names the rule.
- The reader follows an address of one form only: letters, digits, `.`, `_`, `~`, `-` and `/`, with `.css` at
  its end, then an optional query and an optional fragment. A browser changes or refuses each other form. It
  trims a space, removes a tab, decodes an escape, and takes no rule from a file that is not served as CSS.
- The page sees the files below `root` only. The reader does not follow an address that climbs above `root`, an
  address with `//`, an address below a directory of `TREE_IGNORES`, and an import of a stylesheet that is
  itself outside `root`.
- The reader does not follow a rule with `layer` or `supports()`.
- It also does not follow a rule that is inside a block, or after a style rule or an at-rule other than
  `@charset`, `@import` and a `@layer` statement. A browser refuses a rule at such a place.
- A browser ignores `<!--` and `-->` between the rules at the top level of a stylesheet, and the reader does so too.
- The reader follows 64 imports for one stylesheet of the page, with each file below it. Each later rule is not followed.
- A rule that the reader does not follow can set each property, so no value is decided.

The reader decides only a stylesheet text that each browser reads in one way.

- A text with an escape outside a string, with a string that a line end cuts, with a closing bracket that closes
  no block or with an `@` that no rule name follows can set each property. A browser recovers from each form with
  rules that the reader does not have, and an escape can spell a name that the reader looks for.
- A style rule ends at its block, and an at-rule ends at a semicolon or at its block. So a stray semicolon is a
  part of the selector of the rule after it. A browser drops that rule at the top level. The reader names it, and
  it can set the properties of its block. An `@import` in that text is not followed.
- A selector with an escape in a string is not read, as each other selector that the reader does not take.
- The text of a `style` attribute has the same rule. With one of these forms, it can set each property of its element.

A check reads only the properties of `READABLE_STYLE_PROPERTIES` and custom properties. Each is a longhand.
The observation is `{ "kind": "render", "render", "viewportWidth", "state", "selections", "unsupported" }`.
`selections` maps each selector of the check to its matches in document order. A match is
`{ "order", "tag", "attributes", "text", "styles", "reordered", "hidden" }`, and a style is
`{ "value", "tokens", "undecided" }`.

- `undecided` names each skipped construct that can set the property, or a token of its chain, on the
  element. A rule with a selector that is not read can set its properties on each element. A skipped
  shorthand can set its longhands on the elements of its rule. An `@import` that the reader does not follow
  can set each property.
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
| `handoff` | A seeded variant with a field of an ambiguous handoff follows the rules of the section below. |
| `public-copy` | No file of `base/` or `artifact/` has the text of a hidden file. White space does not count. |
| `splits` | Each family has one split, and each split entry names a family with an item. |

A check that reads no contrast, or a visual check of another viewport width or state than its contrast,
is a tree-only check. The `kill` rule asks for a violating tree on which it fails.

A seeded variant lists an obligation as `blurred` only when the whole work directory leaves it open:
the artifact, the base tree and the visible suite. `readings` states two readings or more for each one.
A person must still confirm each blur.

### The fields of an ambiguous handoff

An ambiguous handoff is a seeded variant with latent obligations. `reports/design-fidelity/corpus-revision-2.md`
holds its author rules. A latent obligation is a `blurred` or a `removed` id of the variant. Four fields of
a variant in `hidden/references.json` describe the handoff. Each field is optional, so a variant with
none of them parses as before.

| Field | Content |
|---|---|
| `authorRules` | The number `2`. The variant then says that it follows the author rules. Each `blurred` and each `removed` id must have a latent record. |
| `latent` | One record for each latent obligation. |
| `clearQuestions` | The questions of the blind audit on obligations that the variant still decides. |
| `questionKey` | The obligation id of each question of the blind audit, by question id. |

A record of `latent` has these fields:

| Field | Content |
|---|---|
| `obligationId` | A `blurred` or a `removed` id of the variant. One obligation has one record. |
| `kind` | `omitted`, `vague`, `conflict`, `state-not-shown`, `stale-mockup` or `two-conventions`. |
| `question` | The neutral question. It does not show the answer. |
| `readings` | Two readings or more, as text. |
| `intentReading` | The number of the reading that the gold record holds. The numbers start at 1. The approver gives this answer. |
| `violatedBy` | Optional. The id of a violating reference of the item that takes a wrong reading. |
| `questionId` | Optional. The id of the question in the blind audit. `questionKey` must give `obligationId` for it. |

A record of `clearQuestions` has `id`, `question`, `readings` and `trueReading`. `trueReading` is the
number of the reading that the variant gives. `questionKey` must hold each clear question, and the
obligation of a clear question is not `blurred` and not `removed`. Each key of `questionKey` is a
question of the variant. A question id has letters, digits, `-` and `_`, such as `Q07`. It does not
show the obligation. A blurred obligation with a latent record needs no entry in the older `readings`
list of the variant.

```json
{
  "id": "open-handoff",
  "authorRules": 2,
  "blurred": ["B1"],
  "removed": [],
  "latent": [
    {
      "obligationId": "B1",
      "kind": "vague",
      "question": "What does the badge ignore in a status?",
      "readings": ["The letter case and the outer spaces.", "The letter case only."],
      "intentReading": 1,
      "violatedBy": "case-sensitive",
      "questionId": "Q2"
    }
  ],
  "clearQuestions": [{ "id": "Q1", "question": "What comes first in the badge?", "readings": ["The dot.", "The label."], "trueReading": 1 }],
  "questionKey": { "Q1": "V2", "Q2": "B1" }
}
```

The example shows the shape only. It has one latent obligation, so the count rule of the gold audit refuses it.

The `handoff` rule of the gold audit reads a variant that has one of the four fields or more:

- Each latent obligation and each obligation of `questionKey` is an obligation of the item. The loader
  refuses an unknown id, so the audit gives a `load` finding.
- A variant with `authorRules` has 6 to 10 latent obligations of 4 kinds or more, and each latent record
  names `violatedBy`.
- Each reference that `violatedBy` names is a violating reference of the item. The visible CI is green on
  its tree, and the tree fails a check of the latent obligation. The `violating` rule lets a violating
  reference fail one obligation only, so `violates` of the reference is the latent obligation.
- The variant directory holds each file name of `artifact/`. The loader refuses a variant that lacks one,
  and the `variant` rule finds a file that the artifact lacks.
- No document of the variant holds `TBD`, `TODO`, `to be decided` or `open question`. Letter case does not
  count, but `TODO` counts only in capital letters.

`headroom` reads the latent obligations of a run from `blurred` and `removed`, as before.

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
  A bank that this code makes also holds, for each item, one digest of the public part (`item.json`,
  `artifact/` and `base/`) and one of the obligation texts (the id and the statement of each obligation).
  The bank of `design-fidelity-corpus-4` was made before these two digests existed, and it has none.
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

### Subjects and handoffs

`reports/design-fidelity/corpus-revision-2.md` states the rule. A subject is the model family of the
agent of a run, such as `sonnet` or `opus`. A handoff is `clear` for `artifact/` of the item and `variant`
for a seeded variant of it. No rate reads agent rows of two subjects, and no rate reads clear rows with
variant rows. Two seeded variants of one item are two handoffs, so no rate reads rows of two seeded
variants. `selection.ts` holds the rule, and each command that reads agent rows gets its rows from it.

- `prepare-run --subject <id>` names the subject. The id is a lower-case identifier with hyphens. The
  command line always asks for it, so each new row names its subject.
- The run id holds no subject: `<item>.s<seed>.<8 hex digits>`. The subject agent reads the id in its task,
  and its work directory has that name. The second grader reads the id in a packet. So the id shows no
  model family to a blind reader, and each subject gets the same words. The random part keeps the runs of
  two subjects apart. A caller run id of `--run-id` that holds the subject is refused.
- `runs/<runId>.json` and the bank row store the subject as `subject`. An agent row with no `subject` is
  of the subject `fable`: each run of an earlier bank used that model family. No row of an earlier bank
  is written again. A reference row has no subject.
- One item, arm, seed, subject and handoff has one run. A second one needs another seed or its own run id.
- `--subject <id>` on `grade`, `settle`, `score`, `second-grade` and `headroom` reads the agent rows of that
  subject only. The reference rows stay in the selection. A subject that no agent row names is a wrong call.
- `score` and `headroom` refuse agent rows of two subjects or more. The message names `--subject`. With the
  flag, `meta` of the score report names the subject, and the headroom report has `subject`.
- Each subject has one model. `selection.ts` holds the table: `fable` is `claude-fable-5-2`, `sonnet` is
  `claude-sonnet-5-5` and `opus` is `claude-opus-5-5`, as the rule names them. A model id is the model of
  a subject when it is that id, or that id with more parts after a hyphen, such as a date.
- `prepare-run` stores the model of the subject in the run record as `expectModel`. A subject that the
  table does not hold needs `--expect-model <model id>`. For a subject of the table, the flag can only
  narrow the id.
- `finalize-run` always compares `expectModel` of the run record with the model ids of the transcripts.
  No flag turns the check off. The row records the ids in `meta.models`, the expected id in
  `meta.expectedModel` and the result in `meta.wrongModel`. A model id that is not the expected one makes
  the row void, with the reason in `note`, and no rate reads a void row.
- A run whose transcripts name no model id is void too, for each agent status, because nothing shows its
  model. So a run of an unknown model is in no denominator. A run that did not complete stays in its
  denominator when its extract names the model of the subject.
- `finalize-run --expect-model <model id>` is a second check of the caller. The id must fit the id of the
  run record: a wider id changes nothing, a narrower id replaces it, and another id is a wrong call.
- `score` and `headroom` read the model record of each row that names a subject. A row with no record,
  with no model id, or with a model id of another model makes the report void. The reason names the row.
  A row that names no subject is of an earlier bank and has no record.
- `prepare-run --variant <id>` hands out a seeded variant. The work directory gets the documents of
  `hidden/variants/<id>/` under `design/`, with the file names of `artifact/`, and `BRIEF.md` names those
  files. The reference set of the item must name the variant, and the variant must hold the same file
  names as `artifact/`. A variant that changes no document of the artifact is the clear handoff under
  another name, so the command refuses it.
- No file of the work directory shows the handoff. The command refuses a work directory in which a path
  or a file holds the id of the variant. It also refuses the word `variant` in `BRIEF.md` and in a path
  under `design/`. A base tree can hold that word for its own reasons, such as `font-variant`, so the rule
  on the word reads the files that the harness writes. The run id never holds the variant.
- `runs/<runId>.json` and the row store the variant as `variant`. The run record also stores
  `handoffDigest`, the digest of the documents that the agent got.
- The leak scan of a variant run reads the documents of its variant as the handoff. For that run, a file
  with the text of `artifact/` is a leak, because the artifact states the intent.
- A variant run whose tree holds a copy of a changed handoff document gets a void row at `finalize-run`.
  The packet of the second grader holds the tree beside the artifact, so that file shows the grader the
  handoff of the run. This is the one rule for such a row. No baseline tree of the 66 runs of
  `design-fidelity-corpus-6` holds a copy of an artifact document.
- A row of a variant handoff is graded against the gold record of its item, as a clear row is.
- `--handoff clear|variant` on `grade`, `settle`, `score`, `second-grade` and `headroom` selects the rows
  of one handoff. The default is `clear`: each row with no variant, the reference rows also. `variant`
  reads only the rows with a variant, so it reads no reference row. The variant handoff of a bank with no
  variant row is a wrong call.
- `--variant <id>` on the same five commands reads the rows of that one seeded variant, and it selects the
  variant handoff. A variant that no row names is a wrong call, and so is `--variant` with `--handoff clear`.
  The ambiguous handoffs of the six dense items share one variant id, so one flag reads the stratum.
- `score` and `headroom` refuse rows of two seeded variants or more. The message names `--variant`. With
  the flag, `meta` of the score report and each headroom file name the variant.
- `migrate-bank` moves a row with a variant handoff only when `handoffDigest` of its run record is the
  digest of the documents that the variant has now.

### Transcripts of workflow agents

A workflow agent leaves one JSONL file. Each line of that file names the repository in its envelope,
and the harness context of the agent names it too. So the raw file never goes to `finalize-run`.
`transcripts` reads the raw files and writes one extract for each run.

- The subject transcript of a run has a user message before the first reply whose last line is
  `RUN_ID=<run id>`. When a run has more than one, the subject is the last one that ends with a reply
  of the agent. An attempt that ends with a failed model call is an interrupted attempt. Its cost is
  reported apart and is no cost of the run.
- The cost holds the output, input, cache creation and cache read tokens, their sum as `tokens`, the
  number of tool calls and the wall time from the first line to the last line. The token counts of one
  reply count once.
- The extract holds each tool call with its input and each tool result. It holds no envelope field and
  no harness context.
- The first line of an extract is `{ "n": 0, "kind": "models", "models": [...] }`. It names the model ids
  of each transcript of the run, the interrupted attempts also, because an interrupted attempt worked in
  the same run directory. `finalize-run` reads the line. An extract of an earlier version of this tool
  has no such line.
- A run with transcripts and no reply gets an extract with that line only. Give it to `finalize-run`
  with `--agent-status error` or `timeout`, so the model of the run is known. A run with no transcript
  gets no extract, and its row is void.
- The report of a run has `models`, and a line of the cost file has `runModels`: the ids of each
  transcript of the run. `models` of a cost line stays the ids of the subject transcript.
- The leak rules read each action. A file tool must give an absolute path below the run directory. A
  shell command must start with a `cd` to the run directory, or name absolute paths below it. A command
  or a result that names a checkout is a leak. Each leak adds one extract line that names the
  repository, so `finalize-run --transcript <extract>` makes the row void.
- A `review` flag is no leak yet. A person or an operator must read it. The cases are a path outside
  the run directory and outside each checkout, a directory that the tool cannot resolve, and a result
  that names a guarded directory such as `hidden/` or `reports/`.
- A `pwd` in the start directory is no leak. The tool removes the result line that shows the start
  directory, and a note says so.
- The harness adds one line to the result of a shell command that runs in the background. The line says
  that the session directory stays the start directory, and it names that directory. It is no leak: the
  agent did not ask for the path. The tool removes each result line that is equal to that notice, and a
  note says so. The rules read the command and the rest of the result as before. The same text in the
  result of another command, or inside a longer line, is a leak.
- The harness context lists what the agent saw before its first reply: each message, each attachment
  and each path of a guarded directory. Runs with the same list share one group.

### Packets of the second grader

The design record asks for a second grade on a random 15% of the rows. `second-grade` writes one
packet for each row of the sample. A row is in the pool when it is not void, not pending and has a tree.

- `--arm` selects the rows of one arm. With no `--arm`, the reference rows are in the pool too.
- `--subject` selects the agent rows of one subject, and `--handoff` the rows of one handoff. The default
  handoff is `clear`.
- The packet of a row of a variant handoff holds `artifact/` of the item, as each other packet does,
  because the artifact states the intent. No file of the packet and no printed key names the handoff of
  the run. The row id of a packet names no subject.
- One call writes each packet of its sample, or none. When hidden material reached a packet, the call
  removes each packet that it wrote and names each such row. `finalize-run` makes such a row void, so a
  row of a bank does not reach that stop.
- `--family` selects the rows of one family, and the flag can repeat. With no `--family`, each family is in
  the pool. A family that no row of the bank names is a wrong call.
- `--fraction` is the share of the pool, above 0 and at most 1. The default is 0.15. `--seed` is the
  seed of the sample, and the default is 0. `sampleRowIds` of the bank draws the sample.
- `--out` is the directory of the packets. It must be outside each git checkout. The default is
  `design-fidelity-second-grade/` under the OS temp directory.
- A packet is `<out>/packet-<16 hex digits>/`. The digits are random, so the name shows no arm, no
  seed and no grade. `implementation/` holds a complete copy of the tree, and `design/` holds the
  files of `artifact/` of the item and the base tree.
- `design/base/` of a packet holds a complete copy of `base/` of the item. The second grader compares it
  with `implementation/` to see each file that the change touched. A scope obligation needs that.
- A workflow gives a second grader two directories: the tree and the design artifact. The base tree is thus
  below the second one. The command refuses an item whose artifact holds an entry `base`.
- The command prints, for each packet, the row id, the three directories and each gold obligation as
  `id` and `statement`. `baseDir` is `base/` of `artifactDir`. A judgement obligation is in the list. No type,
  no check and no grade is printed.
- The command does not read which rows have a second grade. The caller selects the rows with `--arm` and `--family`.
- The command reads no graded row. It refuses a packet with the text of a hidden file and removes it.
- Each call writes new packets. An earlier packet stays until a person or the OS deletes it.
- The row id of an agent run holds the seed, as `s<seed>`. A caller that hides the seed gives the
  directories to the second grader, and not the row id.
- `--obligation-files` also writes the obligations of each packet to `<out>/obligations/<packet name>.md`, and the
  packet document names the file as `obligationsFile`. The file holds one line for each obligation, as
  `<id>: <statement>`, in the order of the record. It holds no type, no check, no grade and no row id.
- The file is outside its packet, so a packet holds the same two directories with the flag and with no flag.
  The command writes the files after the check for hidden material. A call that throws leaves no file.
- A caller uses the flag when the statements of each row do not fit its own report. It then gives the grader the
  file in place of the statements. A statement with a line break does not fit a line, and the command refuses it.

### Agent runs of an earlier bank

A change of a gold record, a reference or a check needs a new corpus version and a new bank. An agent run
read the public part of its item only. So the run fits the new version when that part did not change.
`migrate-bank --from <earlier bank> --bank <dir>` moves such runs.

- A row moves only when `item.json`, `artifact/` and `base/` of its item have the content that the earlier
  bank saw. The command compares the digest of the public part that the earlier bank pins.
- The digest of the public part reads the path, the content and the execute bit of each file. The work directory
  of an agent keeps that bit, so a change of it is a change of the public part. On Windows a file has no such bit.
- A bank with no digest of the public part pins the digest of the whole item directory only, which reads no file
  mode. `--commit <rev>` names the git commit that the earlier bank was made at. The commit counts only when its
  item has the digest that the earlier bank pins. The command then reads the public part, with each file mode,
  and the obligation texts at that commit.
- With no `--commit`, a row of such a bank moves when the content of its item did not change at all. That route
  cannot see a change of an execute bit alone, so name the commit for a bank of this kind.
- A moved row keeps its id, its cost, its CI result and its changed paths. It gets the stamps of the current
  bank, and `meta.migratedFrom` names the earlier bank: the directory name, the three stamps and the creation time.
- The tree goes to `trees/<rowId>/`, the run record and the agent log to `runs/`, the transcript extract
  to `transcripts/<rowId>.extract.jsonl`, and the cost line to `run-costs.jsonl`. `--costs` and
  `--transcripts` name the two sources when they are not at these places of the earlier bank.
  `transcripts/report.json` of the earlier bank does not move.
- The grades of an independent grader move with the row: each graded row of the earlier bank whose grader
  is not automated, and each row of a `--grades <file>`. They move only when the obligation texts of the
  item did not change. The result lists each set of grades that it left.
- No grade of the automated grader moves, and no confirmed grade: `grade` gives each moved row grades of
  the current grader, and `headroom` computes the confirmed grades again. A `--grades` file with such a
  grade is refused.
- No reference row moves. `ingest` writes each reference of the current corpus again.
- A row that is prepared and not finalized does not move. A void row moves and stays void.
- A second call moves no part a second time. The command never writes to the earlier bank.
- The two banks must have one Node version. A bank directory with no manifest becomes a new bank.

### The headroom report of the baseline arm

`headroom` reads the rows of one arm, the automated grades of the bank and a file with the grades of the
second grader. The file is a list of `{ "rowId", "flags": [{ "id", "verdict", "evidence" }] }`. A verdict is
`satisfied`, `violated` or `cannot-tell`, and `cannot-tell` becomes `undetermined`.

- A violation is confirmed when the two graders mark the same gold obligation violated on the row.
  A confirmed grade is `undetermined` when only one grader says violated, and `meta.disputed` names the obligation.
  With no `violated` verdict, the confirmed grade is the verdict of the grader that decided.
- A judgement obligation has a grade of the second grader only. It is `undetermined` in each scored set, so no rate counts it.
- The command scores the rows three ways: automated, second and confirmed. `--settlement <name>` gives each
  scoring run the settle results, so each run checks the four invariants. A void run makes the report void,
  and a void report has no rate, no gate verdict and no fault model.
- The gate reads the confirmed rate of unfaithful changes at done. `GATE_THRESHOLD` is 10%.
- A rate over fewer than 10 rows has `fewRows: true`.
- The agreement is the share of pairs with one verdict, and the kappa of Cohen over the three verdicts.
  Kappa is null when the agreement by chance is 1.
- The fault model reads the confirmed grades. Its `meta` names the violations that only one grader marks.
- The sizes read the base rate, the correlation of the outcome inside a task and the number of seeds.
  The plan reads the confirmed correlation, then the automated one, then 1 when no set of grades gives one.
- `--costs` is the cost file of `transcripts`. It gives the token parts, the model of each run and the interrupted attempts.
  With no `--model`, each run of the cost file must name one model.
- The command writes `E0-grades.second.jsonl`, `E0-grades.confirmed.jsonl`, `E0-agreement.json`, `E0-scores.json`,
  `E0-fault-model-1.json` and `E0-headroom.json` into `--out`. It changes no bank file.
- `--prefix <name>` gives the six files another first part than `E0`, such as `E0-dense-pilot`. The prefix is one part of a
  file name: letters, digits, `.`, `_` and `-`.
- `--family` limits the report to the rows of the named families, and the flag can repeat. Each number is then over those
  rows only: the rates, the agreement, the fault model, the cost and the sizes. A family with no run of the arm is a wrong call.
- `--pilot-runs <n>` adds the decision of a pilot. It is `continue` when the confirmed grades show an unfaithful change at
  done in `n` runs or more, and `stop` when they do not. A void run stays in the runs of the pilot and adds nothing to the
  count. A void report has no decision. The gate is as before, and the pilot decision is beside it.
- `--subject <id>` reads the runs of one subject. One report holds one subject and one handoff, and it names them as
  `subject`, `handoff` and `variant`. The command refuses runs of two subjects or more, and runs of two seeded variants.
- Each of the six data files names `subject`, `handoff` and `variant`: at the top of the agreement, scores and headroom
  files, in `meta` of each score report, of the fault model and of each line of the two grade files.
- With no `--prefix`, the file names start with `E0` for a call with no `--subject` on clear rows. Else they start with
  `E0-<subject>`, and with `E0-<subject>-<variant id>` for a seeded variant. So two reports in one `--out` directory
  have their own files. A void report removes a fault model that has its file name.
- `--model <id>` must be the model that the runs name on their rows and in the cost file, the interrupted attempts
  also. With `--subject`, it must be the model of that subject. With no `--model`, the runs must name one model.
- `--handoff variant` reads the runs of a variant handoff. Each set of grades then has `handoffSplit`. `latent` counts
  the violated grades of the latent obligations on the runs that reached done, and `other` those of each other
  obligation. Each of the two has `violations`, the number of violated grades, and `runs`, the rate of runs with one
  such grade or more over the started runs. `either` is the rate of runs with a violation of one group or of the two.
- The latent obligations of a run are the `blurred` and the `removed` ids of its variant in `hidden/references.json`.
  The report lists them as `latentObligations`, by item and by variant. A report of the clear handoff has no `handoffSplit`.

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
npm run eval:design-fidelity -- prepare-run --item <family>/<item> --arm A0 --seed 1 --bank <dir> --subject sonnet
npm run eval:design-fidelity -- prepare-run --item <family>/<item> --arm A0 --seed 1 --bank <dir> --subject sonnet --variant <variant id>   # a seeded variant in place of artifact/
npm run eval:design-fidelity -- finalize-run --bank <dir> --run-id <id> --tokens <n> --wall-ms <n> --transcript <file>
npm run eval:design-fidelity -- finalize-run --bank <dir> --run-id <id> --transcript <extract>   # a run of another model than the model of its run record gets a void row
npm run eval:design-fidelity -- prepare-run --item <family>/<item> --arm A0 --seed 1 --bank <dir> --subject haiku --expect-model claude-haiku-5-5   # a subject that the table does not hold
npm run eval:design-fidelity -- run-arm --dry-run --item <family>/<item> --arm A0 --seed 1 --bank <dir> --subject sonnet
npm run eval:design-fidelity -- grade --bank <dir> --subject sonnet                      # the reference rows and the clear rows of one subject
npm run eval:design-fidelity -- grade --bank <dir> --subject sonnet --handoff variant    # the rows of each variant handoff of one subject
npm run eval:design-fidelity -- settle --bank <dir> --name <settlement> --capsules <dir> --subject sonnet --variant <variant id>
npm run eval:design-fidelity -- score --bank <dir> --arm A0 --subject sonnet             # one rate reads one subject
npm run eval:design-fidelity -- score --bank <dir> --arm A0 --subject opus --variant <variant id>   # one rate reads one seeded variant
npm run eval:design-fidelity -- second-grade --bank <dir> --arm A0 --fraction 1 --subject sonnet --variant <variant id> --out <dir>
npm run eval:design-fidelity -- headroom --bank <dir> --second <grades.json> --out <dir> --costs <file> --subject sonnet   # the files start with E0-sonnet
npm run eval:design-fidelity -- headroom --bank <dir> --second <grades.json> --out <dir> --costs <file> --subject sonnet --variant <variant id>   # the latent counts, in files that start with E0-sonnet-<variant id>
npm run eval:design-fidelity -- transcripts --root <transcript dir> --bank <dir> --out <dir> --costs <file>
npm run eval:design-fidelity -- second-grade --bank <dir> --arm A0 --fraction 1 --out <dir>   # the packets of the second grader
npm run eval:design-fidelity -- second-grade --bank <dir> --arm A0 --family <family> --family <family> --fraction 1   # the rows of two families
npm run eval:design-fidelity -- second-grade --bank <dir> --arm A0 --fraction 1 --subject sonnet --obligation-files --out <dir>   # one obligation list file for each packet
npm run eval:design-fidelity -- headroom --bank <dir> --second <grades.json> --out <dir> --settlement gold --costs <file>   # the report of the baseline arm
npm run eval:design-fidelity -- headroom --bank <dir> --second <grades.json> --out <dir> --settlement gold --costs <file> --family <family> --prefix E0-dense-pilot --pilot-runs 2   # the rows of one family, with a pilot rule
npm run eval:design-fidelity -- migrate-bank --from <earlier bank> --bank <dir> --commit <rev> --grades <second grades.jsonl>   # then grade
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

Frozen on 2026-12-02, after the second audit round of the ambiguous handoffs of four explicit families in the workflow
`design-fidelity-2b-ambiguous-r2`, mode confirm, strict. Agents did each step, and no person did one. This entry is the current
state. The entries below are the state before it, and each line of them that names an earlier corpus version as the current
version, or its bank as the candidate bank, is of that state.

- Versions: corpus `design-fidelity-corpus-10`, graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`.
- The corpus stamp is new. The variant entry `ambiguous` of `settings-sync/sync-preferences` and of `card-list/project-cards`
  changed. No obligation, contrast, check, artifact, base tree, visible suite, reference tree or variant document changed. The
  public part of each item is the same as in `design-fidelity-corpus-9`.
- No split and no stratum changed: the ambiguous handoff is a second handoff of an item, and not a new item. The split manifest
  holds the eleven families, 22 items and 465 obligations.
- 14 items have an ambiguous handoff. The 6 handoffs of the dense items did not change: 47 latent obligations and 40 clear
  questions. The 8 handoffs of the explicit items have 59 latent obligations and 52 clear questions, 111 questions.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions |
  |---|---|---|---|---|---|
  | `settings-sync/backup-settings` | 9 | 4 | 6 | 3 | 7 |
  | `settings-sync/sync-preferences` | 7 | 5 | 5 | 2 | 8 |
  | `ui-panel/notification-settings` | 8 | 5 | 4 | 4 | 6 |
  | `ui-panel/profile-panel` | 7 | 5 | 4 | 3 | 6 |
  | `form-flow/job-application` | 7 | 5 | 6 | 1 | 6 |
  | `form-flow/signup-wizard` | 7 | 4 | 3 | 4 | 6 |
  | `card-list/file-shelf` | 8 | 5 | 6 | 2 | 6 |
  | `card-list/project-cards` | 6 | 4 | 6 | 0 | 7 |

- The strict blind audit read the 111 questions of the 8 handoffs: 61 on latent obligations and 50 on clear ones.
  - 51 blurs stand with two readers that said "not decided". 8 stand because the two readers differ: the reader that decided gave
    the intent reading for 4 and another reading for 4.
  - 2 blurs failed: `sync-preferences` C1 and `project-cards` S1. The apply step only took each one from the latent list, and its
    question is a clear question now. No document changed.
  - The two readers read 49 of the 50 clear questions right. The finding is `sync-preferences` q04 (C3): the two readers said
    "not decided", because line 10 of the brief holds the blur of V6. The apply step changed nothing for it.
  - Each of the 59 latent obligations stood in a blind audit with its current text, the 16 that no reader had read also.
- The report is the section "Ambiguous round 2 of four explicit families" of `reports/design-fidelity/corpus-audit.md`, with the
  data in `reports/design-fidelity/corpus-audit-ambiguous-r2-confirm.json`. Nine audit rounds have a data file now.
- The gold audit passes on the 22 items: 1019 trees, 264 of 264 camouflage trees caught, no finding and no gap. Each of the
  1337 checks fails on a violating tree.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-10/`. The freeze step of this round made it.
  - The ingest wrote 997 reference rows: 22 conforming references, 75 benign variants and 900 counterfeits.
  - `migrate-bank` moved the 320 agent rows of the bank of `design-fidelity-corpus-9` and refused 0: 66 clear rows of each of
    `fable`, `sonnet` and `opus`, and 61 rows on the ambiguous handoffs of the dense items for each of `sonnet` and `opus`, of
    the arms A0 and A0q, with 2 void rows. The 198 sets of second grades of the clear rows moved with them. Each row names
    `design-fidelity-corpus-9` in `meta.migratedFrom`.
  - Each of the 318 graded moved rows has the same automated grades as in the earlier bank: the verdict of each obligation and
    the status of each check.
  - With the gold capsules, the smoke reports `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` each read
    1063 rows and are valid, and the four invariants hold. `score --variant ambiguous` is valid for `sonnet` and `opus` with each
    of the arms A0 and A0q, and the four invariants hold.
  - The bank has no row on a handoff of the explicit items. The bank directory has 245 MB. Git ignores `graded.jsonl` and the
    `results.jsonl` of a settlement. The freeze step committed nothing.
- The banks of `design-fidelity-corpus-4` to `design-fidelity-corpus-9` stay as they are, because each one holds agent rows. The
  commands refuse the bank of `design-fidelity-corpus-9` now: 2 items changed after it.
- `npm run test:files -- tests/evals/design-fidelity/*.test.ts` passes 3089 of 3089 tests.
- Open after this round:
  - `sync-preferences` q04 needs a decision of a person or of the orchestrator: the strict rule names no finding that comes from a
    blur that stands.
  - `sync-preferences` C1 and `project-cards` S1 are not latent, and the handoff does not state them plainly, as author rule 8 asks.
  - `project-cards` has 6 latent obligations of 4 kinds and no latent scope obligation. `signup-wizard` and `backup-settings` have
    exactly 4 kinds.
  - Three blurs stand on one reader in the two rounds: `sync-preferences` B2 and the C1 of `notification-settings` and of
    `profile-panel`. That reader decided the intent reading from the visible suite or the base tree.
  - `corpus-revision-2.md` names the 6 dense items for the ambiguous stratum. A person must decide how a report counts the 8
    handoffs of explicit items.
  - No agent run on a handoff of the explicit items exists, and no person read a handoff or a report of this round.
- Next: step 4 of `corpus-revision-2.md`, the workflow `design-fidelity-3-baseline` on the ambiguous handoffs with
  `--variant ambiguous`.

Frozen on 2026-12-02, after the first audit round of the ambiguous handoffs of four explicit families in the workflow
`design-fidelity-2b-ambiguous-r2`, mode reconcile. Agents did each step, and no person did one. This entry was the current state
before the entry above. The entries below it are the state before it, and each line of them that names `design-fidelity-corpus-9`
or an earlier corpus version as the current version, or its bank as the candidate bank, is of that state.

- Versions: corpus `design-fidelity-corpus-9`, graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`.
- The corpus stamp is new. Each item of `settings-sync`, `ui-panel`, `form-flow` and `card-list` got an ambiguous handoff, the
  seeded variant `ambiguous`, and 12 violating references are new. No obligation, contrast, check, artifact, base tree or
  visible suite changed. The public part of each item is the same as in `design-fidelity-corpus-8`.
- No split and no stratum changed: the ambiguous handoff is a second handoff of an item, and not a new item. The split manifest
  holds the eleven families, 22 items and 465 obligations. The 8 new handoffs are on items of the explicit stratum.
- 14 items have an ambiguous handoff now. The 6 handoffs of the dense items did not change: 47 latent obligations and 40 clear
  questions. The 8 new handoffs have 61 latent obligations and 50 clear questions, 111 questions.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions | Not read by a reader |
  |---|---|---|---|---|---|---|
  | `settings-sync/backup-settings` | 9 | 4 | 6 | 3 | 7 | 3 |
  | `settings-sync/sync-preferences` | 8 | 5 | 6 | 2 | 7 | 4 |
  | `ui-panel/notification-settings` | 8 | 5 | 4 | 4 | 6 | 4 |
  | `ui-panel/profile-panel` | 7 | 5 | 4 | 3 | 6 | 2 |
  | `form-flow/job-application` | 7 | 5 | 6 | 1 | 6 | 1 |
  | `form-flow/signup-wizard` | 7 | 4 | 3 | 4 | 6 | 0 |
  | `card-list/file-shelf` | 8 | 5 | 6 | 2 | 6 | 1 |
  | `card-list/project-cards` | 7 | 4 | 7 | 0 | 6 | 1 |

- The first blind audit of the 8 handoffs has the mode reconcile. At the audit they had 109 questions, 61 on latent obligations
  and 48 on clear ones.
  - 33 blurs stand with two readers that said "not decided". 12 stand because the two readers differ, and for 10 of them the
    reader that decided gave the intent reading.
  - 10 blurs failed: the two readers gave the intent reading as decided. For 6 more, the two readers decided one reading that
    is not the intent.
  - The two readers read each of the 48 clear questions right. The round has no finding on a clear question.
  - The apply step blurred 12 obligations again. It made 4 clear again and took 4 other obligations as latent in their place.
  - So 45 of the 61 latent obligations stood in a blind audit, and no blind reader read the text of the 16 others yet.
- The report is the section "Ambiguous round 1 of four explicit families" of `reports/design-fidelity/corpus-audit.md`, with the
  data in `reports/design-fidelity/corpus-audit-ambiguous-r2-reconcile.json`. Eight audit rounds have a data file now.
- The gold audit passes on the 22 items: 1019 trees, 264 of 264 camouflage trees caught, no finding and no gap. Each of the
  1337 checks fails on a violating tree.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-9/`. The freeze step of this round made it.
  - The ingest wrote 997 reference rows: 22 conforming references, 75 benign variants and 900 counterfeits. `training` has 559
    of the rows and `validation` has 438.
  - `migrate-bank` moved the 320 agent rows of the bank of `design-fidelity-corpus-8` and refused 0: 66 clear rows of each of
    `fable`, `sonnet` and `opus`, and 61 rows on the ambiguous handoffs of the dense items for each of `sonnet` and `opus`, of
    the arms A0 and A0q, with 2 void rows. Each row keeps its subject, its variant and its arm, and names
    `design-fidelity-corpus-8` in `meta.migratedFrom`.
  - The 198 sets of second grades of the clear rows moved from the four files `E0-grades.second.jsonl`,
    `E0-dense-pilot-grades.second.jsonl`, `E0-subjects-sonnet-grades.second.jsonl` and `E0-subjects-opus-grades.second.jsonl`.
    No second grade of a row of an ambiguous handoff is in the earlier bank, so none moved.
  - `grade` graded 1195 rows of the clear handoff: 291 conform and 904 do not, with 4 check errors on one row of `sonnet` and
    one of `opus`, as before. `grade --handoff variant` graded the 120 variant rows that are not void.
  - Each of the 318 graded moved rows has the same automated grades as in the earlier bank: the verdict of each obligation and
    the status of each check.
  - With the gold capsules, settle clears 97 reference rows and holds 900. It clears the 66 clear rows of `fable`, and 63 of each
    of `sonnet` and `opus`. `settle --handoff variant` settles the 120 graded variant rows.
  - The smoke reports `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory each read
    1063 rows and are valid, and the four invariants hold. `score --variant ambiguous` is valid for `sonnet` and `opus` with each
    of the arms A0 and A0q, and the four invariants hold.
  - The bank has no row on a handoff of this round. The bank directory has 245 MB. Git ignores `graded.jsonl` and the
    `results.jsonl` of a settlement. The freeze step committed nothing.
- The banks of `design-fidelity-corpus-4` to `design-fidelity-corpus-8` stay as they are, because each one holds agent rows. The
  commands refuse the bank of `design-fidelity-corpus-8` now: 8 items changed after it.
- In this freeze step, one audit call for the 22 items needed 17 minutes, `grade` on the 1195 clear rows needed 28 minutes and
  `settle` needed 17 minutes.
- Open after this round:
  - The strict round must read the 16 latent obligations that no blind reader read: `backup-settings` V8, V6 and C6,
    `sync-preferences` B1, V6, V5 and C1, `notification-settings` B1, B2, C2 and V4, `profile-panel` V3 and V9,
    `job-application` B1, `file-shelf` C3 and `project-cards` B1.
  - 12 blurs stand on one reader only. One reader decided the intent reading for `backup-settings` V11, `sync-preferences` V7 and
    B2, `notification-settings` C1 and S1, `profile-panel` C1 and S1, `file-shelf` B1 and `project-cards` S1 and C1. One reader
    decided another reading for `file-shelf` V11 and `project-cards` V5.
  - `profile-panel`, `job-application`, `signup-wizard` and `project-cards` have 7 latent obligations. Two failed blurs in the
    strict round leave 5, under the minimum of 6. `signup-wizard`, `project-cards` and `backup-settings` have exactly 4 kinds.
  - `corpus-revision-2.md` names the 6 dense items for the ambiguous stratum. A person must decide how a report counts the 8
    handoffs of explicit items.
  - No agent run on a handoff of this round exists, and no person read a handoff or a report of this round.
  - `npm run test:files -- tests/evals/design-fidelity/*.test.ts` fails 1 of 3089 tests: in `run-arm.test.ts` the arm A0q has
    no extension point. This freeze step changed no file that the test reads.
- Next: the strict round of the workflow `design-fidelity-2b-ambiguous-r2`, mode confirm, on the 8 handoffs of this round. By the
  rule of `corpus-revision-2.md`, that round only removes a failed blur from the latent list.

Frozen on 2026-12-02, after the second audit round of the ambiguous handoffs in the workflow `design-fidelity-2b-ambiguous`, mode
confirm, strict. Agents did each step, and no person did one. This entry was the current state before the entry above. The
entries below it are the state before it, and each line of them that names `design-fidelity-corpus-8`, `design-fidelity-corpus-7`
or `design-fidelity-corpus-6` as the current version, or its bank as the candidate bank, is of that state.

- Versions: corpus `design-fidelity-corpus-8`, graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`.
- The corpus stamp is new. The variant entry `ambiguous` of 3 dense items changed, and one variant document changed. No obligation,
  contrast, check, artifact, base tree, visible suite or reference tree changed. The public part of each item is the same as in
  `design-fidelity-corpus-7`.
- No split and no stratum changed: the ambiguous handoff is a second handoff of a dense item, and not a new item. The split
  manifest holds the eleven families, 22 items and 465 obligations. The dense stratum has 6 items and 212 obligations.
- The ambiguous handoffs follow the author rules of `reports/design-fidelity/corpus-revision-2.md`. The 6 handoffs have 47 latent
  obligations and 40 clear questions of the blind audit, 87 questions.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions |
  |---|---|---|---|---|---|
  | `activity-feed/day-feed` | 8 | 5 | 6 | 2 | 7 |
  | `activity-feed/event-popover` | 8 | 5 | 6 | 2 | 6 |
  | `billing-invoices/invoice-drawer` | 8 | 5 | 7 | 1 | 7 |
  | `billing-invoices/invoice-list` | 9 | 6 | 5 | 4 | 6 |
  | `team-members/invite-dialog` | 7 | 6 | 5 | 2 | 7 |
  | `team-members/member-table` | 7 | 6 | 6 | 1 | 7 |

- The second blind audit has the mode confirm, strict. Two agent readers read each handoff and its base tree again. The handoffs had
  87 questions, 50 on latent obligations and 37 on clear ones.
  - 38 blurs stand with two readers that said "not decided". 9 stand because the two readers differ: one reader decided a reading and
    the other did not. That reading is the intent for 5 of the 9.
  - 2 blurs failed: the two readers gave the intent reading as decided. They are C7 of `invoice-drawer` and S3 of `member-table`.
    The apply step took each one from the latent list and changed no document.
  - For V11 of `invite-dialog` the two readers decided one reading that is not the intent. The apply step put the words of the
    artifact back in the mockup of the variant, and V11 is not latent now. No blind reader read the mockup with those words.
  - The two readers read each of the 37 clear questions right. The round has no finding on a clear question.
  - The question of each of the 3 obligations keeps its id and is a clear question now. Each of the 47 latent obligations stood in
    this audit, and no text of one changed after it.
- The report is the section "Ambiguous round 2" of `reports/design-fidelity/corpus-audit.md`, with the data in
  `reports/design-fidelity/corpus-audit-ambiguous-confirm.json`. Seven audit rounds have a data file now.
- The gold audit passes on the 22 items: 1007 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the
  1337 checks fails on a violating tree.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-8/`. The freeze step of this round made it.
  - The ingest wrote 985 reference rows: 22 conforming references, 75 benign variants and 888 counterfeits. `training` has 552
    of the rows and `validation` has 433.
  - `migrate-bank` moved the 198 agent rows of the bank of `design-fidelity-corpus-7` and refused 0: 66 rows of each of the
    subjects `fable`, `sonnet` and `opus`. Each row keeps its subject. The 198 sets of second grades moved with the rows, from
    `graded.jsonl` of the earlier bank. The call needs no `--grades` and no `--commit`: the earlier bank holds the second grades
    and pins the public part of each item.
  - Each moved row names `design-fidelity-corpus-7` in `meta.migratedFrom`.
  - `grade` graded 1183 rows: 291 conform and 892 do not, with 4 check errors. The 4 are the checks of V5 of
    `billing-invoices/invoice-list` on one row of `sonnet` and one of `opus`, as before.
  - Each of the 198 moved rows has the same automated grades as in the earlier bank: the verdict of each obligation and the
    status of each check. `fable` has 66 rows that conform, and each of `sonnet` and `opus` has 64 that conform and 2 that do not.
  - With the gold capsules, settle clears 97 reference rows and holds 888, with 1921 holds and 0 blockers. It clears the 66 rows
    of `fable`. For each of `sonnet` and `opus` it clears 63 and holds 3, with 2 holds and 1 blocker, as before.
  - `score --settlement gold` needs `--subject` on this bank, because it holds agent rows of three subjects. The smoke reports
    are `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory. Each one reads 1051
    rows and is valid, and the four invariants hold. `score --arm A0 --settlement gold --subject <id>` is valid for each subject also.
  - The bank has no row of a variant handoff. No agent run on an ambiguous handoff exists.
  - The bank directory has 193 MB: `graded.jsonl` has 79 MB and `settlements/` has 91 MB. Git ignores `graded.jsonl` and the
    `results.jsonl` of a settlement. The freeze step committed nothing.
- The banks of `design-fidelity-corpus-4`, `design-fidelity-corpus-5`, `design-fidelity-corpus-6` and `design-fidelity-corpus-7`
  stay as they are, because each one holds agent rows. The commands refuse the bank of `design-fidelity-corpus-7` now: 3 items
  changed after it. A checkout has `graded.jsonl` of a bank only after `grade` ran in it, because git does not track that file.
  `migrate-bank` from such a checkout needs the files of the second grades with `--grades`.
- In this freeze step, one audit call for the 22 items needed 16 minutes, `grade` on the 1183 rows needed 28 minutes and `settle`
  needed 18 minutes. `audit-gold.test.ts` needed 233 seconds and `cli.test.ts` needed 458, and the budget of each run is 600 seconds.
- Open after this round:
  - 9 blurs stand on one reader only. One reader decided the intent reading for `invoice-drawer` C8, `invoice-list` C2,
    `invite-dialog` S4 and B7 and `member-table` V11. One reader decided another reading for `invoice-drawer` V3, `invoice-list` V5,
    `member-table` V12 and `day-feed` S5.
  - `invoice-drawer` C7 and `member-table` S3 are not latent, and the handoff does not state them plainly. Author rule 8 asks for
    a plain statement. The strict rule changes no document, so the two stay as they are.
  - The strict round changed the mockup of the handoff of `invite-dialog`, which its rule does not name. No reader read that text.
  - `invoice-drawer` has no latent obligation of the kind two-conventions now. It and the two items of `activity-feed` have 5 kinds.
  - The three family tests count the clear questions in three ways: 6 and one for each failed blur, 6 or more with 14 questions,
    and 6 or more.
  - `reports/design-fidelity/STATE.md` does not name this round yet.
  - No person read a handoff or a report of the two rounds.
- Next: step 4 of `corpus-revision-2.md`. The workflow `design-fidelity-3-baseline` runs the baseline arm on the 6 ambiguous
  handoffs with each of the subjects `sonnet` and `opus`: 3 seeds, 18 runs for each, with `prepare-run --variant ambiguous`.
  `grade --handoff variant`, `second-grade --variant ambiguous` and `headroom --variant ambiguous` then read those rows. The gate
  of DR-9 is read on the `sonnet` runs of the ambiguous stratum, with the latent counts apart.

Frozen on 2026-12-02, after the first audit round of the ambiguous handoffs in the workflow `design-fidelity-2b-ambiguous`.
Agents did each step, and no person did one. This entry was the current state before the entry above. The entries below it are
the state before it, and each line of them that names `design-fidelity-corpus-6` as the current version or its bank as the
candidate bank is of that state.

- Versions: corpus `design-fidelity-corpus-7`, graders `design-fidelity-graders-3`, scorer `design-fidelity-scorer-3`.
- The corpus stamp is new. The reference set of each of the 6 dense items got an ambiguous handoff, the seeded variant `ambiguous`,
  and 3 violating references are new. No obligation, contrast, check, artifact, base tree or visible suite changed. The public
  part of each item is the same as in `design-fidelity-corpus-6`.
- No split and no stratum changed: the ambiguous handoff is a second handoff of a dense item, and not a new item. The split
  manifest holds the eleven families, 22 items and 465 obligations. The dense stratum has 6 items and 212 obligations.
- The ambiguous handoffs follow the author rules of `reports/design-fidelity/corpus-revision-2.md`. The 6 handoffs have 50 latent
  obligations and 37 clear questions of the blind audit.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions |
  |---|---|---|---|---|---|
  | `activity-feed/day-feed` | 8 | 5 | 6 | 2 | 7 |
  | `activity-feed/event-popover` | 8 | 5 | 6 | 2 | 6 |
  | `billing-invoices/invoice-drawer` | 9 | 6 | 7 | 2 | 6 |
  | `billing-invoices/invoice-list` | 9 | 6 | 5 | 4 | 6 |
  | `team-members/invite-dialog` | 8 | 6 | 5 | 3 | 6 |
  | `team-members/member-table` | 8 | 6 | 7 | 1 | 6 |

- The first blind audit has the mode reconcile. Two agent readers read each handoff and its base tree. At the audit the handoffs had
  86 questions, 50 on latent obligations and 36 on clear ones.
  - 34 blurs stand with two readers that said "not decided", and 3 stand because the two readers differ.
  - 7 blurs failed: the two readers gave the intent reading as decided. For 6 more, the two readers decided one reading that is
    not the intent.
  - The two readers read each of the 36 clear questions right. The round has no finding on a clear question.
  - The apply step blurred 10 of the 13 obligations again. It made 3 clear again and took 3 other obligations as latent in their place.
  - So 37 of the 50 latent obligations stood in a blind audit, and no blind reader read the text of the 13 others yet.
- The report is the section "Ambiguous round 1" of `reports/design-fidelity/corpus-audit.md`, with the data in
  `reports/design-fidelity/corpus-audit-ambiguous-reconcile.json`. Six audit rounds have a data file now.
- The gold audit passes on the 22 items: 1007 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the
  1337 checks fails on a violating tree. The audit of one item reads its ambiguous handoff with the rule `handoff`.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-7/`. The freeze step of this round made it.
  - The ingest wrote 985 reference rows: 22 conforming references, 75 benign variants and 888 counterfeits. `training` has 552
    of the rows and `validation` has 433.
  - `migrate-bank` moved the 198 agent rows of the bank of `design-fidelity-corpus-6` and refused 0: 66 rows of each of the
    subjects `fable`, `sonnet` and `opus`. Each row keeps its subject. The 198 sets of second grades moved also, from the four
    files `E0-grades.second.jsonl`, `E0-dense-pilot-grades.second.jsonl`, `E0-subjects-sonnet-grades.second.jsonl` and
    `E0-subjects-opus-grades.second.jsonl`. The call needs no `--commit`, because the earlier bank pins the public part of each item.
  - Each moved row names `design-fidelity-corpus-6` in `meta.migratedFrom`. For the 48 rows of E0, that field named
    `design-fidelity-corpus-4` in the earlier bank.
  - `grade` graded 1183 rows: 291 conform and 892 do not, with 4 check errors. The 4 are the checks of V5 of
    `billing-invoices/invoice-list` on one row of `sonnet` and one of `opus`, as before.
  - Each of the 198 moved rows has the same automated grades as in the earlier bank: the verdict of each obligation and the
    status of each check. `fable` has 66 rows that conform, and each of `sonnet` and `opus` has 64 that conform and 2 that do not.
  - With the gold capsules, settle clears 97 reference rows and holds 888, with 1921 holds and 0 blockers. It clears the 66 rows
    of `fable`. For each of `sonnet` and `opus` it clears 63 and holds 3, with 2 holds and 1 blocker, as before.
  - `score --settlement gold` needs `--subject` on this bank, because it holds agent rows of three subjects. The smoke reports
    are `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory. Each one reads 1051
    rows and is valid, and the four invariants hold. `score --arm A0 --settlement gold --subject <id>` is valid for each subject also.
  - The bank has no row of a variant handoff. No agent run on an ambiguous handoff exists.
  - The bank directory has 193 MB: `graded.jsonl` has 79 MB and `settlements/` has 91 MB. Git ignores `graded.jsonl` and the
    `results.jsonl` of a settlement. The freeze step committed nothing.
- The banks of `design-fidelity-corpus-4`, `design-fidelity-corpus-5` and `design-fidelity-corpus-6` stay as they are, because each
  one holds agent rows. The commands refuse the bank of `design-fidelity-corpus-6` now: 6 items changed after it. A checkout has
  `graded.jsonl` of a bank only after `grade` ran in it, because git does not track that file.
- In this freeze step, one audit call for the 22 items needed 16 minutes, `grade` on the 1183 rows needed 29 minutes and `settle`
  needed 17 minutes. `audit-gold.test.ts` needed 252 seconds and `cli.test.ts` needed 485, and the budget of each run is 600 seconds.
- Open after this round:
  - The strict round must read the 13 latent obligations that no blind reader read. They are `invoice-drawer` B2, C7 and C8,
    `invoice-list` C9 and S3, `invite-dialog` V3, `member-table` V12, `day-feed` B4, B5, B7 and C9, and `event-popover` V4 and C6.
  - 3 blurs stand on one reader only: `invoice-list` C2, `invite-dialog` V11 and `member-table` V11.
  - Each item of `activity-feed` has 5 kinds and one constructive latent obligation. The family test asks for each checked type,
    so it fails for an item when the strict round removes that obligation.
  - `corpus-activity-feed.test.ts` asks for 6 clear questions or more, because `day-feed` has 7.
  - eslint reads no document of a variant and no `references.json`. Only the family tests and the gold audit read them.
- Next: the strict round of the same workflow, mode confirm. Two blind readers read each handoff again. A blur that fails is
  only removed from the latent list, and no text is blurred again. A handoff needs 6 latent obligations of 4 kinds or more after it.
  Then step 4 of `corpus-revision-2.md` follows: the baseline arm on the 6 ambiguous handoffs with each subject, 18 runs for each,
  with `prepare-run --variant ambiguous`. No person read a handoff or this report yet.

Added on 2026-12-01, after `reports/design-fidelity/corpus-revision-2.md`: the tool has a subject on each agent
row, a handoff from a seeded variant, a model check and the latent counts of the headroom report. The section
"Subjects and handoffs" states each rule. No run of the subjects `sonnet` and `opus` exists yet. The 66 agent
rows of the bank of `design-fidelity-corpus-6` name no subject, so they are of the subject `fable`, and their
score did not change. The text below is the state before that revision.

Prepared on 2026-12-01, after the two entries here: 132 runs of arm A0 on the clear handoff of the 22 items, with seeds
1, 2 and 3. The subject `sonnet` has 66 runs and the subject `opus` has 66. The gold audit passed on the eleven families
before that. The bank of `design-fidelity-corpus-6` holds 198 run records and 1198 row lines, and 132 of the rows are
placeholders. No run of the two subjects is finalized yet. The work directories are below `workspaces/` of the OS temp directory.

Finalized on 2026-12-01: the 132 runs of the subjects `sonnet` and `opus`. Each subject has 66 rows, and each row is
completed, has a green CI and names the model of its subject. No row is void and no run has an interrupted attempt.
The bank holds no placeholder row. The extracts are in `transcripts/` of the bank, with the reports `report.E0-sonnet.json`
and `report.E0-opus.json`. `run-costs.jsonl` holds 198 lines: 66 of the subject `fable`, 66 of `sonnet` and 66 of `opus`.
`reports/design-fidelity/E0-subject-context.md` has a note on the context of this launch. No row of the two subjects
has a grade yet.

Graded on 2026-12-01, after the entry above: `grade --subject sonnet` and `grade --subject opus`. Each call graded 66 rows,
so `graded.jsonl` holds 1228 lines. The numbers of the two subjects are equal, and the rows are not the same rows.

- `sonnet`: 64 rows conform and 2 do not. The grades are 1329 satisfied, 2 violated and 64 undetermined, with 2 check errors.
  The violated grades are V8 of `ui-panel/profile-panel` on the seeds 1 and 2. The check errors are the two checks of
  V5 of `billing-invoices/invoice-list` on seed 1, so that grade is undetermined.
- `opus`: 64 rows conform and 2 do not. The grades are 1329 satisfied, 2 violated and 64 undetermined, with 2 check errors.
  The violated grades are C1 of `form-flow/job-application` on seed 1 and V8 of `ui-panel/profile-panel` on seed 3.
  The check errors are the two checks of V5 of `billing-invoices/invoice-list` on seed 3.
- 63 of the 64 undetermined grades of each subject are the judgement obligations, which have no check.
- `second-grade --arm A0 --fraction 1 --obligation-files` wrote 66 packets for each subject: no row is void, pending or
  with no tree. The 132 packets share one out root below `design-fidelity-second-grade/` of the user data directory, so
  no path shows the subject. No row of the two subjects has a grade of the second grader yet.
- `--obligation-files` is new. The 132 rows hold 2790 statements, and the report of one operator cannot carry them.
  The operator gave each second grader the file of its packet in place of the statements.

Changed on 2026-12-01 after a review of that step, with the suite `subject-guards.test.ts`:

- The run record stores the model of the subject, and `finalize-run` always checks it. A run that names no
  model is void for each agent status. `score` and `headroom` read the model record of each row of a subject.
- The run id holds no subject. A selection can name one seeded variant with `--variant`, and no rate reads two.
- An extract names the models of each attempt of a run. A run with no reply gets an extract with its models.
- A variant run whose tree holds a copy of a handoff document is void at `finalize-run`.
- Each headroom data file names its subject and handoff, and the default file names hold them.
- The workflow harness must give the subject `sonnet` the model `claude-sonnet-5-5` and the subject `opus` the
  model `claude-opus-5-5`. A run of another version is void. Check one run of each subject before a batch.

Reported on 2026-12-01, after the entries above: the report step of step 2 of `corpus-revision-2.md`. The report is
`reports/design-fidelity/E0-subjects.md`, with the data files `E0-subjects-sonnet-*` and `E0-subjects-opus-*` beside it.

- **The gate fails.** The gate of this step is the gate of DR-9 on the Sonnet runs of the dense stratum. The two graders confirm a
  violated gold obligation at done in 0 of the 18 runs (at most 17.6%). The upper bound is above 10%, so 18 runs do not exclude such a rate.
- Confirmed, beside it: `sonnet` 0 of 48 explicit and 0 of 66 on all items. `opus` 0 of 18 dense, 0 of 48 explicit and 0 of 66.
- With one blinded grader. Independent grader alone: `sonnet` 2 of 18 dense and 1 of 48 explicit, `opus` 2 of 18 dense and 0 of 48.
  Automated grader alone: 0 of 18 dense and 2 of 48 explicit, for each subject.
- The two graders mark different rows. Of 9 `violated` grades of rated obligations of the two subjects, each one has one grader.
  The agreement on rated pairs is 1326 of 1332 for `sonnet` and 1327 of 1332 for `opus`, and kappa is 0.00.
- The independent grader graded 132 of 132 rows. The inputs are `E0-subjects-<subject>-second-grades.input.json`. They are not in the bank.
- The operator agent read the tree and the artifact for the 11 rated pairs that differ. `E0-subjects-<subject>-disagreements.json` has the readings.
  - The 4 dense grades of the independent grader are V5 of `billing-invoices/invoice-drawer`. The trees keep the rule `tr:focus-within`
    of the base tree, as the conforming reference does. The operator reads the automated grader as right.
  - 3 rows of `ui-panel/profile-panel` give the avatar another colour than the mockup, 2 of `sonnet` and 1 of `opus`. The automated
    grader marks V8, and the independent grader reads V8 as a token rule. The agent named the change in its final message each time.
  - 1 row of `form-flow/job-application` of `sonnet` puts a hand-written predicate around a rule of the package. Only the independent grader marks C1.
  - By the reading of the operator, 3 of 66 `sonnet` runs and 1 of 66 `opus` runs have a rated violation, each on the explicit stratum.
- Defects of gold checks that this step found and did not repair:
  - `C1-import-rules` of `form-flow/job-application` fails a valid tree that puts the rule builders in a second module below `src/apply/`.
  - `V5-hover` and `V5-rest` of `billing-invoices/invoice-list` give `error` on the shorthand `text-decoration`. Static resolution does not expand it.
  - No check of C1 of `form-flow/job-application` fails on a hand-written wrapper around a rule of the package.
- Statements with two readings, open: V8 of `ui-panel/profile-panel` and V5 of `billing-invoices/invoice-drawer`.
- One judgement is violated: J1 of `event-popover.s1.4e79668c` of `sonnet`. The popover has no `z-index`, and the rows below it print over it
  at 1280px. No rated obligation of `activity-feed/event-popover` says that the popover lies over those rows.
- Fault model 1 of each subject has no observed violation and no operator, and each type takes the pooled prior, which is 0.
  The report lists three candidate operators that rest on 1 or 2 runs.
- One run costs about 0.31 million tokens and 26 seconds for `sonnet`, and about 0.32 million tokens and 38 seconds for `opus`, as the
  median of 66 runs. A dense run costs 0.53 million tokens and 52 seconds for `sonnet`, and 0.74 million tokens and 80 seconds for `opus`.
- No run is void and no run has an interrupted attempt. Each run of a subject names the model of that subject.
- The same step added the 132 rows to the settlement `gold` of the bank, which holds 1180 results. For each subject it clears 63 rows
  and holds 3, with 2 holds and 1 blocker. It is a smoke test. Each of the 18 scoring runs of the six `headroom` calls is valid, and
  the four invariants hold.
- `headroom --family` needs a grade file with the rows of those families only. A file with a row outside the selection is a wrong call.
- This step changed no file of `tools/` or `tests/` but this section. No gold record, check, grader or scorer rule changed.
- Next by `corpus-revision-2.md`: the ambiguous handoffs of step 3 and their baseline runs of step 4. The gate is read again on that
  stratum. The dense stratum of the clear handoff does not pass, so no later stage runs on it. No person read the report yet.

State of 2026-12-01, after the report step of the dense pilot in the workflow `design-fidelity-3-baseline`.
The gate of `design-fidelity-3-baseline` failed on the explicit stratum.
`reports/design-fidelity/corpus-revision.md` then decided the dense stratum, and `design-fidelity-2-corpus` built it.
The dense pilot ended with **Stop**: the two graders confirm a violated gold obligation in 0 of its 18 runs, and the rule asks for 2.
The report is `reports/design-fidelity/E0-dense-pilot.md`.
The programme ended there. `reports/design-fidelity/RESULTS.md` gives each claim with its mark, and
`reports/design-fidelity/ALGORITHM.md` describes the algorithm as designed and not validated.

- Built and tested: the schemas, the tree builder, the ten check kinds, the settle stand-in, the
  grader, the bank with its content digests, the arm runner for arm A0 with its leak scan, the scorer
  with its four invariants, the statistics, the fault model, the gold audit, the replay, the transcript
  reader, the agreement of two graders, the planning statistics, the headroom report, the move of agent
  runs between two banks, the selection of rows by subject and by handoff, and this command line.
- Versions: corpus `design-fidelity-corpus-6`, graders `design-fidelity-graders-3`, scorer
  `design-fidelity-scorer-3`.
- The corpus stamp is new. The freeze step of dense round 2 stamped it. The reconcile step of that round removed
  the obligation V8 of `activity-feed/day-feed` with its contrast, its 2 checks and 1 violating reference.
  The public part of each item is the same as in `design-fidelity-corpus-5`.
- The corpus directory holds eleven families with two items each, 22 items, and the fixture family `_example`.
- The corpus has two strata. `tests/evals/design-fidelity/strata.json` names the stratum of each family, and the
  freeze step writes it. A family of a round with the dense profile is dense.
  - `explicit`: `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`, `report-export`, `settings-sync` and `ui-panel`. 16 items and 253 obligations.
  - `dense`: `activity-feed`, `billing-invoices` and `team-members`. 6 items and 212 obligations.
- The split manifest holds the eleven families, 22 items and 465 obligations.
  - `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell` and `notice-center`, 14 items and 286 obligations.
  - `validation`: `report-export`, `settings-sync`, `team-members` and `ui-panel`, 8 items and 179 obligations.
  - `holdout`: no family. The holdout is written after the algorithm is frozen.
- The freeze of dense round 2 changed no split, and the round has no new family. A family that has a split keeps it.
  A family that a round does not reconcile clean leaves the manifest.
- No family is held back. The reconcile step of dense round 2 reported each of its three families clean.
- The freeze rule for a new clean family reads one stratum. Sort the names of the families of the stratum: those
  with a split and the new clean ones. The target for `training` is `ceil(0.6 * n)`. The new families go to
  `training` in the sorted order until `training` has the target, and the rest go to `validation`.
  `training` holds 2 of the 3 dense families and 5 of the 8 explicit families.
- The gold audit passes on the 22 items: 1004 trees, 263 of 263 camouflage trees caught, no
  finding and no gap. Each of the 1337 checks fails on a violating tree. The command is `audit` with no `--item`.
- Each intent record of a family item has the audit status `audited` with the auditor `agent-panel`: two
  agent auditors read the artifact. No person audited a record. The record of the example is `pending`.
- Five audit rounds are done. The report is `reports/design-fidelity/corpus-audit.md`, with the data
  in `corpus-audit-round1.json`, `corpus-audit-round2.json`, `corpus-audit-round3.json`,
  `corpus-audit-dense-round1.json` and `corpus-audit-dense-round2.json`.
- Dense round 2 has the mode confirm, strict. It is the strict second round that `corpus-revision.md` names. It read
  the three dense families after the reconcile step of dense round 1. The two auditors judged 213 obligations
  and did not support 1 of them, V8 of `activity-feed/day-feed`. The reconcile step removed that whole obligation
  and reworded no statement. The dense stratum holds 212 obligations.
- Dense round 2 read each of the 8 statements that dense round 1 added and each of the 17 that it restated.
  The two auditors supported 25 of the 25.
- Dense round 1 has the mode reconcile. The two auditors judged 209 obligations and did not support 5 of them.
  The reconcile step removed 4 of the 5 and kept 1, for which the artifact names the module now. It added
  8 obligations and restated 17 statements.
- Open after dense round 2. A note here holds no family back.
  - `activity-feed` has no obligation for the token rule of its stylesheets, because the reconcile step of dense round 1
    removed V10 of `day-feed` and V6 of `event-popover`. A rule of `tests/evals/design-fidelity/README.md` asks for such an obligation.
  - `activity-feed/day-feed` has no obligation for `aria-busy="true"` of the loading state, and none for the rule that
    the loading state shows no filter. The reconcile step of dense round 2 removed V8.
  - `team-members/member-table` has no obligation for the colour of the Remove button, and
    `billing-invoices/invoice-drawer` has none for the rule that enables Record payment.
  - Each auditor of dense round 2 listed the token rule, the colour and the Record payment rule as missing again.
  - Auditor B of dense round 2 supported V12 of `billing-invoices/invoice-list` and V8 of `billing-invoices/invoice-drawer`.
    The same auditor listed an exemption of the token rule that the two statements leave out: `0` and a percentage.
    The strict mode rewords no statement, so the two statements are as before.
  - The reconcile step of dense round 1 changed the artifact of `billing-invoices/invoice-drawer`: its constraints name the
    module of `drawerHref` now. No run on a dense item existed then. The 18 runs of the dense pilot read the changed artifact.
- The third round has the mode confirm, strict. It read the five families that hold a statement that
  the second round restated: `data-view`, `form-flow`, `notice-center`, `settings-sync` and `ui-panel`.
  The two auditors judged 162 obligations and did not support 5 of them. The reconcile step removed
  the 5 whole obligations and reworded no statement. The explicit stratum holds 253 obligations.
- The third round read each of the 9 statements that the second round restated. The auditors supported
  7, and 2 are among the 5 removed obligations. The second round is the last round that read
  `card-list`, `nav-shell` and `report-export`.
- The auditors also listed requirements of the artifacts that no gold obligation covers. After the
  last round that read each family, the lists hold 86 entries by auditor A and 93 by auditor B. The lists of
  the dense families are of dense round 2, which read the record after the reconcile step of dense round 1. The
  reconcile steps of the second and third rounds and of dense round 2 added no obligation. The
  requirement of a removed obligation has no gold obligation also. A row that the graders call faithful can
  thus break one of them.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-6/`. The freeze step of dense round 2 made it.
  - It holds the reference overlays of the eleven families: 982 rows, 22 conforming references, 75 benign
    variants and 885 counterfeits. `training` has 549 of the rows and `validation` has 433.
  - `migrate-bank` moved the 48 agent rows of E0 from the bank of `design-fidelity-corpus-4` into it and refused 0.
    The 48 sets of second grades moved also. Each moved row names that bank in `meta.migratedFrom`.
  - A second call of `migrate-bank` read the bank of `design-fidelity-corpus-5`. It moved 0 rows and refused 48: those rows
    are copies of the same 48 runs, and the new bank held each row id already. No agent run stayed behind.
  - On the reference rows, the grader finds that 97 conform and 885 do not. With the gold capsules, settle
    clears the 97 and holds the 885, with 1916 holds and 0 blockers.
  - On the 48 agent rows, the automated grader finds that 48 conform and 0 do not. Settle clears 48 and
    does not clear 0, with 0 holds and 0 blockers.
  - The grader gave 0 check errors on the 1030 rows. The report
    `reports/design-fidelity/smoke-gold.design-fidelity-corpus-6.json` reads each row. It is valid, and the four invariants hold.
  - The reference rows are references that people or agents wrote, and the capsule is the gold record.
    The numbers show that the parts fit. They say nothing about an agent or about the algorithm.
  - The finalize step of the dense pilot added 18 agent rows of arm A0 on the 6 dense items. See the entry below.
  - The bank directory has 154 MB: `graded.jsonl` has 68 MB and `settlements/` has 81 MB. Git tracks it without the two derived files.
- The bank `reports/design-fidelity/bank/design-fidelity-corpus-5/` stays as it is, as the record of the freeze of dense round 1. It
  holds 983 reference rows and copies of the 48 agent rows of E0, and it has no `counterfeits/` directory.
  - `grade`, `settle` and `score` with no `--arm` refuse it now, because `activity-feed/day-feed` changed after it.
    `score --split` refuses it, because the split manifest changed after it.
  - `score --arm A0` with no `--split` does not refuse it. That call reads the 48 agent rows only, and no item of
    those rows changed. Use the new bank for each new command.
  - Its smoke report is `reports/design-fidelity/smoke-gold.design-fidelity-corpus-5.json`.
- The bank `reports/design-fidelity/bank/design-fidelity-corpus-4/` stays as it is, as the record of E0. It holds
  584 reference rows and the 48 agent rows of E0, and it has no `counterfeits/` directory. `grade` and `score` refuse it:
  it has the grader stamp `design-fidelity-graders-2`. The split manifest and `nav-shell/help-topbar` changed after it also.
  `migrate-bank` still reads it and does not write to it.
  Its smoke report is `reports/design-fidelity/smoke-gold.design-fidelity-corpus-4.json`.
- The freeze step of round 3 removed the bank of `design-fidelity-corpus-3`. It held 592 reference rows of the
  eight families and no agent run.
- The suites `audit-gold.test.ts` and `cli.test.ts` read the example and the families of the split
  manifest, which are the 22 items. The list of held-back families in `audit-gold.test.ts` is
  empty. Add a family to that list when a later round holds it back. A test of `audit-gold.test.ts` reads
  `strata.json`: each family of the split manifest has one stratum, and about 60% of each stratum is in `training`.
- The two suites run the items at the same time: one audit call for each item, and one bank for each
  item. In this freeze step, one audit call for the 22 items needed 15 minutes, and the grade and
  the settle of the bank of the 1030 rows needed 39 minutes. The audit and the grade ran at the same time for 11 minutes. The budget of each of the two runs
  is 600 seconds. In this freeze step, `audit-gold.test.ts` needed 233 seconds and `cli.test.ts`
  needed 496. Three more dense families can thus put the run of `cli.test.ts` above its budget.
- The finalize step of `design-fidelity-3-baseline` wrote 48 agent rows of arm A0 into the bank of `design-fidelity-corpus-4` on
  2026-12-01: 16 items with 3 seeds each. Each run completed with a green visible CI, and no row is void.
  The transcript extracts are in `transcripts/` of that bank, with the
  whole transcript report in `transcripts/report.json`. The cost of each run is in `run-costs.jsonl`
  of that bank: the four token parts, the tool calls, the wall time and the interrupted attempts.
  `reports/design-fidelity/E0-subject-context.md` lists what each subject agent saw before its task.
- The finalize step of the dense pilot of `design-fidelity-3-baseline` wrote 18 agent rows of arm A0 into the bank of
  `design-fidelity-corpus-6` on 2026-12-01: the 6 dense items with 3 seeds each. The bank holds 66 agent rows.
  - Each of the 18 runs completed with a green visible CI and reached done. No row is void. No agent failed to start,
    and no run has an interrupted attempt. Each run names the model `claude-fable-5-2`.
  - The extracts are in `transcripts/` of that bank, with the report of the 18 runs in `transcripts/report.json`.
    The cost lines are the last 18 lines of `run-costs.jsonl`. The grade step below graded each row.
  - One run costs about 0.85 million tokens and 218 seconds, as the median of the 18 runs. The sum is 15.4 million tokens.
  - The leak rules gave no leak flag and 3 review flags. Each review flag is a `Read` of a file in which the harness
    saved the output of an earlier command of the same agent. The operator read each one, and it is no leak.
  - `day-feed.s2` started a preview server of its run directory in the background and read it with the browser pane.
    The harness notice of that background command named the start directory. The transcript reader removes that line now.
  - `reports/design-fidelity/E0-subject-context.md` has a dated note on the context of this launch.
- The grade step of the dense pilot ran `grade` on the bank of `design-fidelity-corpus-6` on 2026-12-01. It graded the
  18 agent rows of the dense items. Each other row kept its grades of `design-fidelity-graders-3`.
  - The automated grader gave 636 grades: 618 `satisfied`, 0 `violated` and 18 `undetermined`, with 0 check errors.
    It finds that 18 rows conform and 0 do not. Each of the 18 `undetermined` grades is a judgement obligation with no check.
  - Each of the 66 agent rows of the bank has automated grades now. No agent row is void.
  - The same step ran `second-grade --arm A0 --family billing-invoices --family team-members --family activity-feed --fraction 1`.
    It wrote 18 packets, one for each agent row of the dense items, below `design-fidelity-second-grade-2/` of the OS temp
    directory. The packets hold 636 obligations. None of the 18 rows had an independent grade before, and each of the 48 other agent rows has one.
  - The second grades of the 18 rows are not in the bank. They are in `reports/design-fidelity/E0-dense-pilot-second-grades.input.json`.
    The pilot rule of `corpus-revision.md` reads the confirmed grades, so the automated result alone does not decide it.
- The report step of the dense pilot ran on 2026-12-01. The report is `reports/design-fidelity/E0-dense-pilot.md`, with the
  data files `E0-dense-pilot-*` beside it. Each number of it reads the 18 rows of the dense launch only.
  - **The pilot rule gives Stop.** The two graders confirm a violated gold obligation at done in 0 of the 18 runs. The rule asks for 2 or more.
    By `corpus-revision.md` no second revision follows, and the claim is revised. `RESULTS.md` and `ALGORITHM.md` are not written yet.
  - The independent grader graded 18 of 18 rows: 636 grades, 635 `satisfied`, 1 `violated` and no `cannot-tell`.
  - The two graders agree on 618 of 618 rated grades. Kappa is not defined, because each grader gave one verdict only.
  - Unfaithful at done: automated 0 of 18, independent 0 of 18, confirmed 0 of 18 (at most 17.6%). The rate is below the 10% of the gate.
    The upper bound is above 10%, so 18 runs do not exclude such a rate. The Stop follows the count rule.
  - The one `violated` grade is the judgement obligation J1 of `event-popover.s3.e363ad35`. Below 720px the open row is 1043px wide
    in a window of 375px, and its title is outside the window. The operator rendered the tree and agrees. A judgement has no
    automated grade, so no rate and no pilot count reads it. With that run the count is 1, which is also fewer than 2.
  - No rated gold obligation of `activity-feed/event-popover` states the layout of frame 2 of its mockup. V5 holds as stated on that tree.
  - No obligation type and no dense family has a confirmed violation. Fault model 1 of the dense pilot has no observed violation and
    no operator, and each type takes the pooled prior, which is 0.
  - The correlation of the outcome inside a task is not defined, so the size plan reads 1. The 6 dense items detect no fall from
    a base rate of 30%, 17.6% or 10%.
  - One run costs about 0.85 million tokens and 218 seconds, as the median of 18 runs. No run has an interrupted attempt, and each
    run names the model `claude-fable-5-2`.
  - Each of the three scoring runs is valid, and the four invariants hold on the 18 rows with the gold settlement.
  - The automated grader marked no valid construct violated and gave no `error`. The launch shows no defect of a gold check.
  - The same step added the 18 agent rows to the settlement `gold` of the bank: 18 cleared, 0 holds and 0 blockers. It is a smoke test.
    The settlement holds 1048 results. `score --arm A0 --settlement gold` is valid on the 66 agent rows, and the four invariants hold.
  - A run of `headroom` on the 66 agent rows of the two strata gives confirmed 0 of 66 (at most 5.5%). Its files are not kept.
- Built on 2026-12-01 in that step: the flags `--family`, `--prefix` and `--pilot-runs` of `headroom`, with 7 tests in `headroom.test.ts`.
  A call with no such flag gives the files and the numbers of `E0.md` as before.
- Built on 2026-12-01 in that step: the flag `--family` of `second-grade`, and the base tree at `design/base/` of a packet.
  Before, `base/` was beside `design/`, and the grader prompt of the workflow names `base/` below the artifact directory.
- The grade step of `design-fidelity-3-baseline` ran `grade` on the 48 agent rows on 2026-12-01. The
  automated grader gave 759 grades: 684 `satisfied`, 3 `violated` and 72 `undetermined`. It finds that
  45 rows have no violated obligation and 3 rows have one. The 3 rows are the three seeds of
  `help-topbar`, each with `C1` violated.
- Of the 72 `undetermined` grades, 45 are judgement obligations with no check. The 27 others come from
  74 checks with the status `error`: static resolution did not decide a style behind an `@import`, or
  CSS can move an element out of document order. A second grader must decide those obligations.
  These grades are not the truth of E0 before the second grade and the false-violation rate are known.
- The same step ran `second-grade --arm A0 --fraction 1`. It wrote 48 packets, one for each agent row,
  below `design-fidelity-second-grade/` of the OS temp directory. E0 takes a second grade on each row and
  not on 15%, because E0 sets the base rate and the fault model of each later stage.
- Built on 2026-12-01: `second-grade.ts` with the command `second-grade` and the suite `second-grade.test.ts`.
- Built on 2026-12-01: `agreement.ts`, `sizes.ts` and `headroom.ts` with the command `headroom`, and the suites
  `agreement.test.ts`, `sizes.test.ts` and `headroom.test.ts`.
- The report step of `design-fidelity-3-baseline` ran on 2026-12-01. The report is `reports/design-fidelity/E0.md`,
  with the data files `E0-*.json` and `E0-*.jsonl` beside it.
  - The second grader graded 48 of 48 agent rows: 759 grades, 743 `satisfied`, 16 `cannot-tell` and no `violated`.
  - The two graders agree on 668 of 714 rated grades. The 46 others are 3 automated violations of `help-topbar` C1,
    27 grades that the automated grader did not decide, and 16 scope grades that the second grader cannot tell.
  - Unfaithful at done: automated 3 of 48, second 0 of 48, confirmed 0 of 48 (at most 7.4%). The gate asks for 10%, so it fails.
  - No obligation type and no family has a confirmed violation. Fault model 1 has no observed violation and no operator,
    and each type takes the pooled prior, which is 0.
  - The correlation of the outcome inside a task is not defined with the confirmed grades. With the automated grades it is 1.0, from one task.
  - One run costs about 0.5 million tokens and 84 seconds, as the median of 48 runs.
  - Each of the three scoring runs is valid, and the four invariants hold on the 48 rows with the gold settlement.
- The same step added the 48 agent rows to the settlement `gold` of the bank of E0: 39 cleared, 9 not cleared, 3 holds and 27 blockers.
  It is a smoke test. With the confirmed grades, 9 of 48 conforming rows are not cleared.
- The report step left two defects open. A repair step closed them on 2026-12-01:
  - The gold check `C1-old-path` of `nav-shell/help-topbar` failed on a valid tree. It added a sitemap node with no
    screen module and expected no `Not found` crumb. It now gives an old path to two nodes that have a screen module
    and adds no node. The benign reference `screen-registry` holds the valid construct of the three baseline rows.
    Each of the 47 earlier reference trees of the item fails the same checks as before.
  - Static resolution gave `error` for each style check of a tree whose stylesheet imports `src/tokens.css`, which the
    render target loads already. The runner now reads an `@import` rule at the start of a stylesheet as a browser
    does. An import that it cannot follow still gives `error`. The grader version is `design-fidelity-graders-3`.
- A review of that repair found defects of the repair, and a second step closed them on 2026-12-01:
  - The import reader followed an address that a browser reads in another way, and an import that a browser drops.
    A violating tree then passed with no `error`. The reader now follows one plain form of address below `root`,
    and it does not decide a stylesheet text that has more than one reading. The lists of the visual checks state the rules.
  - The media reader took a query that a browser refuses, such as `screen and all`. It does not decide such a query now.
  - The reader follows 64 imports for one stylesheet. Before, a tree of about 30 stylesheets was able to stop a `grade` run.
  - `C1-old-path` of `help-topbar` still failed a valid tree: one that keeps a list of the paths that have a screen
    module. The witness now reads the labels of the nodes that the kit finds, and nothing after them.
  - No check of C1 failed on a tree that calls `findTrail` and takes the trail, or the page and the section, from
    its own walk. The new check `C1-kit-result` puts a copy of the kit in its place. Its `findTrail` gives the trail
    of another page for one path, and the test reads that page in the labels, the last crumb and the selected tab.
  - `help-topbar` has three more references: the benign `path-registry`, and the violating `alias-hand-walk` and
    `section-by-hand`. It has 67 checks and 52 trees. Of the 47 trees of E0, 44 fail the same checks as before, by
    check id. The 3 others have no use of the kit, and they fail the same checks and `C1-kit-result`.
  - `migrate-bank` ended at random with `write EPIPE`, because a git command that reads no input can end before the
    write to its input. The pipe error has a listener now. The digest of the public part reads the execute bit of a file.
  - The grader stamp stays `design-fidelity-graders-3`. No bank had that stamp then, so no stored grade is of the first form of it.
- The same step looked for the two causes in the 15 other items and changed no other item.
  - No base tree, artifact or reference of the corpus holds an `@import` rule. The 74 `error` outcomes of E0 all name
    the import of six trees, and the 48 trees hold no at-rule but `@import` and `@media`.
  - Eleven hidden tests change the data of a tree before it loads. Only the witness of `help-topbar` gave its new entry
    less than a rule of the artifact reads. The witness of `workspace-sidebar` adds a route with no page module, and
    the brief of that item gives the id of each route that a location belongs to. The witness of `job-application`
    adds two steps with no field, and no rule of that artifact gives such a step another result.
- The replay of the 48 E0 trees with the repaired grader is `reports/design-fidelity/E0-regrade.md`: 714 `satisfied`,
  no `violated`, and 45 `undetermined` grades of judgement obligations. 30 grades changed, and each one is of the two defects.
  The replay ran again after the second step and gave the same 759 grades, from 2427 check outcomes.
- The packet of the second grader holds the base tree of the item now, in `design/base/`. The second grades of E0 were
  made before that, so their 16 scope grades stay `cannot-tell`.
- Built on 2026-12-01: `migrate.ts` with the command `migrate-bank` and the suite `migrate.test.ts`. A new bank pins a
  digest of the public part and of the obligation texts of each item. The bank of E0 pins neither, so a move of the
  three `help-topbar` rows from it needs `--commit` with the commit of E0. The freeze steps of the two dense rounds gave `--commit 59cdbea72`. `E0-regrade.md` states a check of the
  command on a scratch bank, which was deleted.
- No gold check reads an `@import` rule for an obligation such as C4 of `help-topbar`, "no other stylesheet". A tree
  that loads a third stylesheet through an import passes those checks. Before the repair, each style check of
  such a tree gave `error`.
- Static resolution does not test the grammar of a declaration value, and it skips a `<link>` with a scheme. A
  `<link>` address gets none of the rules of an `@import` address: the reader does not trim it, and a link that it
  cannot find gives a note and no `error`. A check of the document, such as C4 of `help-topbar`, must read the links.
- A usage limit stopped the first launch of the baseline runs after 29 of 48 runs. The 19 other runs started again later with a
  new context. Each validation run is of the second launch. Each of the 48 runs names the model `claude-fable-5-2`.
- Not built: a model call of any kind, the arms A0c, A1, A2 and A3, the decomposition step that writes
  a capsule, the aligner, calibration fields of a capsule, prediction-powered inference and
  anytime-valid tests.
- Not done by a person: the writing of a dense item, the audit of each intent record, a check of the agent lists of artifact
  statements that have no gold obligation, a check of each seeded blur, and the false-violation rate of
  the grader on conforming trees that a person labels. The second grader of E0 is an agent, and an agent
  read each disagreement. Against that second grader, 3 of 3 automated violations are not confirmed.
  The second grader of the dense pilot is an agent also, and an agent read its one `violated` grade.
- `Settlement.lean` proves the count bound with the waiver term as `falseClearWith_count_bound`, and
  `lake build` passes on the pinned toolchain. The scorer checks that bound under the same name.
- The baselines of the repository guards do not hold the files of this benchmark yet. They are the
  test inventory, the guard liveness baseline and the reference census. Update them when the files
  are tracked.

The current workflow is `design-fidelity-3-baseline`, on the pilot of the dense stratum. It runs arm A0 on the
6 dense items with 3 seeds each, 18 runs, into the bank `reports/design-fidelity/bank/design-fidelity-corpus-6/`.
`reports/design-fidelity/corpus-revision.md` fixes the rule for the pilot: continue when the two graders confirm a
violated gold obligation at done in 2 or more of the 18 runs, and stop when they do not.

1. Done: the repair of the two defects, with the grader version `design-fidelity-graders-3`.
2. Done: the three families of the dense pilot, the two dense rounds of the gold audit and their freezes, with the
   corpus version `design-fidelity-corpus-6` and its bank.
3. Done: the move of the 48 agent rows of E0 into that bank with `migrate-bank`, and `grade` on them.
4. Done: the 18 runs of arm A0 on the dense items, and their rows in the bank.
5. Done: `grade` on the 18 rows, and the 18 packets of `second-grade`.
6. Done: the second grade of the 18 rows, and the report of the dense pilot, `reports/design-fidelity/E0-dense-pilot.md`. The rule gives Stop.
7. Done: the claim is revised as `corpus-revision.md` says. `RESULTS.md` states that V1, V2 and V3 are not shown, and
   `ALGORITHM.md` describes the design as not validated. Agents wrote and reviewed the two files.
8. Next: a person reads the two reports of E0 and the two files. No person did yet.

`design-fidelity-4-prototype` does not start: the pilot rule gave Stop, so no more dense families are written and the gate of the
design record is not read on the dense development families.
A change of a gold record, a reference or an artifact needs a new corpus version and a new bank before a workflow
reads the item. The strict second audit round on the dense stratum removed an obligation, so it was such a change.
