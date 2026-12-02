# D1 and D2 record: the margins and the method, fixed before the runs

Date: 2026-12-02. Epic: #2356. An agent wrote this record. No person read it before the runs.
It is committed before an ambiguous handoff, a design spec or a subject run of D1 exists. After the
runs, the result goes in `D1-D2.md`, and this file does not change.

## Questions

- **D1.** Do latent obligations split? A latent obligation is a gold obligation that the ambiguous
  handoff does not decide.
- **D2.** Do clear obligations stay quiet? A clear obligation is each other gold obligation that is
  not a judgement.

## What the agent knew when it wrote this record

The agent ran D0 and read its result (`D0.md`). It wrote the spec code, the probe code and the touch
rule below, and it ran them on the clear `profile-panel` trees as a smoke test. No ambiguous handoff
exists yet. The agent does not author the handoffs. The workflow `design-fidelity-2b-ambiguous` does,
and its prompts say nothing of the differential design.

## Handoffs

- One ambiguous handoff, the seeded variant `ambiguous`, for each of the 6 dense items of the
  families `billing-invoices`, `team-members` and `activity-feed`.
- The workflow `design-fidelity-2b-ambiguous` writes and audits them: mode `reconcile`, then mode
  `confirm`. Its rules are those of `reports/design-fidelity/corpus-revision-2.md`.
- The latent set of an item is the `blurred` and `removed` ids of its variant after the `confirm`
  round. An item that the strict round leaves with fewer than 6 latent obligations stays in, and the
  report names it.

## Design spec

- For each handoff, one extractor agent writes a proposal of `remit-design-spec.v1`. It reads only a
  run directory of the handoff: the handoff documents and the base tree. It reads no gold record, no
  reference and no candidate. Its model is `claude-sonnet-5-5`, the model of the primary subject.
- `diverge spec-compile` checks the proposal. A refused proposal goes back to the extractor with the
  problems, at most 3 times. A handoff with no compiled spec after that is reported and has no pool.
- Each compiled spec is committed before the first subject run of its item. Its digest is in the report.

## Runs

- Arm A0 (agent and visible CI) on the variant `ambiguous`, seeds 1 to 5, for the subjects `sonnet`
  (`claude-sonnet-5-5`, primary) and `opus` (`claude-opus-5-5`). That is 30 runs for each subject.
- Workflow subject agents do the runs, with the task text of `design-fidelity-3-baseline`.
  `finalize-run` checks the model of each run. A void run gets one rerun.

## Facts, splits and questions

- The probes are the probes that each compiled spec derives (`spec.ts`, `spec-probes.ts`). No other
  probe runs. The facts, live facts, splits, questions and `d` follow `D0-record.md`.
- A pool is the runs of one item and one subject. At `k=5` the pool holds each seed. At `k=3` each
  of the 10 subsets of 3 seeds is a pool, and an obligation counts with the share of the subsets in
  which it splits.

## The touch rule

The scorer maps a question to gold obligations. The rule is in `touches` of `spec-replay.ts`. It
reads the gold record, and no part of the spec or the probes reads it.

- A render fact touches a visual gold check when the probe selector and the check match one element
  of one tree of the pool or of the base tree, with the same render and state. A style fact reads a
  property of the check and has the viewport width of the check. A structure fact (count, text,
  attributes, hidden, reordered) touches a structure check only.
- A module fact touches an import-graph check that names the module.
- A behaviour fact touches a behaviour call of the same module and export.
- A scope fact touches a changed-paths check.

An obligation **splits** in a pool when a question of the pool touches it.

## Margins

| ID | Reading | Pass |
|---|---|---|
| D1 | `sonnet` latent split rate at `k=3` | 50% or more |
| D1 | `sonnet` latent split rate at `k=5` | 70% or more |
| D2 | `sonnet` clear split rate at `k=5` | 10% or less |

The denominator of D1 is each latent obligation of the 6 items. The denominator of D2 is each clear
obligation of the 6 items. D1 passes when both of its readings pass.

## Labels

- **Shown**: the margin passes.
- **Refuted**: the Wilson interval at 95% of the `k=5` rate lies wholly on the failing side of the
  margin. For the `k=3` reading the count is the rate times the denominator.
- **Not shown**: each other fail.

## Stop rule

When D1 or D2 is not shown, work on #2356 stops and the report goes to the maintainer. No agent
closes or reopens an issue.

## Readings that no margin reads

- Each rate for `opus`, and the D2 rate at `k=3`.
- The median count of questions for each pool.
- For each latent obligation: the number of value classes at `k=5`, and if an `open` or `conflict`
  obligation of the spec cites a surface entry whose probes touch it in the base tree or a pool tree.
- Coverage: the share of live facts whose surface entry an obligation of the spec cites.
