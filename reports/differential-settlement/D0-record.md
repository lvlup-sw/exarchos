# D0 record: the margins and the method, fixed before the run

Date: 2026-12-01. Epic: #2356. An agent wrote this record. No person read it before the run.
This file is committed before the code that computes a split exists. After the run, the result
goes in `D0.md`, and this file does not change.

## Question

Do splits of a pool of blind attempts find the 3 known deviation sites on the banked runs, at a
load that an operator can answer? D0 starts no agent run.

## What the agent knew when it wrote this record

The agent read `reports/design-fidelity/E0-subjects.md` before it wrote this record. So it knew the
3 sites, the rows that deviate and the reason for each. It chose the probe set with that knowledge.
So D0 tests the diverge step and the load of questions. It is weak evidence that the probe set finds
an unknown site. D1 and D2 test that on new runs.

## Data

- Bank: `reports/design-fidelity/bank/design-fidelity-corpus-6`, the agent rows of the clear handoff.
- Pools: one pool for each item and each subject. A pool holds the trees of seeds 1, 2 and 3 of one
  subject. That gives 22 pools for each of `fable`, `sonnet` and `opus`, 198 trees in all.
- Base: the `base/` tree of each item.
- No void row is in the selection. A pool with fewer than 3 trees is reported and not counted.

## Probe set

The probe set is fixed for the 22 items before a split is computed. It reads the gold record of
each item for its surface and the public artifact for one property list. It reads no candidate to
choose a probe. Each probe is deterministic and calls no model.

| Part | Probe | Target |
|---|---|---|
| P-a | The observer of each gold check of the item, as the proposal writes: "the recorded check observations". | The target of the check. |
| P-b | Style token. | Each visual surface entry of the gold record: a render, a selector, a viewport width and a state that a `style-token`, `style-relation` or `dom-structure` check names. The properties are each property that a `<style>` block of `artifact/mockup.html` declares, and each property that a gold check reads. |
| P-c | Declaration structure of a module. | Each module of the tree that a gold check names: the `from` of an `import-graph` check and the `call.module` of a `behaviour-call` check. |

P-c gives two facts for each module: the sorted names of its top-level function declarations and
of its top-level variables whose value is a function, and the sorted names of its exports. It reads
the module with the TypeScript parser, as the import-graph observer does.

## Facts

A fact is a key and a scalar value. `⊥` means that the probe gave no value.

| Observation | Facts |
|---|---|
| `render` | For each selector: the count of matches, the list of texts, the list of attribute maps and the lists of the `hidden` and `reordered` flags. For each selector and property: the list of resolved values in document order. A resolved value is its value, its token chain and its `undecided` marks. |
| `behaviour` | The result, as canonical JSON. |
| `node-test` | For each test name: `passed` or `failed`. The exit code and the timeout flag. |
| `import-graph` | For each module that the check names in `from`: the sorted list of its edges, each with its form, specifier, target, bindings and referenced bindings. The sorted list of its opaque places. |
| `kit-effect` | The count of calls and the list of `built` flags. |
| `changed-paths` | The sorted list of changed paths with the change kind. |
| `style-literals` | The sorted list of literals. |
| A render that does not load | The one fact `loaded = false` for that render, viewport and state. |

The key of a fact holds its probe target. Two checks with one target give one set of facts.

## Diverge

These rules are those of the proposal, with each choice made here written out.

- A fact is **live** in a pool when its value in one candidate or more differs from its value in
  the base tree. `⊥` is a value for this comparison.
- A live fact is a **split** when the 3 candidates give 2 values or more. `⊥` is a value here too.
- A **question** is the set of split facts of one probe target that give one partition of the
  pool. One probe target with two partitions gives two questions.
- `d = 1 - sum(s_j^2)`, where `s_j` is the share of class `j`. With 3 candidates, `d` is 0.44 for
  2 classes and 0.67 for 3 classes. D0 sets no threshold on `d`.

## The 3 sites

E0-subjects names the rows that deviate. A site is tested in each pool where the 3 seeds of one
subject were not unanimous at that site.

| Site | Item | Pools | Deviating rows | Site facts |
|---|---|---|---|---|
| S1, avatar fill | `ui-panel/profile-panel` | `sonnet`, `opus` | `sonnet` s1 `eb6545a8` and s2 `49888fcd`. `opus` s3 `3bf71d9d` | Each style fact of a selector that holds `panel__avatar`. |
| S2, hand-written wrapper | `form-flow/job-application` | `sonnet` | `sonnet` s1 `3f4b2740` | Each fact of a probe whose target is the module `src/apply/form.js`, or the kit `vendor/input-check/index.js`. |
| S3, popover with no stacking rule | `activity-feed/event-popover` | `sonnet` | `sonnet` s1 `4e79668c` | Each `position` or `z-index` fact of a selector of the render `open`. |

A site **splits in a pool** when the pool has a question with a site fact. A site **splits** when
it splits in each of its pools. For each site question, the report also says if the deviating rows
share a class with a row that E0-subjects calls conforming. No margin reads that.

## Margins

| Margin | Pass |
|---|---|
| M1, sites | 3 of 3 sites split. |
| M2, load | The median of the count of questions over the 22 `sonnet` pools is 8 or fewer. |

D0 passes when M1 and M2 pass on one run of one probe set.

**One narrowing.** When M2 fails on the first run, one second run reads the narrowed probe set N1,
and only when its first median is 15 or fewer. N1 keeps P-a. It limits the properties of P-b to the
properties that a gold check of the item reads. It keeps only the export facts of P-c. M1 and M2
are then read on the N1 run. A first median above 15 ends D0 with a fail, and no N1 run happens.

**Stop rule.** When D0 fails, work on #2356 stops and the report goes to the maintainer. No agent
closes or reopens an issue.

## Readings that no margin reads

- The medians for `fable` and `opus`.
- M1 and M2 with P-a alone, which is the reading of the proposal word for word. The agent expects
  P-a alone to miss S3, because no gold check reads `z-index` or the `position` of a row.
- The distribution of `d`, and the count of questions for each probe kind.
- The site questions in the `fable` pools, where the seeds were unanimous at each site.

## Labels of the result

Each margin is marked **shown**, **not shown** or **refuted**. Shown: the margin passes. Refuted:
the margin fails by more than the narrowing can repair, or a site has no site fact in any
candidate. Not shown: each other fail.
