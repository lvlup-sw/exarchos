# Minimal typed record

Use a `DR-N` heading under `Design & Rationale` for each requirement. Cite its source in the body. Put one JSON object in a top-level `remit-plan-v1` fence.

````markdown
## Design & Rationale

### DR-1 Selected invoice export

Source [billing issue #42, Expected behavior](https://github.com/example/billing/issues/42).
Download a PDF with the selected invoice number, line items, and total. PDF library and layout are delegated.

```remit-plan-v1
{
  "version": 1,
  "requirements": ["DR-1"],
  "tasks": [
    {
      "id": "invoice-pdf",
      "title": "Export the selected invoice",
      "implements": ["DR-1"],
      "blockedBy": [],
      "files": ["src/invoices/download.ts"],
      "testFiles": ["tests/invoices/download.test.ts"],
      "riskTier": "medium",
      "boundaryTouching": true,
      "testLayer": "acceptance",
      "acceptance": ["The downloaded PDF contains the selected invoice number, every line item, and the total."],
      "instructions": "Exercise the download with a known invoice and compare the parsed PDF with the fixture.",
      "parallelizable": false
    }
  ]
}
```
````

Use checkout-relative paths scoped to the task. Set `blockedBy` only when a task needs another task's output. Mark work parallel only when its file scopes are disjoint. High-risk tasks require test files. A new test path must fit the repository's test configuration.

Supply a `workflow` block only when the selected workflow needs extra facts. A oneshot can set `synthesisPolicy` to `always` for a PR or `never` for a direct commit. A debug plan names the `symptom` and its `track` (`hotfix` or `thorough`). For `thorough`, cite the existing `rcaPath` and `fixDesignPath`. A refactor plan names its `track` (`polish` or `overhaul`). For `polish`, include a brief `scopeAssessment`.

## Prepare handoff

Inspect `remit describe prepare --json` for the installed contract. Pass a request with `remit prepare --input <file> --json`. Use the absolute integration checkout as `repoRoot` and the checkout-relative typed record as `intent.designRef`. For a new workflow, use `mode: bootstrap`, the workflow type, and the integration branch as `baseRef`. Use `mode: compile` for an approved revision of an existing workflow.

Set `approval.designDigest` to the lowercase SHA-256 of the exact approved file bytes and `approval.decision` to `approved`. If the bytes change, get approval for the revised file. If `prepare` returns a verification profile or applicable invariant policy for approval, review its effective terms with the operator before passing its digest. Use the workflow's applicable depth for checks. Each depth uses the same typed format.

## Execution handoff

Follow the prepared task packet. Use the repository's native checks by default. When generated cases would materially improve evidence for a pinned property or reviewed model, check the opted-in Testgen helper with `remit testgen describe --json`. If it is available and supports the project's framework, load `@skills/test-campaign/SKILL.md` directly and follow its generation guidance as part of the task. If the helper is absent or unsupported, use native tests without installing anything as part of the task.

Review any generated patch and run the tests with the repository's normal command. Use the capsule's declared result fields and evidence kinds. Inspect `remit describe settle --json`, then submit the results with `remit settle --input <file> --json` for that capsule version. If the approved intent needs to change, get approval for the revised record and prepare it again.
