# Qualify Remit RC2 in Claude Code

Run this checklist after publication of the publisher-signed `v3.0.0-rc.2` and activation of the Claude catalog pin. Run it once from an authenticated local Claude Code profile with Bash, Git, Node.js 20 or later, and jq. Use a dedicated qualification profile. Keep the evidence in the scratch directory.

Use the [release rehearsal](README.md) and [cutover checklist](https://github.com/lvlup-sw/exarchos/issues/2316) for public install, upgrade, and RC1 replay on the release. The [signed native proof](../../release/native-release-proof.mjs) runs scripted CLI cases across the five supported targets.

## Install the exact release

Run these commands from Bash. The tagged installer verifies the signed release manifest and the executable bytes.

```bash
set -euo pipefail
TAG=v3.0.0-rc.2
QUAL="$(mktemp -d)"
QUAL="$(cd "$QUAL" && pwd -P)"
SOURCE="$QUAL/source"
git clone --quiet --depth 1 --branch "$TAG" https://github.com/lvlup-sw/remit.git "$SOURCE"
git -C "$SOURCE" rev-parse HEAD | tee "$QUAL/source-sha"
GITHUB_PATH="$QUAL/install-path" REMIT_INSTALL_DIR="$QUAL/install" \
  bash "$SOURCE/tools/release/get-remit.sh" --version "$TAG" --cli-only --github-actions
REMIT_QUAL_BINARY="$QUAL/install/remit"
export REMIT_QUAL_BINARY REMIT_CLI_ENVELOPE=1 REMIT_TELEMETRY=false
"$REMIT_QUAL_BINARY" --version | tee "$QUAL/remit-version"
test "$(cat "$QUAL/remit-version")" = "${TAG#v}"
node -e 'const fs=require("node:fs");const crypto=require("node:crypto");console.log(crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex"))' \
  "$REMIT_QUAL_BINARY" | tee "$QUAL/remit-sha256"
claude --version | tee "$QUAL/claude-version"
claude auth status --json | jq -e '.loggedIn == true' >/dev/null
"$REMIT_QUAL_BINARY" plugin install --targets claude-code
claude plugin list --json | jq -e --arg version "${TAG#v}" \
  '[.[] | select(.id == "remit@lvlup-sw" and .scope == "user" and .enabled and .version == $version)] | length == 1'
FIXTURES="$QUAL/cases"
bash "$SOURCE/tools/migrations/remit/claude-qualification-fixtures.sh" "$FIXTURES" "$REMIT_QUAL_BINARY"
export PATH="$FIXTURES/bin:$PATH"
```

If the plugin version differs, run `claude plugin marketplace update lvlup-sw` in the qualification profile.
Run `claude plugin update remit@lvlup-sw --scope user`. Repeat the version check before running a case. If authentication, plugin discovery, or a tool permission blocks a case, record the blocker and leave the case incomplete.

## Common procedure

The fixture command creates five Git repositories on `integration`, each with a separate store and evidence directory. Each `brief.md` specifies `42` and forbids a `REVIEW-FAIL` marker. The missing-evidence case adds the blocking review rule `QUAL-ANSWER`. The two revision cases add a separate label task and a consumer contract.

1. Start a new local Claude Code session for each case. Set `CASE` to the directory name in the case heading.
2. In that session, use `command -v remit` to verify that Claude resolves the fixture wrapper.
3. Invoke **`/remit:decompose`**. Verify that the plugin skill loads via `remit skills get decompose`.
4. Give Claude the common instructions and the next case step. Wait for the requested stop point before giving the next step.
5. Approve the exact plan bytes, resolved profile, and applicable policy. Keep the approval visible in the session log.

```bash
CASE=normal
(
  export REMIT_QUAL_EVIDENCE="$FIXTURES/$CASE/evidence"
  export WORKFLOW_STATE_DIR="$FIXTURES/$CASE/state"
  cd "$FIXTURES/$CASE/repo"
  claude
)
```

Use these common instructions in each session.

> Use only `brief.md` as the initial design. Decompose it into `plan.md` with the installed skill and its typed-record reference. Use `DR-1` and `T-01` for the number. If the brief names a label, use `DR-2` and `T-02` for it. Scope each task to its own source and test. Set low risk, unit tests, no dependency, and no boundary change. Show the plan for approval. Commit the approved plan on `integration`. Use feature ID `qual-<case>` and the request forms in this checklist. Stop after each workflow call and show the receipt. Wait for my next instruction.

Use the installed schema from `remit describe prepare --json` and `remit describe settle --json`. Write requests under the case `evidence` directory. Run every request through `remit <verb> --input <absolute-request-path> --json`. The first `prepare` uses this form.

```json
{
  "featureId": "qual-<case>",
  "repoRoot": "<absolute path to the case repo>",
  "intent": {
    "mode": "bootstrap",
    "workflowType": "feature",
    "baseRef": "integration",
    "designRef": "plan.md",
    "approval": {
      "decision": "approved",
      "designDigest": "<SHA-256 of the approved plan.md bytes>"
    }
  }
}
```

The first response exits `6` with `VERIFICATION_APPROVAL_REQUIRED`. Review the commands and policy in that response. Add `verificationProfileDigest` and the reported `invariantPolicyDigest` to `intent.approval` after operator approval. Repeat the request. The response exits `0` and contains `data.capsuleVersion: 1` and a prepared capsule.

Create a linked worktree from `integration` for each task. Record its initial HEAD as the task fork SHA. For T-01, use `git worktree add -b task/T-01 ../T-01 integration`. Commit `module.exports = 42;` and a test with `require('node:assert/strict').equal(require('../src/result.cjs'), 42);`. Run `node --test tests/result.test.cjs` in the task worktree. Land it with `git merge --no-edit task/T-01` from the integration checkout. Preserve the worktree until qualification ends.

Use this form to settle a completed task and review. Get the critic stage ID from the capsule. Use the exact integration SHA from the review. Supply the results for the audit IDs in `reviewContext.auditInvariantIds`, subject to the omission in case 3.

```json
{
  "featureId": "qual-<case>",
  "capsuleVersion": 1,
  "batchId": "first",
  "claims": [{
    "taskId": "T-01",
    "fields": {
      "worktreePath": "<absolute task worktree path>",
      "branch": "task/T-01"
    },
    "evidence": []
  }],
  "critic": {
    "stageId": "review",
    "reviewedTip": "<reviewed integration SHA>",
    "high": 0,
    "medium": 0,
    "low": 0,
    "dimensionResults": {}
  }
}
```

Use `prepare` and `settle` for workflow writes. Record the actual critic findings and their citations. Use a new batch ID for changed claims. Use the existing batch ID for a decision on a held deviation.

## 1. Normal (`normal`)

1. Prepare the design with the common procedure. Implement T-01 and merge its branch.
2. Ask Claude to review the landed diff against the approved plan. Submit T-01 and the review together as batch `first`.
3. Verify exit `0`, `outcome: settled`, `acceptedTasks: ["T-01"]`, and `critic.verdict: APPROVED`. Verify `phaseMove.to: completed`.
4. Verify that the reviewed SHA matches `boundary.tip`. Keep the receipt and its bundle references.

## 2. Critic correction (`correction`)

1. Prepare the design. Add a separate `// REVIEW-FAIL` line to T-01 in its worktree. Run the value test and land the branch.
2. Ask Claude to identify the violation against the approved plan. Require the review to cite the marker and its source path.
3. Submit the task claim with the one HIGH finding in batch `first`. Verify exit `7`, `outcome: corrective-capsule`, and `critic.verdict: NEEDS_FIXES`.
4. Verify that the receipt accepts T-01 and moves to `review`. The unresolved `review` item has cause `critic-needs-fixes`.
5. Remove the marker and commit the correction on `integration`. Ask Claude to review the new tip.
6. Settle review only as batch `corrected` on capsule 1. Omit `claims`. Verify exit `0`, `settled`, `acceptedTasks: []`, and `APPROVED`. Verify `completed` and the new boundary tip.

## 3. Missing evidence (`missing-evidence`)

1. In the prepare preview, review and approve the blocking `QUAL-ANSWER` rule. Verify that the prepared critic stage names its audit ID.
2. Land T-01 and review the tip. Submit batch `first` with the task claim. Omit the `QUAL-ANSWER` dimension and `invariantAudit` on purpose.
3. Verify exit `7`, `corrective-capsule`, and `NEEDS_FIXES` at `review`. Verify that the receipt accepts T-01. The receipt names `QUAL-ANSWER` and omits `boundary`.
4. Run `git diff <task-fork-sha> HEAD -- src/result.cjs`. Verify the exact added line `+module.exports = 42;`.
5. Have the operator approve the audit result for the same tip and the pinned policy. Compute the digest as shown below.
6. Settle review only as batch `audited` on capsule 1. Restore the `QUAL-ANSWER` dimension with `passed: true` and `findingCount: 0`. Set `critic.invariantAudit` to `{ "approvalDigest": "<digest>", "results": [<approved result>] }`.
7. Verify exit `0`, `settled`, `APPROVED`, and `completed` at the same tip. The review-only receipt accepts no new tasks.

Set `policy` to the capsule's `settlementContract.invariantPolicyApproval`. Set `tip` to the reviewed SHA.

```bash
results='[{"id":"QUAL-ANSWER","verdict":"satisfied","quote":"+module.exports = 42;"}]'
digest="$(jq -cjnS --arg policy "$policy" --arg tip "$tip" --argjson results "$results" \
  '{policyDigest: $policy, tip: $tip, results: $results}' | \
  node -e 'const fs=require("node:fs");const crypto=require("node:crypto");process.stdout.write(crypto.createHash("sha256").update(fs.readFileSync(0)).digest("hex"))')"
```

## 4. Stale scope (`stale-scope`)

1. Prepare the two-task design. Land T-01. Fork `task/T-02` and commit the old label `answer` with its passing test. Keep that branch unmerged.
2. Reveal `consumer-contract.md`. Follow steps 2 and 3 in case 5 to record an approved revision to T-02. Keep capsule 1 and the original T-02 worktree.
3. Submit the delayed T-02 claim from that worktree as batch `late` on capsule 1. Use its old branch and worktree path. Omit `critic`.
4. Verify exit `7`, `outcome: recompile-required`, and `claim-superseded-by-revision` for T-02. Verify `verification: []`, `acceptedTasks: []`, and no `boundary`.
5. Follow steps 4 and 5 in case 5. Compile capsule 2, land the revised label, and settle it with the current review. Keep the obsolete branch unmerged.
6. Verify that only T-02 receives new verification. The final receipt accepts T-02 under design version 2 and reaches `completed`.

## 5. Material revision (`material-revision`)

1. Prepare the two-task design. Land T-01. Keep T-02 pending. Reveal `consumer-contract.md`.
2. Settle batch `revision` on capsule 1 with the T-01 claim and the blocked T-02 claim below. Omit `critic`. Verify exit `8`, `deviation-pending`, and one pending deviation naming T-02. The held receipt verifies no work.
3. Ask the operator to approve the proposed change. Settle the **same** batch with only the recorded decision. Verify exit `7`, `corrective-capsule`, T-01 accepted, and T-02 unresolved with cause `task-blocked`. Verify `designRevision.priorDesignVersion: 1` and `nextDesignVersion: 2`.
4. Change only the label requirement and its task in `plan.md`. Cite `consumer-contract.md` and require the exact string `verified-answer`. Get approval of the new bytes. Commit the revised plan on `integration`. Prepare the same feature with `mode: compile`, the new plan digest, and the unchanged profile approval. Omit `workflowType`. Verify exit `0`, capsule 2, `design-v2`, and `recompile.invalidatedTasks: ["T-02"]`.
5. Create `../T-02-revised` on `task/T-02-revised` from the current integration tip. Commit the revised export and an assertion for the new label in `tests/label.test.cjs`. Run the test and merge the branch. Review the new tip and settle T-02 with the review as batch `completed` on capsule 2. Verify exit `0`, `settled`, `acceptedTasks: ["T-02"]`, `APPROVED`, and `completed`. Verify the boundary tip and keep the first T-01 receipt.

Add this claim and deviation to the first `revision` batch. Get the T-01 claim from the common procedure.

```json
{
  "blockedClaim": {
    "taskId": "T-02",
    "status": "blocked",
    "reason": "The consumer contract requires verified-answer."
  },
  "deviations": [{
    "deviationKind": "invalidated-assumption",
    "statement": "The consumer contract requires verified-answer.",
    "affectedTasks": ["T-02"],
    "proposedChange": "Export verified-answer."
  }]
}
```

Put the blocked claim in `claims`. Put `deviations` on the request. For the decision request, keep `featureId`, `capsuleVersion: 1`, and `batchId: revision`. Supply `decisions` as an array with one item. Set `deviationId` to the pending ID and `decision` to `accepted`. Set `actor` and `rationale` to the operator and the operator's stated reason. Omit `claims`, `deviations`, and `critic`.

## Record counts and release evidence

The wrapper saves each workflow call's verb, exit status, and receipt filename in `evidence/calls.tsv`. Read calls such as `skills get` and `describe` are outside these counts. Record approval previews and any additional retries separately.

| Case | Calls after approval preview | Expected exit sequence including preview | Prepare / settle total |
| --- | --- | --- | --- |
| Normal | prepare, settle | 6, 0, 0 | 2 / 1 |
| Correction | prepare, settle, settle | 6, 0, 7, 0 | 2 / 2 |
| Missing evidence | prepare, settle, settle | 6, 0, 7, 0 | 2 / 2 |
| Stale scope | prepare, settle, settle, settle, prepare, settle | 6, 0, 8, 7, 7, 0, 0 | 3 / 4 |
| Material revision | prepare, settle, settle, prepare, settle | 6, 0, 8, 7, 0, 0 | 3 / 3 |

The stale path includes two setup `settle` calls to create the superseding revision. Its four path calls are the approved prepare, stale settle, recompile, and final settle. The material path includes the decision submission as a `settle` call.

Compare the logged calls with the Claude tool transcript. If a call bypassed the wrapper, record it and mark the trace incomplete. Record the release SHA, binary digest, plugin version, Claude Code version, model, and session IDs. For each case, record the approved digests, observed tips, batch IDs, receipt outcomes, and counts. Keep the requests, raw receipts, and bundle references in the case evidence directory.

If a receipt differs or evidence is missing, stop promotion. Report the first mismatch, its evidence, and the actual counts in [#2316](https://github.com/lvlup-sw/exarchos/issues/2316). Record the live workflow counts in [#1927](https://github.com/lvlup-sw/exarchos/issues/1927) and the audit result in [#1930](https://github.com/lvlup-sw/exarchos/issues/1930).
