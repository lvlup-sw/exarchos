---
name: dogfood
description: "Review failed Exarchos CLI calls from the current session, diagnose root causes, and categorize each into code bug, documentation issue, or user error. Use when the user says 'dogfood', 'review failures', 'what went wrong', 'triage errors', or runs /dogfood. Scopes to the Exarchos workflow verbs (exarchos prepare, exarchos settle) and the reads beside them (exarchos describe, exarchos capsule, exarchos export, exarchos doctor). Do NOT use for debugging application code or non-Exarchos tool failures."
metadata:
  author: exarchos
  version: 3.0.0
  mcp-server: exarchos
  category: utility
---

# Dogfood Skill

## VCS Provider

This skill makes no VCS provider call through Exarchos. It drafts issues, and the coordinator files each approved issue through its harness, outside governance.

## Overview

Retrospective analysis of the Exarchos calls of a session. A workflow makes two Exarchos calls, `{{EXARCHOS_CLI}} prepare` and `{{EXARCHOS_CLI}} settle`, so a failure is a refusal of one of them, a receipt that the agent misread, or a read that failed. The skill uses the read commands of the CLI as its diagnostic instruments:

| Command | What it shows |
|---------|---------------|
| `{{EXARCHOS_CLI}} describe -f <featureId> --json` | The stored workflow: phase, tasks, artifacts, recent events |
| `{{EXARCHOS_CLI}} capsule --stream-id <id> --capsule-version <n>` | The pinned task contexts and terms of a capsule |
| `{{EXARCHOS_CLI}} export -f <featureId>` | A replayable bundle: every event, the folded state and the artifacts |
| `{{EXARCHOS_CLI}} prepare --help`, `{{EXARCHOS_CLI}} settle --help` | Every flag of the two verbs with its description |
| `{{EXARCHOS_CLI}} doctor` | The install, the config, the runtime and the invariant catalog |

Three failure modes need three different fixes: code changes, documentation updates, or better agent behavior. Do not mix them.

## Triggers

Activate this skill when:
- User runs `/dogfood` or `dogfood`
- User asks "what went wrong this session" or "review the failures"
- User wants to triage errors from a workflow run
- End of a workflow session, to capture learnings

## Process

### Step 1: Collect the failed calls

Review the session for Exarchos CLI calls. A failure signal is:
- an exit code of `1` (invalid input), `2` (refusal) or `3` (uncaught failure)
- `success: false` in a `--json` envelope, with `error.code` and `error.message`
- a settle receipt whose `outcome` is not `settled` or `accepted-with-rationale`, when the agent did not expect it
- a `phaseMove.kind` of `stayed` or `not-decided`
- a retry sequence, or a call that succeeded after a retry

Group a retry sequence as one finding.

### Step 2: Read the stored record

For each workflow in scope (the `$ARGUMENTS` feature ID, or the workflows of the session):

1. Read the workflow with `{{EXARCHOS_CLI}} describe -f <featureId> --json`. Check `workflowExists` first.
2. For a settle failure, recover the prepare receipt for the capsule version named by the batch. Compare the claims with `contracts.taskResults`, the critic claim with the `critic` stage, and the documentation claims with the `document` stages in that receipt. Use `{{EXARCHOS_CLI}} capsule` for paged task details and follow its continuation as needed. Record any full-capsule evidence you could not recover.
3. For a sequence question, write the bundle with `{{EXARCHOS_CLI}} export` and read `events.jsonl`: the `workflow.prepared`, `execution.settled` and `workflow.transition` rows, in order.
4. Run `{{EXARCHOS_CLI}} doctor` when the failure points at the install, the config or the catalog.

### Step 3: Read the friction reports

Agents file friction reports with `{{EXARCHOS_CLI}} feedback`, at the moment a call hurts. Each report is a `feedback.recorded` event in the local event store, on its own feedback stream. Collect the feedback calls of the session from the transcript. Treat each report as a pre-seeded finding: its message is the account of the agent, and its session context names the workflow, the command and the error code. Merge a report and its trace evidence into one finding.

