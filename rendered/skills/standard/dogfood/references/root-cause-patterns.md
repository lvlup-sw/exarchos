# Root Cause Patterns

Common failure patterns of the Exarchos CLI. Use this reference to diagnose failures during `/dogfood` triage. Each pattern has a **trace check**: the read that confirms it.

---

## Code Bug Patterns

### Schema Too Strict

**Symptom:** prepare or settle refuses input (`INVALID_INPUT`) that `--help` and the capsule allow.

**Diagnosis:** compare the refused field with `exarchos settle --help` (or `prepare --help`) and with the capsule term that the field answers. If the input is a valid real-world state, the schema is too strict.

**Trace check:** read the capsule in the matching prepare receipt. If `contracts.taskResults[taskId]` declares the field and settle refuses it, the code has a bug.

### Verdict Contradicts the Evidence

**Symptom:** settle leaves a task unresolved, or rejects a batch, although the gates pass in the worktree and the claim matches the capsule.

**Diagnosis:** compare the verdict with the original gate evidence and the checkout or commit that it tested. Check for scope findings in the receipt. A passing rerun in a changed worktree cannot disprove the original result.

**Trace check:** read the detailed findings in the matching settlement receipt or custody bundle. Compare them with the recorded gate evidence for the tested tree. The `execution.settled` row contains finding counts.

### Race or Stale Read

**Symptom:** `CONCURRENCY_CONFLICT`, or a refusal that an identical retry clears, with no other writer.

**Diagnosis:** if the same request with the same `batchId` succeeds at once, and no other agent wrote to the stream, the read is stale.

**Trace check:** read the event sequence in the export. Rows from another writer between the two calls explain the conflict. No such rows is a bug.

### Receipt Disagrees with the Stored Rows

**Symptom:** the receipt says `moved` but `exarchos describe` shows the old phase, or the receipt names a task as complete and the roster does not.

**Diagnosis:** the receipt and the stored rows come from one commit. A disagreement is a bug. A `PHASE_LEVEL_FAILED` warning means the stream holds the move and the state document did not follow it.

**Trace check:** compare the receipt with the `workflow.transition` rows of the export.

---

## Documentation Issue Patterns

### Skill Example Drift

**Symptom:** the agent copies a request from a skill example, and the call fails. Several retries with different field names follow.

**Diagnosis:** compare the skill example with `--help`. The help text is the authority for the flags, and the capsule is the authority for the claim fields.

**Trace check:** run `exarchos settle --help` and diff its fields against the skill example.

### Wrong Recovery Step

**Symptom:** the agent follows the recovery that the skill gives for an outcome, and the next call fails or repeats the outcome.

**Diagnosis:** compare the skill recovery with the `error.message` of the refusal and with the receipt. A refusal names its own recovery. A skill that says something else is wrong.

**Trace check:** read the refusal message and the receipt fields (`unresolved`, `phaseMove.edges`, `pendingDeviations`).

### Missing Workflow Instruction

**Symptom:** the agent skips a required step, for example it settles before the heads land on the integration ref, or it omits the critic claim.

**Diagnosis:** check whether the skill tells the agent to do the step. If it does not, the skill needs the instruction.

**Trace check:** read the capsule stages in the matching prepare receipt. Each `critic` stage needs a critic claim, and each `document` stage needs a documentation claim.

### Path Resolution

**Symptom:** `ENOENT` when a command reads a documented path.

**Diagnosis:** check whether the file is at the path that the skill names, and whether the path is relative to the checkout that prepare read.

**Trace check:** compare `settlementContract.scope.checkout` in the matching prepare receipt with the path that the skill gives.

---

## User Error Patterns

### Sequence Violation

**Symptom:** a call fails because a step before it did not happen: a settle before prepare, a claim before the landing, a decision for a batch that is not held.

**Diagnosis:** if the skill describes the order and the agent skipped a step, it is user error. If the skill does not, it is a documentation issue.

**Trace check:** read the event sequence of the export.

### Parameter Format Mismatch

**Symptom:** a call fails with a wrong type or format, and the skill and `--help` show the correct format.

**Diagnosis:** if both agree and the agent deviated, it is user error.

**Trace check:** compare the request file with `--help`.

### Correction under the Same Batch

**Symptom:** `OPERATION_DIGEST_MISMATCH` after a correction.

**Diagnosis:** a correction takes a new `batchId`. Only an identical retry uses the same one. The skill says so, so this is user error.

**Trace check:** compare the two request files.

### Context Loss After Compaction

**Symptom:** after a context compaction, the agent dispatches completed tasks again, or settles an old capsule version.

**Diagnosis:** check whether the skill tells the agent to read the stored record after a break (the rehydrate skill). If it does, this is user error.

**Trace check:** read the workflow with `exarchos describe` and compare it with the assumptions of the agent.

---

## Severity Guide

| Severity | Definition | Filing Priority |
|----------|-----------|----------------|
| **HIGH** | Blocks the workflow, no workaround, or loses data | File immediately |
| **MEDIUM** | Degraded experience, and a workaround exists | File in batch |
| **LOW** | Minor friction, and one retry resolves it | Track for patterns, file if it recurs |
