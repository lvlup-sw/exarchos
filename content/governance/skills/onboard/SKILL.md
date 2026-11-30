---
name: onboard
description: "Onboard an existing Git repository to Exarchos. Preview onboarding, review .exarchos.yml and the verification profile, run doctor, and guide the first prepare and settle workflow. Use when a team wants to adopt Exarchos in an existing repo or asks whether a checkout is ready for its first workflow."
metadata:
  author: exarchos
  version: 1.0.0
  category: utility
---

# Onboard an Existing Repository

Work from the existing Git checkout the user wants to onboard. Confirm its root, current branch, and working tree status. Use the repository's existing toolchain and preserve its configuration.

## Preview and apply onboarding

Run the preview first:

```bash
{{EXARCHOS_CLI}} onboard --dry-run --json
```

Summarize the planned writes, including any agent configuration, skills, or hook bindings. If the repo uses `.exarchos.yaml` and the preview proposes a new `.exarchos.yml`, resolve which filename the repo will keep before applying. If the user asked for a preview, report the plan and stop there. When onboarding changes are authorized, run `{{EXARCHOS_CLI}} onboard --json`. Use `--no-hooks` if the user wants to skip the SessionStart binding. Keep the existing config and leave `--force` off. Review the resulting diff and use a new preview to diagnose a partially applied run.

## Review the verification setup

Read `.exarchos.yml` or `.exarchos.yaml` at the repository root. Onboarding can seed `.exarchos.yml` with detected `test`, `typecheck`, `install`, and `lint` commands. Detection can also supply defaults when the file is absent. Compare the detected or configured commands with the repository's CI and task runner. Review these terms with the user:

- `verification.staticAnalysis` names the checks that provide task-level evidence. Keep the static-analysis gate blocking.
- `verification.integration` selects the command and report format for the integration suite. Confirm which tests it runs and that the execution host has the required tools.
- `verification.tests` and `ownership.firstParty` scope test files and first-party code. Review `contract`, `verification.boundaryChecks`, and any registered invariant catalogs when the repository uses them.

Explain any defaults that matter to the verdict. When a required command is unclear, use the repository's approved command or ask its owner. Read the working tree diff before applying config edits. Use a clean integration checkout with the intended config and tools for the first run.

Run diagnostics from that checkout:

```bash
{{EXARCHOS_CLI}} doctor --json
```

Explain warnings that affect the first run, especially unresolved verification commands and registered catalogs that fail to load. Fix in-scope setup problems and rerun doctor. Treat doctor as a setup check. The prepare receipt and the settlement verdict show what the workflow actually used.

## Walk through the first workflow

Pick a small real change the user wants. For a single-task change, follow `@skills/oneshot/SKILL.md` for the typed plan and request shapes. Use `@skills/delegate/SKILL.md` when the first change needs a larger approved plan. Offer a walkthrough when the user wants to see the steps before running them.

1. Prepare from the approved typed design. Use its exact approved file digest, a fresh feature ID, the integration checkout as `repoRoot`, and the integration branch as `baseRef`. Send the request with `{{EXARCHOS_CLI}} prepare --input <prepare-request.json> --json`. If approval for the verification profile is pending, omit `verificationProfileDigest`. Review the profile from `VERIFICATION_APPROVAL_REQUIRED` with the operator, then send the approved digest. If repository or task rules apply, review the effective policy with the operator. Include the approved digest as `intent.approval.invariantPolicyDigest`.
2. Save the capsule version, task ID, task base commit, and integration ref. Review the profile at `data.capsule.settlementContract.verificationProfile` when the full capsule is present. Compare its commands, resolution sources, and unresolved terms with the review above. If the receipt is capped, use its typed detail read for task terms and say which profile details the response exposed.
3. Have the harness do the approved work in scope and land the committed task head on the pinned integration ref through the repository's normal Git process. Use the actual task worktree and branch as claim coordinates.
4. Submit the claim with the prepared capsule version and a batch ID using `{{EXARCHOS_CLI}} settle --input <settle-request.json> --json`. Read the outcome, accepted tasks, unresolved causes, and phase move. Retry an identical request with the same batch ID. Use a new batch ID after correcting the work or claim.
5. Report the config changes, the doctor result, the capsule version and verification terms confirmed, and the settlement outcome. If the user chose a walkthrough or a step was blocked, report the last verified step.
