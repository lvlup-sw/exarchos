---
name: prepare-design
description: "Use when someone asks to prepare a design, turn an issue or mockup into a capsule, or verify an existing design with Remit. Decompose the artifact into requirements, tasks and observable checks, obtain approval and call remit prepare."
metadata:
  author: remit
  version: 1.0.0
  category: workflow
  phase-affinity: plan
---

# Prepare a design

Start with the artifact the user supplied. Keep a reference to its revision or snapshot in the checkout. Ask about an ambiguity only when the answer would change a requirement or its check.

1. Write down each observable behavior and the decisions the user has delegated. For a PDF export, a check can open the downloaded document and compare its line items to the selected invoice. The library choice can stay with the implementer.
2. Create a checkout-relative Markdown record with numbered `DR-N` requirement headings and a single top-level `remit-plan-v1` JSON fence. Set `version` to 1. In `requirements`, list the requirement IDs. In `tasks`, give each task its ID, title, requirements in `implements`, prerequisites in `blockedBy`, source and test paths, risk tier, boundary flag, test layer, acceptance checks, instructions and parallelization flag. Use the field spellings in the installed plan format (`remit skills get plan references/task-template.md`).
3. Review the decomposition with the user. Identify the checkout, integration ref, verification commands and applicable rules. Hash the exact approved file bytes with SHA-256. A change to those bytes requires approval of the revision.
4. Read `remit describe prepare --json`. For a new feature, supply the feature ID, absolute checkout and bootstrap intent with the workflow type, integration ref, design depth, checkout-relative design reference and approved digest. Run `remit prepare --input prepare-request.json --json`. If Remit returns a profile or policy for approval, present its exact terms and retry with the approved digest.
5. Hand the returned task packets and capsule version to the user's harness. The harness executes the work using its native tools. To verify the result, use `remit describe settle --json` and submit the capsule version, batch ID, claims and evidence at the delivered revision. Report the receipt and any unresolved tasks.
