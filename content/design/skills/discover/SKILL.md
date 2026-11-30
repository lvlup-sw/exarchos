---
name: discover
description: "Research and discovery workflow for document deliverables: competitive analyses, architecture comparisons, ADR scaffolding, literature reviews, vendor evaluations. No TDD requirement. Two Exarchos calls: exarchos prepare starts the workflow, and exarchos settle judges the source documents and the report. Phases: gathering, synthesizing, completed. Triggers: 'discover', 'research', 'explore topic', or discover."
metadata:
  author: exarchos
  version: 2.0.0
  mcp-server: exarchos
  category: workflow
  phase-affinity: gathering
---

# Discovery Workflow Skill

A workflow type for tasks whose deliverable is a **document, not code**. It has no verification gates (there is nothing to test), so the verification ladder does not apply.

The workflow makes two Exarchos calls:

1. `{{EXARCHOS_CLI}} prepare` starts the workflow from an approved typed plan and compiles one capsule with two document stages: `gathering` and `synthesizing`.
2. `{{EXARCHOS_CLI}} settle` judges one document claim for each stage. It checks that each claimed path is in the tree of the claimed commit, and it walks the workflow to `completed`.

There is no phase verb, no integration ref and no integration suite.

## When to Use

- Competitive analyses and market research
- Architecture comparisons and ADR scaffolding
- Literature reviews and vendor evaluations
- Design research that does NOT feed into implementation planning

## When NOT to Use

- If the deliverable includes code changes, use `oneshot` or `ideate`.
- If you need test enforcement, use another workflow type.
- If the research feeds directly into implementation, use `ideate`. It writes the Design & Rationale section of the unified `docs/specs/` record.

## Research before a deep design

At the `deep` depth, an `ideate` author can run a discovery first, but only after the user agrees. Cite the report path and a `correlationId` in the Exploration section of the design record, and record the same `correlationId` in the report. The link is in the two documents. No Exarchos call records it.

## Step 1: Write the typed plan

Write a short design record at `docs/specs/YYYY-MM-DD-<topic>.md` in the format of `@skills/plan/references/spec-template.md`, at `thin` depth. State the research question as `DR-1`, with the acceptance criteria of the report. Write one task that names the report path in `files`. Omit the workflow block.

Show the file to the user and ask for approval. Keep the bare lowercase SHA-256 hex digest of the approved bytes.

## Step 2: Prepare

Review the exact check commands and options with the operator. If you have no approval for this profile, omit `verificationProfileDigest` on the first request. `VERIFICATION_APPROVAL_REQUIRED` returns the resolved profile and its digest without recording a capsule. Submit that digest only after the operator approves the profile. Use the same approval for later requests while the profile is unchanged. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.

```json
{
  "featureId": "<topic>",
  "repoRoot": "/project",
  "intent": {
    "mode": "bootstrap", "workflowType": "discovery", "baseRef": "main",
    "designDepth": "thin", "designRef": "docs/specs/2026-11-27-<topic>.md",
    "approval": { "decision": "approved", "designDigest": "<approved file sha256>", "verificationProfileDigest": "<approvedVerificationProfileSha256>" }
  }
}
```

```bash
{{EXARCHOS_CLI}} prepare --input prepare-request.json --json
```

Keep `capsuleVersion`. `graph.stages` lists `document:gathering` and `document:synthesizing`.

## Step 3: Gathering

Collect the sources, references and raw material for the deliverable.

1. Define the research question or the scope of the deliverable.
2. Find the sources (URLs, documents, code references).
3. Write one source note for each source under `docs/research/<topic>/sources/`, with the citation and the findings.
4. Write an outline of the deliverable.

Commit the source notes in the checkout that prepare read.

## Step 4: Synthesizing

1. Write the document from the gathered sources and the outline.
2. Commit it, usually under `docs/research/` or `docs/designs/`.
3. Note the commit: `git rev-parse HEAD`.

## Step 5: Settle

Write one document claim for each stage. Each claim names the paths that the stage produced and the commit that holds them:

```json
{
  "featureId": "<topic>",
  "capsuleVersion": 1,
  "batchId": "<topic>:1",
  "documents": [
    { "stageId": "gathering", "paths": ["docs/research/<topic>/sources/a.md", "docs/research/<topic>/sources/b.md"], "head": "<commit sha>" },
    { "stageId": "synthesizing", "paths": ["docs/research/<topic>.md"], "head": "<commit sha>" }
  ]
}
```

```bash
{{EXARCHOS_CLI}} settle --input settle-request.json --json
```

The settle walks `gathering` to `synthesizing` to `completed`. A path that is not in the tree of its commit leaves its stage unresolved. Commit the missing file, and settle a new `batchId` on the same capsule.

## Optional: escalation to implementation

If the discovery finds an implementation need:

1. Note the finding in the report.
2. After the settle, start a new workflow with `ideate <implementation-topic>`. Cite the discovery report as design input.
