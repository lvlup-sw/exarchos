---
name: plan
description: "Author the typed decomposition of a local unified design record. Triggers: plan implementation, create tasks from spec, or /plan. Trace tasks to design requirements and take the complete file through independent critique and user approval."
metadata:
  author: remit
  version: 2.0.0
  category: workflow
  phase-affinity: plan
---

# Implementation planning

Read the checkout-relative spec path from the first argument and the selected `designDepth` from the second argument when ideate calls plan. If planning starts here, save the unified record to `docs/specs/YYYY-MM-DD-<feature>.md` and author Design & Rationale in that file. Choose the depth with the user, with `standard` as the default. Use `references/spec-template.md` for the full record and `references/worked-example.md` for a walkthrough.

## Author the decomposition

1. Identify the exact numbered requirements and acceptance criteria in Design & Rationale. Use `references/spec-tracing-guide.md` to check coverage.
2. Write small tasks in dependency order using `references/task-template.md`. Give every task specific implementation paths, observable acceptance and actionable instructions. State each constraint in words in code comments. Keep planning identifiers in the record.
3. Assign each task its risk, boundary flag and verification layer. Low risk uses static checks. Medium risk adds scoped tests and a control that demonstrates the tests detect a defect. High risk also needs integration verification across the affected seam. Use `references/testing-strategy-guide.md` to choose additional methods and put them in the task instructions when the implementer needs them.
4. Combine the task objects into the single root-level plan block in Decomposition. For a workflow other than `feature`, add the workflow block (`references/spec-template.md`). Verify locally that every requirement has a matching heading and implementing task, every dependency exists, every decision applies to a requirement or a task of the plan, the graph is acyclic, and parallel tasks have disjoint file targets. Check that test paths fit the repository's test configuration. A declared test file can be created during implementation.

## Critique and approve

Dispatch fresh-context refuters with the harness subagent tool. Give them the local file, its selected depth and any constraints needed to read it. Ask them to find missing requirement coverage, dependency and parallelization errors, and unverifiable acceptance criteria. If the harness starts refuters in the background, collect their results with the harness tool. Use `references/rationalization-refutation.md` when evaluating a proposal to omit verification.

Read the refuters' findings, revise the file locally, and repeat critique where the revisions affect a finding. When invoked with `--revise`, use the findings supplied by the caller. After three unsuccessful revision rounds, give the user the unresolved findings and ask for a design decision.

After the critique, ask the user about the points that the design leaves open. Read the design and the code that the change touches.

Before you ask, read the current design units for the files of the change, one time. Name the `files` of the tasks, or the directory that holds them:

```bash
remit design --files <file>,<file> --json
```

`remit design --current --path <directory>/ --json` reads a directory. Each answer holds the live units of the earlier workflows that reach those files: their tasks, requirements and decisions, newest first. It changes no state. When the answer holds `fileRead`, read the record at that path. An empty answer means that no earlier workflow reaches the files.

- **A live decision is settled.** It holds an earlier answer of the user. Do not ask about its point again. State it in the message as settled, with its reference, for example `Settled: billing#D-2, a refund goes to the card of the payment`.
- **A unit that the change replaces gets a proposed `supersedes`.** Name each live requirement, task or decision whose intent the change replaces. Propose its reference in the `supersedes` of the requirement, task or decision of this plan that replaces it (`references/spec-template.md`). Show each proposal in the message, so that the one reply of the user covers it.

Find each point that the design does not decide, that changes what gets built and that no live decision settles. Send at most 12 of these points in one message, the most important first. Each question stands alone. It names the part of the product, states the options and states the default that you build when the user gives no answer.

**A rule over inputs gets a proposed check.** A point can state a rule over inputs, such as a cap, a limit or a mapping. Propose a `testgen` check for its decision (`references/spec-template.md`). Give the rule an input domain and an expected domain in the types of testgen. Take the inputs at the limits of the input domain: the lowest value, the next value, the value before the highest, and the highest. These are the first inputs that a testgen generation gives. The limits of the domain are not the thresholds of the rule. Add a row on each side of each threshold, and fill the expected value of each row. The `propertyRef` of the testgen request of the build is the reference of the decision.

The default of the question is then a short table of these cases, for example `0 gives 0, 99 gives 99, 100 gives 99+, 1000 gives 99+`. The user corrects a row in plain words, and you change the expected value of that row. A point that fixes one value has no domain. It gets no check, or a `test` check with the path of a test file.

The user replies one time in plain words. Give each point one status:

- `approved`: the default is the decision.
- `answered`: the user wrote another decision, and it is the answer.
- `delegated`: the implementer decides and states the choice at settle. A point with no answer is delegated.

Write each point into the `decisions` list of the plan block, with its question, default, status, `appliesTo` and `round` 1, and the answer of an `answered` point (`references/spec-template.md`). Do this before you take the digest, so that the approval covers the list. The list is the only record of the answers, and prepare binds each decision into the tasks that it reaches. Write each `supersedes` that the user did not refuse. Write the corrected table into the `check` of its decision, so that the approval covers each expected value. The user never edits this structured text. If the design has no open point, ask nothing. Tell the user so in one line, with the settled decisions and the proposed `supersedes`, and write an empty `decisions` list.

Read the completed file as raw bytes and retain its bare lowercase SHA-256 hex digest. Present that snapshot for approval, including prose, line endings and trailing whitespace in the digest. The one exception is the reply "approve" alone to the questions. It takes each default and approves the design in the same turn: record each point as `approved`, take the digest of those bytes, and use that reply as the approval of that snapshot. Do not ask for a second approval. Before handing off, verify that the current file still has that digest. If its bytes change, present the new snapshot for approval.

## Approved handoff to delegate

Planning makes no call that changes state. Its one Remit call is the read of the current design units. The approval of the file is a term of the first prepare.

Give the coordinator the feature ID, absolute integration checkout, checkout-relative design reference, selected depth, and the approval decision and digest. For a new workflow also carry its type and integration base ref. A plan for a workflow other than `feature` states its track and synthesis policy in the workflow block of the plan (`references/spec-template.md`), so the handoff carries no separate track terms. The coordinator uses this handoff in the first prepare of the workflow.
