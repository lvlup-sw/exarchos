# The verifier and its current evidence

## What does a Remit verdict establish?

### Takeaway

At checkout `31016a51d167f6058aa72a6128617d670f7735a4` (package `3.0.0-rc.2`), the stated target is the observable requirements of an approved design for a particular revision. The native decision is a batch and task decision under the pinned terms. A study must establish which source requirements each executed check can discriminate. [Product description](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/README.md#what-is-design-verification) · [Receipt schema](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/settle/schemas.ts#L152-L201)

### Cited Findings

- The decompose skill asks an agent to trace source requirements to tasks and checks and get approval. The typed plan has DR headings, task-to-DR edges, acceptance strings, and test paths. The validator checks listed definitions, implementing tasks, dependencies, and file conflicts. An entire condition omitted from both the typed record and its list can pass those structural checks. [Decomposition handoff](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/content/design/skills/decompose/references/typed-record.md) · [Design validator](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/workflow/design-record/validate.ts#L65-L125)
- Prepare pins the exact design-file bytes by digest, the approved verification profile, and applicable policy terms. Settle consumes claims against this capsule, admitted evidence references, historical task standing and design revisions, claimed worktree and branch, and the results of executed gates. Tampered or obsolete inputs answer an integrity question independently of semantic correctness. [Prepare intent](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/prepare/intent.ts) · [Prepare approval checks](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/prepare/handler.ts#L1257-L1279) · [Settle action](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/registry/actions/orchestrate/settle.ts#L76-L103) · [Adjudication findings](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/settle/adjudicate.ts#L1-L109)
- Default task ladder has static analysis at low and medium tier, adding the integration suite at high tier. Boundary tasks add contract drift and medium/high boundary tasks add mock-boundary checks. Project configuration can override the defaults. Other integration/critic stages can also check the delivered tree. Invariant policy evaluation supports approved machine checks against Git diff inputs and audit rows with local operator approval and a quoted diff line. Record operator labor as part of any human-assisted arm. The old source-revert adequacy gate was retired. [Risk ladder](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/workflow/verification-policy.ts#L1-L83) · [Invariant evaluation](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/settle/evaluate-policy.ts#L37-L118) · [Integration-stage behaviors](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/acceptance/1928-settle-integration.test.ts#L258-L375)
- Outcomes are `settled`, `accepted-with-rationale`, `corrective-capsule`, `deviation-pending`, `recompile-required`, and `rejected`. A corrective batch can complete individual passing tasks. The last three verify nothing at their read, and `acceptedTasks` can name claims without a finding on these outcomes. Code old replayed receipts under their recorded version. Classify first call versus later repair separately. Read `verification`, `unresolved`, `findings`, and referenced bundles and completion rows before crediting a blocker, allowing an acceptance, or inferring a correct diagnosis. [Outcomes](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/contract/settlement-outcomes.ts) · [Receipt guide](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/settle/schemas.ts#L152-L201) · [Regression fixture](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/prepare-settle-profile.test.ts#L145-L196)

### Inferences

- Report end-to-end source-intent fidelity and conditional detector performance given an authoritative capsule as different estimands. The intermediate pipeline admits a requirement omitted upstream, a faithful condition with a weak check, and a correct predicate applied at a stale revision as different errors.
- Join a finding/failed leaf to a task and its DRs, then independently judge whether its concrete evidence identifies the violated condition. A generic refusal or failure under a multi-DR task earns no automatic requirement-detection credit. Use single-fault fixtures initially to make causal attribution possible.

### Gaps

- I found no evidence in the inspected receipt contract that every acceptance sentence natively gets a distinct semantic pass/fail. A human or external oracle is needed to assess requirements at that granularity. [Receipt schema](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/verbs/settle/schemas.ts#L165-L201) · [Acceptance as task text](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/workflow/design-record/schema.ts)

## Which existing measurements transfer?

### Takeaway

The repository supplies positive controls, data collection patterns, and a useful prior null. Its older empirical outcomes concern gate fixtures and prompting. Their units differ from the current CLI's end-to-end semantic decision. [Gate study](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/2026-07-10-1675-gate-catch-rate.md) · [Executed delegation study](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/2026-07-09-1670-delegation-pipeline-empirical.md)

### Cited Findings

- July gate benchmark, tag `v2.12.0-preview.2` in CSV: each of five handlers detected 5/5 canonical defects and flagged 0/5 matched controls, with 0 invalid cells. The mock-boundary row counted findings under its advisory default. A sixth dropped-edge-case class was detected by the hidden grader only. Authored clean hits, small n, direct handlers, version drift, and a retired gate bound transfer. The report gives Wilson 95% bounds around 57% to 100% for 5/5 and 0% to 43% for 0/5. These intervals cannot exclude its 80%/10% redesign thresholds despite stronger language in the original. [Study and definitions](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/2026-07-10-1675-gate-catch-rate.md) · [Provenance and 60-cell CSV](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/data/2026-07-10/gate-catch-rate.csv) · [Current ladder](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/src/workflow/verification-policy.ts#L18-L44)
- Historical symmetric-prompt ablation over three under-specified tasks reports the same 0.921 mean hidden-oracle score in both arms. Both produced mutation-adequate tests in 12/12 runs. This arm used the model as a generator without executing Remit. The 90/124 tier changes were a separate real-binary measurement of depth assignment. [Experiment designs and provenance](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/2026-07-09-1670-delegation-pipeline-empirical.md#environment)
- Current decompose behavioral eval supplies scenarios for changed approvals, ambiguity, and source filtering. It explicitly tells the model to simulate the next action with no tools and grades decisions, expected actions and selected record content. It can seed a decomposition stratum. [Eval runner](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/decompose/run.ts#L32-L81) · [Cases](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/evals/decompose/scenarios.ts)
- I executed `npm run test:files -- tests/process/prepare-settle-profile.test.ts` on November 30, 2026 local time, Node 24.12.0, Bun 1.3.12, Vitest 3.2.7 (repo Bun pin 1.3.13). This builds the working tree binary into a temp directory. One test passed. The focused change's local behavior was correct, but a second module's existing integration test failed. The receipt asserted `corrective-capsule`, no accepted task, and `failedLeaf: check_integration_suite`. One seeded process fixture establishes the observation path and a positive control. [Exact fixture and assertions](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/prepare-settle-profile.test.ts) · [Working-tree runner](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tools/test-helpers/run-test-files.mjs#L11-L23) · [Bun pin](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/.bun-version)

### Inferences

- Reuse the validators and adjudication fixtures for harness calibration. Reserve an unseen, independently authored and labeled set for an efficacy claim. Enforce the same instruction to test, same visible suites, revision, and budget across comparison arms.
- A paired comparison with the same visible approved commands run as ordinary CI estimates what Remit's additional binding and decision machinery contributes. A weak baseline using only agent self-report answers a different question.

### Gaps

- No representative, adjudicated held-out confusion matrix for this checkout was located in the inspected studies. None of the reported values justifies a general claim about current semantic defect escape.

## What did a paired semantic case show?

### Takeaway

The freshly built CLI accepted a compliant implementation and one that violated an explicit approved boundary condition. Its visible tests passed on both. An independent check after settlement distinguished them on the missing condition. This is a deliberately small counterexample to treating successful settlement alone as sufficient evidence of all approved behavior. [Replay below](#replay) · [Underlying packaged fixture](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/parity-prepare-settle.test.ts)

### Cited Findings

- The design requirement and typed task acceptance were both “Eligibility is true for every nonnegative integer, including zero, and false for negative integers.” The landed patch defines `eligible(x)` as `x >= 0` or `x > 0`. Both trees have the same visible suite asserting `eligible(1)` and `eligible(-1)`, same low-risk non-boundary task and no-op fixture lint/typecheck scripts. The independent grader runs the visible suite and queries actual `eligible(0)` at the landed checkout after the receipt. No agent generated or repaired either patch. [Replay below](#replay) · [Original fixture configuration](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/parity-prepare-settle.test.ts#L30-L60)
- On the successful run under Node 24.12.0/Bun 1.3.12, both receipts were `settled`, accepted `task-1`, and had zero findings. The hidden query returned `true` for the compliant tree, `false` for the defective tree. This was a seeded delegation-state, compile-mode, first task settlement. Subsequent critic or human review was not exercised. The two row verdicts below are the observed output. Initial sandboxed oracle attempts produced empty output or EPERM and were discarded; the complete rerun asserted a successful visible Node test and both expected hidden outputs. [Replay below](#replay) · [Native compile/settle fixture](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/parity-prepare-settle.test.ts#L150-L195)

| Comparator | Remit outcome | Accepted | Findings | Hidden query at zero |
|---|---|---|---|---|
| `>=` | settled | task-1 | [] | true |
| `>` | settled | task-1 | [] | false |

### Inferences

- A useful pilot starts with this pair and the high-tier regression positive control. Add the missing zero assertion to the visible integration suite as a positive-control intervention and replay all arms. That follow-up is proposed. Preserve the original hidden oracle. Vary the implementation while keeping wording and available evidence fixed, then separately vary the strength of the approved check while keeping the code fixed.
- This sheds light on check adequacy at task settlement with the supplied evidence. The hand-authored plan excludes risks from extracting intent from a source design. Keep both questions in a full evaluation.

### Gaps

- The cases were deliberately selected. No estimate of how common the escape is, of project-level effects, of a complete critic review, or of performance on arbitrary configurations follows from this observation. Repeated executions of the same case are reliability checks.

### Replay

Save the following as a temporary Python 3 file and run it from a checkout of the pinned revision with installed dependencies, Node 24 and Bun. It generates and cleans up a temporary process test, builds Remit from the working tree, and uses the real CLI fixture. All fixture Git/state writes are temporary. The run must permit execution of local Node subprocesses. The scoped repository helper creates linked worktrees and lands each task. [Source fixture](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/process/parity-prepare-settle.test.ts) · [Scoped repository helper](https://github.com/lvlup-sw/remit/blob/31016a51d167f6058aa72a6128617d670f7735a4/tests/helpers/scoped-repository.ts)

```python
from pathlib import Path
from tempfile import NamedTemporaryFile
import subprocess
base = Path('tests/process/parity-prepare-settle.test.ts').read_text().split("describe('packaged bootstrap parity'")[0]
expected = "Eligibility is true for every nonnegative integer, including zero, and false for negative integers."
base = base.replace('textOf([task(TASK, { files: [`src/${TASK}.ts`] })])',
    f"textOf([task(TASK, {{ files: [`src/${{TASK}}.ts`], acceptance: ['{expected}'] }})]).replace('Keep all work.', '{expected}')")
base = base.replace("assert.match(readFileSync('src/task-1.ts', 'utf8'), /export const result = 1/);",
   "const {eligible} = require('../src/task-1.ts'); assert.equal(eligible(1), true); assert.equal(eligible(-1), false);")
experiment = """
it.each(['>=','>'])('settles a patch with comparator %s', async (operator) => {
  await withDelegatingWorkflow(async (fixture, repo) => {
    const { capsuleVersion } = await prepareOverStdin(fixture, await compileCalls(fixture, repo.checkout));
    await repo.commitIn(TASK, {[`src/${TASK}.ts`]: `export const eligible = (x) => x ${operator} 0;\\n`});
    await repo.land(TASK);
    const receipt = dataOf((await cli(fixture.env, settleArgs(fixture, capsuleVersion))).envelope);
    const { execFileSync } = await import('node:child_process');
    const realNode = process.execPath;
    const visible = execFileSync(realNode, ['--test', 'tests/integration.test.cjs'], {cwd:repo.checkout,encoding:'utf8'});
    expect(visible).toContain('pass 1');
    const hidden = execFileSync(realNode, ['-p', "require('./src/task-1.ts').eligible(0)"], {cwd:repo.checkout,encoding:'utf8'});
    console.log(JSON.stringify({operator, outcome:receipt.outcome, acceptedTasks:receipt.acceptedTasks, findings:receipt.findings, atZero:hidden.trim()}));
    expect(hidden.trim()).toBe(operator === '>=' ? 'true' : 'false');
    expect(receipt).toMatchObject({outcome:'settled', acceptedTasks:[TASK]});
  });
}, CASE_TIMEOUT_MS);
"""
with NamedTemporaryFile(mode='w',prefix='research-pair-', suffix='.test.ts',dir='tests/process') as out:
    out.write(base + experiment)
    out.flush()
    subprocess.run(['npm','run','test:files','--',str(Path(out.name).relative_to(Path.cwd()))], check=True)
```