### Step 4: Diagnose each failure

For each failure, record:

1. **What was attempted:** the command, the request file and the intent
2. **What went wrong:** the error code and message, or the receipt fields
3. **Stored evidence:** what describe, capsule or export showed
4. **Authoritative reference:** the `--help` text, the capsule term or the skill text that gives the correct shape
5. **Root cause:** use `references/root-cause-patterns.md`
6. **Fix category:** code, docs or user behavior

Mark a discrepancy that only the stored record shows as a **trace-only finding**.

### Step 5: Categorize into buckets

Assign each failure to exactly one bucket.

#### Bucket 1: Code bug

The CLI, prepare, settle or the event store has a defect.

**Signals:** a refusal of a request that matches `--help` and the capsule; a settle verdict that contradicts the stored evidence; a retry with identical input that succeeds (a race); a receipt field that disagrees with the stored rows.

**Action:** draft a bug issue with the reproduction steps, the expected and actual result, and a suggested fix.

#### Bucket 2: Documentation issue

The skill text is wrong, incomplete or out of date.

**Signals:** a skill example that does not match `--help`; a skill that names a refusal code or a receipt field that does not exist; a recovery step that the receipt contradicts; a request shape found only by retries.

**Action:** draft a docs issue with the file and line, the discrepancy, and the correct text.

#### Bucket 3: User error

The agent misused a command in a way that the skill text and `--help` both describe correctly.

**Signals:** a request that breaks a documented rule; a correction under the same `batchId`; a claim for a task that the capsule does not hold; work in the checkout that prepare read.

**Action:** note it for a skill improvement if it recurs.

### Step 6: Generate the report

Write the report with `references/report-template.md`. Include the counts of each bucket, the trace summary, each failure with its diagnosis, the trace-only findings and the issue drafts.

### Step 7: Offer to file issues

For the **Code Bug** and **Documentation Issue** findings, offer to file issues. Show each draft first: its title (`<type>: <summary>`), its body and its labels. After the user confirms a draft, the coordinator files the issue through its harness, outside governance.

## Required Output Format

```json
{
  "session_summary": {
    "total_exarchos_calls": 0,
    "failed_exarchos_calls": 0,
    "failure_rate": "0%",
    "trace": {
      "workflows_inspected": 0,
      "events_reviewed": 0,
      "capsules_read": 0,
      "feedback_reports_reviewed": 0,
      "trace_only_findings": 0
    }
  },
  "buckets": {
    "code_bug": [],
    "documentation_issue": [],
    "user_error": []
  },
  "findings": [
    {
      "id": 1,
      "bucket": "code_bug | documentation_issue | user_error",
      "command": "exarchos settle",
      "error": "INVALID_INPUT: ...",
      "root_cause": "The skill example puts reason on a completed claim",
      "trace_evidence": "exarchos settle --help says a completed claim carries no reason",
      "authoritative_ref": "exarchos settle --help",
      "severity": "HIGH | MEDIUM | LOW",
      "suggested_fix": "Remove reason from the completed claim example",
      "issue_draft": { "title": "docs: completed claim example carries a reason", "labels": ["documentation"], "body": "..." }
    }
  ],
  "trace_only_findings": []
}
```

## Anti-Patterns

| Do not | Do instead |
|--------|------------|
| Guess the request shape | Read `--help` and the capsule terms |
| Diagnose from the transcript only | Read the stored record with describe, capsule and export |
| Blame the user when the skill text is wrong | A skill that contradicts `--help` or the receipt is a documentation issue |
| File duplicate issues | Check the open and closed issues before you draft |
| Count retries as separate failures | Group a retry sequence as one finding |
| Ignore a call that succeeded after a retry | It shows friction, also when it worked |
| Include non-Exarchos failures | Scope to the Exarchos CLI |
