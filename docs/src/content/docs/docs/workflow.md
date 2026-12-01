---
title: Verify a change
description: Prepare an approved design and settle the delivered change at a Git revision.
---

## Prepare the design

Give your agent an existing issue, mockup, or specification. Ask it to prepare the design with the Remit plugin. Its `decompose` skill turns the artifact into a typed plan with source-linked requirements, tasks, and observable checks.

Review the plan and approve the checks. `remit prepare` pins the approved plan, checks, policy, and Git scope in a capsule. If a requirement changes, approve the revised plan before you use it for verification.

## Execute and settle

Your coding agent implements the tasks and runs the project's checks. If generated cases improve the evidence, the agent can use the opt-in Testgen helper. The normal workflow uses one `prepare` call and one `settle` call.

`remit settle` verifies the agent's claims and evidence against the approved capsule at the delivered Git revision. Read the receipt to see the verdict, findings, and any work that still needs attention.

## Integrate with the CLI

Inspect the schemas for the version you installed.

```sh
remit describe prepare --json
remit describe settle --json
remit skills get decompose references/typed-record.md
```

Pass the approved request to each command with `--input`.

```sh
remit prepare --input prepare-request.json --json
remit settle --input settle-request.json --json
```
