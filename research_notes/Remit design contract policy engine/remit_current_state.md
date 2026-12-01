# Remit policy engine and Strategos contract types: current state (for epic #2348, workstreams E, F, P)

Read at commit `a26d13358`, worktree `epic-2348-validation-d47686`. All paths are relative to the worktree root.
`SC/` is short for `node_modules/@lvlup-sw/strategos-contracts/` (version 0.18.0, `SC/package.json:3`; pinned in `package.json:110`).
The Strategos `.d.ts` files are generated, so a line number there is for that generated file.
No test was run. Each fact comes from a read of the source. A statement under "Inferences" is reasoning, not an observed run.

## 1. Policy engine today: shapes, inputs, pinning, use at settle

### Takeaway
The engine is a diff-only pattern matcher. An invariant entry is the Strategos `InvariantEntry`; its `check` tree has three leaf kinds that all run one RE2 pattern over unified-diff text, and four combinators. Policy is pinned into `settlementContract.invariantPolicy` at prepare and is evaluated at settle only inside the critic stage, when a critic claim for the observed tip is present. The five shipped SDLC entries are all `mode: audit` and are skipped at bind time, so the default pinned policy has zero rules.

### Cited Findings

**Invariant entry shape**
- Remit does not define the wire shape. It re-exports the Strategos types: `export type { CheckNode, Enforcement, InvariantEntry as InvariantEntryV3 } from '@lvlup-sw/strategos-contracts';` — `src/architecture/invariant-schema.ts:7`.
- Remit adds only size limits (RE2 pattern problem, glob length) with `superRefine` over the generated schemas — `src/architecture/invariant-schema.ts:24-61`.
- The Strategos entry fields: `id`, `dimension`, `axis` (`substrate|authoring`), `cost-of-load` (`always-load|reference-only|archivable`), `applies-to: string[]`, `summary`, `citations?`, `references: string[]`, `phase-affinity?` (`delegate|plan|review|synthesize`), `workflow-affinity?` (`refactor|feature|debug|discovery|oneshot`), `state-affinity?`, `enforcement?`, `severity?`, `integrity-class?` (`substrate|authoring|sdlc|user`). The object is loose (extra keys pass) — `SC/dist/InvariantEntry.d.ts:2-59`.
- The Remit in-memory entry is a camelCase projection with two additions: `tier?: 'dev' | 'sdlc' | 'user'` and `raw: Record<string, unknown>` — `src/architecture/invariants-loader.ts:52-91`.

**CheckNode tree**
- `export type CheckNode = GrepLeaf | StructuralLeaf | HeuristicLeaf | AllOfNode | AnyOfNode | NotNode | ScopeNode;` — `SC/dist/CheckNode.d.ts:9`.
- Each leaf has the same fields: `kind` (`"grep"`, `"structural"` or `"heuristic"`), `pattern: string`, `"file-glob"?: string`, `threshold?: number`; strict objects — `SC/dist/GrepLeaf.d.ts:2-7`, `SC/dist/StructuralLeaf.d.ts:2-7`, `SC/dist/HeuristicLeaf.d.ts:2-7`.
- Combinators: `{ "all-of": CheckNode[] }` (`SC/dist/AllOfNode.d.ts:3-5`), `{ "any-of": ... }`, `{ "not": CheckNode }` (`SC/dist/NotNode.d.ts:3-5`), `{ "scope": CheckScope; "node": CheckNode }` (`SC/dist/ScopeNode.d.ts:4-7`). `CheckScope` is `{ "file-glob"?: string; phase?: string }` — `SC/dist/CheckScope.d.ts:2-5`.

**Enforcement modes, severity, scopes**
- Two modes: `{ mode: "check", check: CheckNode }` and `{ mode: "audit", "audit-prompt": string }` — `SC/dist/Enforcement.d.ts:2-8`.
- Severity: `{ default: blocking|advisory, "by-workflow"?: Record<string, ...>, "by-phase"?: Record<string, ...> }` — `SC/dist/InvariantSeverity.d.ts:2-15`.
- Override floors are a Remit concept: `export type OverrideFloor = 'none' | 'advisory' | 'disable' | 'immutable';` — `src/architecture/catalog-merge.ts:17`. The user layer cannot use the `INV-` and `SDLC-` id prefixes — `src/architecture/catalog-merge.ts:35`, `:59-60`.
- Catalog tiers: `dev` or `user` from `.remit.yml` `invariants.catalogs`, plus the compiled-in `sdlc` layer — `src/architecture/catalog-sources.ts:11-31`, `src/architecture/resolve-effective-catalog.ts:6-8`.
- Projection filter keys are phase, workflow type and touched files — `src/architecture/project-catalog.ts:30-60`.

**Evaluator semantics (what a check does)**
- A node passes when it produces zero findings. `all-of` concatenates child findings; `any-of` passes on the first passing child; `not` fails when its child passes; `scope` narrows the file glob and skips the subtree when its `phase` differs from the known current phase — `src/architecture/check-evaluator.ts:185-233`.
- `grep`: one or more matches is a violation. `structural` and `heuristic`: a match count above `threshold` (default 0) is a violation. The two kinds share one code path — `src/architecture/check-evaluator.ts:100-121`.
- A violating leaf returns one `PluginFinding` with a fixed severity: `{ source: 'enforcement:<kind>', severity: 'MEDIUM', file: effectiveGlob, message: "Check '<kind>' violated for pattern /<pattern>/" }` — `src/architecture/check-evaluator.ts:124-131`. `PluginFinding` is `{ source; severity; dimension?; file?; line?; message }` — `src/review/check-catalog.ts:33-40`. The leaf finding sets no `line` and names a glob, not a file.
- Patterns run on RE2 (no lookaround, no backreference), with limits of 1,000 characters, 1,000 instructions, 250,000,000 match units per search and a 2,000 ms deadline per run — `src/architecture/check-pattern.ts:17`, `:23`, `:30`, `:33`. A search over a limit throws `MatchBudgetExceededError` — `src/architecture/check-pattern.ts:76-88`.

**Inputs the evaluator reads**
- The only input is a unified diff string. `evaluateTree(node, diff, currentPhase?, budget)` — `src/architecture/check-evaluator.ts:244-251`.
- The diff is split into per-file sections by `diff --git` / `--- ` headers; the path is the post-image path from `+++ b/<path>` — `src/architecture/check-evaluator.ts:49-76`. A `file-glob` selects sections by that path — `src/architecture/check-evaluator.ts:88-94`.
- The evaluator reads no file on disk, no gate result, no test result and no task data. It has two callers: `src/verbs/gates/check-invariant-conformance.ts:274` and `src/verbs/settle/evaluate-policy.ts:101`.
- At settle the diff comes from `git diff --no-ext-diff --no-textconv --no-renames --submodule=short <base> <tip> -- :(literal)<paths>` — `src/utils/git-tree.ts:381-384`. The changed-path list comes from `git diff --name-status -z --no-renames <base> <tip>` — `src/utils/git-tree.ts:385-388`.

**How policy is pinned at prepare**
- `capturePolicySources` reads each registered catalog from the reviewed Git tree at the integration tip (not from the working files), with a 512 KiB limit, and records `{ kind: 'catalog', reference, revision, digest }` per rule id — `src/verbs/prepare/bind-policy.ts:27-63`. With no registered catalog it returns empty maps — `src/verbs/prepare/bind-policy.ts:34-35`.
- `bindInvariantPolicy` resolves the effective catalog at the critic step, and only when a critic step exists (`phase === undefined ? []`) — `src/verbs/prepare/bind-policy.ts:89-91`; the caller passes `phase: criticStep` — `src/verbs/prepare/handler.ts:1077`, `:1084-1089`.
- An entry with no `enforcement` is skipped — `src/verbs/prepare/bind-policy.ts:93`.
- A shipped (unregistered) entry in `audit` mode is skipped: `if (registered === undefined && entry.enforcement.mode === 'audit') continue;` — `src/verbs/prepare/bind-policy.ts:95`.
- A catalog rule takes `paths = entry.appliesTo`, and it is dropped when those paths do not intersect the batch file envelope — `src/verbs/prepare/bind-policy.ts:99-100`. The envelope is each task's `files` plus `testFiles` — `src/verbs/prepare/handler.ts:1086`.
- Effect: `advisory` when config sets `invariants.enforcement.review: advisory`; else `by-phase`, then `by-workflow`, then `default`, then `advisory` — `src/verbs/prepare/bind-policy.ts:103-105`.
- Task-level rules: each `task.policyChecks[]` becomes a rule with `source.kind: 'design'`, `paths: [...task.files, ...task.testFiles]`, `taskId`, `effect: 'blocking'`. It needs a critic stage — `src/verbs/prepare/bind-policy.ts:109-118`.
- Contradiction check: two blocking check rules with the same sorted paths where one tree is exactly `{ not: other }` refuse the prepare — `src/verbs/prepare/bind-policy.ts:122-132`.
- The policy is limited to 64 KiB and is tagged `evaluator: 'invariant-diff-v1'`; `scoped` is true when a catalog is registered or a design rule exists — `src/verbs/prepare/bind-policy.ts:133-135`.
- Pinned rule shape (verbatim): `{ id, summary, source: { kind: 'shipped'|'catalog'|'design', reference, digest, revision? }, paths: string[] (max 64), effect: 'blocking'|'advisory', taskId?, enforcement: { mode: 'check', tree: string } | { mode: 'audit', rubric: string } }` — `src/contract/capsule/invariant-policy.ts:6-33`. The check tree is stored as canonical JSON text — `src/verbs/prepare/bind-policy.ts:65-69`.
- Policy schema: `{ evaluator: z.literal('invariant-diff-v1'), scoped: boolean, rules: max 64 }` — `src/contract/capsule/invariant-policy.ts:35-39`.
- Approval digest: `contentDigest({ policy, profile: resolvedProfileDigest, definition, design, config })` — `src/verbs/prepare/handler.ts:1125-1128`.
- Operator approval: when any rule has a source other than `shipped`, prepare refuses with `VERIFICATION_APPROVAL_REQUIRED` unless `intent.approval.invariantPolicyDigest` equals that digest and the caller is a `local-operator`. The refusal prints the resolved policy as JSON — `src/verbs/prepare/handler.ts:1131`, `:1266-1277`. The intent field is optional — `src/verbs/prepare/intent.ts:11-12`.

**How settle uses it**
- `evaluatePinnedPolicy` returns `{}` when the capsule pins no policy — `src/verbs/settle/evaluate-policy.ts:47-48`.
- It is called in one place, and only when the batch has a critic claim, the capsule has that critic stage, `critic.reviewedTip === final.tip` and the claim has no `blockedReason` — `src/verbs/settle/handler.ts:1657-1669`. The base is the `baseCommit` of the first `taskVerification` entry — `src/verbs/settle/handler.ts:1660`.
- Scope check: `if (policy.scoped && paths.some(file => !envelope.has(file)))` gives the failure "Changed paths exceed the approved policy scope" — `src/verbs/settle/evaluate-policy.ts:55-59`.
- Per rule: matched paths are all changed paths when `rule.paths` is empty, else those that the rule paths match — `src/verbs/settle/evaluate-policy.ts:70`. A rule with no matched path is skipped unless it is a design rule — `:71`. An advisory audit rule is skipped — `:72`.
- Check rule: the tree is parsed again and run on the diff of the matched paths; any finding gives `outcome: 'failed'` with `detail` = the first finding message — `src/verbs/settle/evaluate-policy.ts:100-105`.
- Audit rule: it passes only with a local-operator audit whose `approvalDigest` equals `contentDigest({ policyDigest, tip, results })`, and an answer that quotes one exact line of the reviewed diff; `verdict: 'violated'` gives `failed`; anything missing throws and gives `unresolved` — `src/verbs/settle/evaluate-policy.ts:65-68`, `:89-98`, `:107-110`.
- A blocking rule that is not `passed` joins the failure string `"<id> <outcome>: <detail>"` — `src/verbs/settle/evaluate-policy.ts:112-116`.
- The failure fails the `check_invariant_conformance` leaf of the critic segment — `src/verbs/settle/critic-segment.ts:43-46`. That gives verdict `NEEDS_FIXES` and one `critic-needs-fixes` finding whose message includes the failure string — `src/verbs/settle/critic.ts:159-161`, `:170-171`, `:179-186`.

**Evidence that one evaluation returns**
- `InvariantEvidence` (verbatim fields): `policyDigest`, `base`, `tip`, `paths: string[]` (max 4096), `inputs: { ids: string[]; diff: string (max 524,288) }[]` (max 64), `results: { id; outcome: 'passed'|'failed'|'unresolved'; detail?: string (max 4,096) }[]` (max 64) — `src/contract/capsule/invariant-policy.ts:55-66`.
- Outcome values are three. There is no `not_applicable` value — `src/contract/capsule/invariant-policy.ts:63`.

**Shipped catalog entries and which bind**
- Five entries, all `mode: 'audit'`, all `integrity-class: 'sdlc'`, all `phase-affinity: ['review']` — `src/architecture/sdlc-catalog.ts:29-153`. The header states the reason: "Every entry is `mode: audit`, because SDLC conduct is a judgment about the workflow, not a property of a diff" — `src/architecture/sdlc-catalog.ts:10-12`.
  - SDLC-1 phase-observability, severity advisory — `:31-51`.
  - SDLC-2 tdd-discipline (test adequacy, test-after), blocking, advisory for oneshot — `:54-81`.
  - SDLC-3 review-gate-honesty, blocking — `:84-105`.
  - SDLC-4 branch-pr-discipline, blocking — `:108-127`.
  - SDLC-5 recovery-posture, advisory — `:130-151`.
- None of the five binds into the pinned policy, because of the skip at `src/verbs/prepare/bind-policy.ts:95`.
- The dev catalog `.remit/invariants.md` (registered in `.remit.yml:46-48`) has three `mode: check` entries and ten `mode: audit` lines (grep counts). The three checks are all `grep` leaves on added lines:
  - INV-13: `scope { file-glob: "src/verbs/**" }` over `any-of [grep '(merge|onboard).executed', not grep '(merge|onboard).requested']`; no severity block, so advisory — `.remit/invariants.md:285`, `:290-300`.
  - INV-14: `grep "\\n\\+[^\\n]*'reset', *'--hard'"`, `file-glob: "src/**"`, blocking — `.remit/invariants.md:334-337`, `:349-353`.
  - INV-16: `grep` for `new URL(import.meta.url).pathname`, `file-glob: "src/**"`, blocking — `.remit/invariants.md:747-750`, `:763-767`.

### Inferences
- The three leaf kinds differ only by name and by the `threshold` rule. No leaf reads syntax trees or program structure, although one is named `structural`. This matches the epic text "all three `CheckNode` leaf kinds are a pattern match on text".
- With no registered catalog and no task `policyChecks`, the pinned policy has `rules: []` and `scoped: false`, so settle evaluates nothing. This is the "default policy is empty" claim of workstream F.
- A dev-catalog check entry can fail to bind in practice. `bind-policy.ts:99-100` tests `entry.appliesTo` as path globs against the file envelope, and the dev catalog uses concept labels there (INV-14 lists `external-mutator-handlers`, `recovery-paths`, `error-discriminators` at `.remit/invariants.md:356-359`). A label that matches no file path drops the rule. I did not run a prepare to confirm this.
- Policy evaluation depends on a critic claim. A batch with no critic claim, or with a stale `reviewedTip`, produces no `InvariantEvidence` at all, so "a rule that did not run is `unresolved`, never absent" does not hold today.
- A skipped rule (`evaluate-policy.ts:71-72`) writes no result row, so the row set is a subset of the pinned rules.
- The settle scope check at `evaluate-policy.ts:55-59` is whole-batch (the union of all task files). It does not test one task against its own files.

### Gaps
- I did not trace how `phase` (the critic step id) maps to `phase-affinity: [review]` inside `resolveEffectiveCatalog`. The knowledge file says the critic stage resolves at `review` (`.remit/knowledge/semantic-plane.context.yaml:1042`).
- No test under `tests/` names `evaluatePinnedPolicy` or `evaluate-policy` (grep returned none). Three test files mention `invariantEvidence` or `invariantPolicy`: `tests/acceptance/two-call-feature.test.ts`, `tests/process/rc-workflow-calls.test.ts`, `tests/unit/verbs/settle/critic.test.ts`. I did not read them, so I cannot say whether a violated check invariant is asserted in a settle verdict.

## 2. Strategos contract types (0.18.0): exact definitions and what ships

### Takeaway
The package ships Zod schemas and TypeScript types only. It ships one helper function (`referenceRules`) and no evaluator of any kind: none for `CheckNode` and none for `ActionPredicateV1`. Remit imports only the invariant types and the workflow-definition and authority types. Remit imports nothing from the `Action*`, `Gate*`, `TestEvidence` or `DiffClassification` families.

### Cited Findings

**What the package ships**
- Description: "Zod schemas and TypeScript types for the Strategos workflow/ontology wire contract" — `SC/package.json:4`. `files: ["dist"]` — `SC/package.json:23-25`. Peer dependency `zod ^4.4.3` — `SC/package.json:39-41`.
- The only exported function in `dist` is `referenceRules(rules)`, which builds a `superRefine` for declared referential rules — `SC/dist/_references.d.ts:10-27`, `SC/dist/_references.js:65`. `WorkflowDefinitionV1Schema` uses it for the `GateStep.gateId` to `gates[].id` rule — `SC/dist/WorkflowDefinitionV1.js:34-46`.
- No JSON Schema file is in the npm package (a `find` for `*.json` other than `package.json` returned none). The README says JSON Schema is embedded as NuGet content — `SC/README.md:6-7`, `:405-408`.
- "No evaluator is shipped." (for the check DSL) — `SC/README.md:150`.
- No file in `dist` exports an evaluation function. The word `evaluat` occurs in `dist/*.js` only as the field `evaluatorKey` (`SC/dist/ActionCustomPredicateV1.js:11`) and in `MergeQueueMetaV1.js`.

**`Enforcement`, `InvariantEntry`, `CheckNode`**: see section 1 (`SC/dist/Enforcement.d.ts:2-9`, `SC/dist/InvariantEntry.d.ts:2-60`, `SC/dist/CheckNode.d.ts:9-10`).

**`ActionPredicateV1` and every variant**
- `export type ActionPredicateV1 = ActionTruePredicateV1 | ActionFalsePredicateV1 | ActionPropertyComparisonPredicateV1 | ActionLinkExistsPredicateV1 | ActionRelationHoldsPredicateV1 | ActionAllPredicateV1 | ActionAnyPredicateV1 | ActionNotPredicateV1 | ActionCustomPredicateV1;` — `SC/dist/ActionPredicateV1.d.ts:11`.
- `{ kind: "true" }` — `SC/dist/ActionTruePredicateV1.d.ts:2-4`. `ActionFalsePredicateV1` is the matching `false` arm (file present; not printed).
- `property-comparison`: `{ kind, property: { name: string; scalarKind: 'string'|'boolean'|'symbol'|'enum'|'integer'|'decimal'; isNullable: boolean; enumTypeName?: string }, operator, value: ActionLiteralV1 }` — `SC/dist/ActionPropertyComparisonPredicateV1.d.ts:2-47`.
- Operators: `equal`, `not-equal`, `less-than`, `less-than-or-equal`, `greater-than`, `greater-than-or-equal` — `SC/dist/ActionComparisonOperatorV1.d.ts:2-9`.
- Literals: `{kind:"null"}`, `{kind:"boolean", value: boolean}`, `{kind:"integer", value: string}`, `{kind:"decimal", value: string}`, `{kind:"string", value: string}`, `{kind:"enum", typeName, memberName}`, `{kind:"symbol", value: string}` — `SC/dist/ActionLiteralV1.d.ts:2-23`. Integer and decimal values are canonical strings — `SC/README.md:384-385`.
- `link-exists`: `{ kind: "link-exists", linkName: string }` — `SC/dist/ActionLinkExistsPredicateV1.d.ts:2-5`.
- `relation-holds`: `{ kind: "relation-holds", relationName: string, linkPath: string[] }` — `SC/dist/ActionRelationHoldsPredicateV1.d.ts:2-6`.
- `all`: `{ "kind": "all"; "predicates": Array<ActionPredicateV1> }` — `SC/dist/ActionAllPredicateV1.d.ts:3-6`. `any` is the matching arm. `not`: `{ "kind": "not"; "predicate": ActionPredicateV1 }` — `SC/dist/ActionNotPredicateV1.d.ts:3-6`.
- `custom`: `{ kind: "custom", evaluatorKey: string (min 1), arguments: ActionLiteralV1[], readSet: ActionResourceV1[] }` — `SC/dist/ActionCustomPredicateV1.d.ts:2-40`, `SC/dist/ActionCustomPredicateV1.js:11`.
- "Unknown predicate discriminators are invalid, never an implicit custom predicate." — `SC/README.md:385-386`.

**`ActionGuaranteeV1`, `ActionRequirementV1`, `ActionContractV1`**
- `ActionGuaranteeV1`: `{ predicate: ActionPredicateV1; expression: string; description?: string }` (loose) — `SC/dist/ActionGuaranteeV1.d.ts:2-8`.
- `ActionRequirementV1`: `{ predicate; expression: string; strength: 'hard'|'soft'; description?: string }` — `SC/dist/ActionRequirementV1.d.ts:2-12`.
- `ActionContractV1`: `{ subject: { domainName; objectTypeName }; name: string; description?; requires: ActionRequirementV1[]; ensures: ActionGuaranteeV1[]; touches: ActionResourceV1[]; authority?: { coordinates: { axis; level }[]; sourceAuthorities?: string[] }; inverse?: { domainName; objectTypeName; actionName }; idempotent: boolean; boundWorkflow?: string }` — `SC/dist/ActionContractV1.d.ts:2-54`. `idempotent` is required.
- `ActionResourceV1` (the element of `touches` and of `readSet`): a union on `kind` of `property`, `link`, `event`, `external`, each `{ kind, name: string }` — `SC/dist/ActionResourceV1.d.ts:2-14`. No arm is a file path or glob.
- `ActionSubjectV1`: `{ domainName: string; objectTypeName: string }` — `SC/dist/ActionSubjectV1.d.ts:2-5`.
- `ActionCatalogV1`: `{ actions: ActionContractV1[] }` — `SC/dist/ActionCatalogV1.d.ts:2-56`. `ProofCatalogV1`: `{ schemaVersion: "1.0"; catalogId; contentHash?; actions: ActionCatalogV1; authorities?: ... }` — `SC/dist/ProofCatalogV1.d.ts:2-61`.

**`GateDeclaration` and reliability**
- `GateDeclaration`: `{ class: GateClass; id: string; reliability?: GateReliability }` — `SC/dist/GateDeclaration.d.ts:2-20`.
- `GateClass`: `typecheck | lint | scoped_test | full_suite | mutation_adequacy | merge_gate | llm_judge | rules` — `SC/dist/GateClass.d.ts:2-11`.
- `GateReliability`: `{ fpr: number; sampleSize: int; asOf: string; source: string }` — `SC/dist/GateReliability.d.ts:2-7`.
- "Gate declarations are consumer-plane data — the generated saga does not consume them" — `SC/README.md:322-325`.

**`TestEvidence`, `DiffClassification`**
- `TestEvidence`: `{ type: "test"|"build"|"typecheck"|"manual"; output: string; passed: boolean }` — `SC/dist/TestEvidence.d.ts:2-6`.
- Related: `TestRef { name; file }` (`SC/dist/TestRef.d.ts:2-5`); `TestResultSummary { passed: int; failed: int; coverage?: number }` (`SC/dist/TestResultSummary.d.ts:2-6`); `TaskTestResultData { taskId; passed; failed; coverage? }` (`SC/dist/TaskTestResultData.d.ts:2-7`).
- `DiffClassification`: enum `docs | test_only | refactor | feature | infra | schema | config | mixed` — `SC/dist/DiffClassification.d.ts:2-11`. It is a bare enum. The package ships no classifier.

**`WorkflowDefinitionV1` and steps**
- Top-level keys: `schemaVersion: "1.0"`, `name`, `steps`, `transitions`, `branchPoints`, `loops`, `forkPoints`, `failureHandlers`, `approvalPoints`, `gates?`, `diagnosticForks?`, `contentHash?`, `authority?`, `entryStepId?`, `terminalStepId?` — `SC/dist/WorkflowDefinitionV1.d.ts:3-137`.
- `StepDefinition = SkillStep | HandlerStep | GateStep | DelegateStep | ApprovalStep` — `SC/dist/StepDefinition.d.ts:7`.
- Common step slots (shown on `GateStep`): `kind`, `stepId`, `stepName`, `instanceName?`, `isTerminal`, `runtime?` (`remit|strategos|remote`, `SC/dist/StepRuntime.d.ts:2-6`), `configuration?`, `action?: ActionReferenceV1`, `completion?: ActionGuaranteeV1`, `authority?: AuthorityRequirementV1`, `inputs?`/`outputs?: TypedContractRefV1` (`{ schemaId }`), `stepType`; `GateStep` adds `gateId?` — `SC/dist/GateStep.d.ts:8-23`, `SC/dist/HandlerStep.d.ts:8-22`, `SC/dist/SkillStep.d.ts:8-22`, `SC/dist/TypedContractRefV1.d.ts:2-4`.
- `TransitionDefinition`: `{ transitionId; fromStepId; toStepId; isDefault }` — `SC/dist/TransitionDefinition.d.ts:2-7`. The kernel transition carries no condition.
- `ValidationDefinition`: `{ predicateExpression: string; errorMessage: string }` — `SC/dist/ValidationDefinition.d.ts:2-5`.

**Agwf diagnostics**
- `AgwfCode` is a closed enum of 44 codes from `AGWF001` to `AGWF050` (005-008, 011 and 013 are absent) — `SC/dist/AgwfCode.d.ts:2-47`. Each entry type is `{ id; severity; summary; remediation; since }` with literal values, for example `SC/dist/AgwfEntryImportReliabilityBearingGate.d.ts:2-8`.
- AGWF033 (error): "Imported gate declaration carries reliability"; remediation: "Gate reliability enters a definition only from measured telemetry, never from authored JSON, so the workflow is rejected" — `SC/dist/AgwfEntryImportReliabilityBearingGate.d.ts:3-6`.
- AGWF030 (error): "Imported validation predicate is not supported" — "A declarative validation predicate carries no re-bindable executable body" — `SC/dist/AgwfEntryImportRejectedValidationPredicate.d.ts:3-6`.
- AGWF032 (error): "Imported gate id does not resolve" — `SC/dist/AgwfEntryImportDanglingGateId.d.ts:3-6`.
- AGWF022 (warning): "Declared-but-inert step configuration" — `SC/dist/AgwfEntryDeclaredButInert.d.ts:3-6`.
- AGWF040 (error): "Workflow step action reference is invalid" — `SC/dist/AgwfEntryWorkflowActionReferenceInvalid.d.ts:3-6`. AGWF042 (error): "Workflow contract cannot be proved statically" — `SC/dist/AgwfEntryWorkflowContractUnprovable.d.ts:3-6`.
- The full list of summaries by code was read from each `SC/dist/AgwfEntry*.d.ts` (`summary` literal on line 5 of each file). The other codes cover naming, forks, loops, compensation, proof catalogs and import rejections.

**What Remit imports today**
- Invariant types: `src/architecture/invariant-schema.ts:2`, `:7`.
- `WorkflowAuthorityV1`, `WorkflowAuthorityStatementV1Schema`, `WorkflowAuthorityV1Schema`, `WorkflowDefinitionV1Schema` — `src/contract/capsule/remit-capsule.ts:13-18`.
- `WorkflowDefinitionV1(Schema)` only — `src/contract/capsule/capsule-references.ts:15`, `src/contract/capsule/prepared-bundle.ts:2`, `src/verbs/prepare/pin-definition.ts:11`, `src/verbs/prepare/prepared-record.ts:11-13`, `src/workflow/definitions/extension.ts:22-25`, `src/workflow/definitions/built-in.ts:17`, `src/verbs/settle/handler.ts:22`. `WorkflowAuthorityV1` — `src/verbs/prepare/bind-knowledge.ts:5`.
- A grep of `src/**/*.ts` for `ActionPredicateV1`, `ActionGuaranteeV1`, `ActionContractV1`, `ActionRequirementV1`, `GateDeclaration`, `GateReliability`, `DiffClassification`, `TestEvidence`, `GateClassSchema` and `llm_judge` returned no line.

### Inferences
- `ActionPredicateV1` reads three kinds of thing about one subject: scalar properties (by name and scalar kind), links (by name) and relations over a link path. It has no path, glob, set-membership, count or "for all items" form. A rule over a list (for example "every changed public file has a changed test") needs either a precomputed scalar property or a `custom` predicate.
- `ActionContractV1.touches` is a list of ontology resources (`property|link|event|external` with a `name`). The epic uses `touches` as file scope; the type has no file arm, so file paths would go into `name` strings of some arm by a Remit convention.
- `ActionContractV1` requires `subject`, `name`, `requires`, `ensures`, `touches` and `idempotent`. A plan task has no `idempotent` or `subject` today (see section 4).
- Because the package is Zod-only and loose (`$loose` objects), Remit can attach extra keys to these objects without a schema failure. Whether that is acceptable is a design choice, not a fact.
- AGWF033 is a rule of the Strategos import front-end. The Zod schema itself accepts a `reliability` block (`SC/dist/GateDeclaration.d.ts:14-19`); nothing in the npm package rejects it.

### Gaps
- I did not print `ActionFalsePredicateV1.d.ts`, `ActionAnyPredicateV1.d.ts`, `AnyOfNode.d.ts`, `DelegateStep.d.ts`, `ApprovalStep.d.ts` or `StepConfigurationDefinition.d.ts`. Their shapes are stated by analogy with the sibling files.
- The TypeSpec sources and doc comments are not in the npm package, so the intended meaning of `relationName`, `linkPath` and `scalarKind: symbol` is not documented in what Remit can read locally.
- I did not check the Strategos repository for a .NET predicate evaluator. The task was limited to the local package.

## 3. Settle facts: what evidence settle holds, and who established each one

### Takeaway
Settle holds a mix of facts it observes itself (Git names, diffs, heads, ancestry, gate runs, suite run, policy results) and facts the agent claims (result fields, critic counts, dimension results, deviations, rationale, document paths). The facts are spread over several ad hoc types. There is no single typed "subject with properties and links", and no diff classification.

### Cited Findings

**Claimed by the agent in the settle batch**
- Task claim: `{ taskId; status?: 'failed'|'blocked'|'skipped'; reason?; fields: Record<string, unknown>; evidence: { kind: string; ref: string }[]; rationale?: { delegatedDecision; statement }[] }` — `src/verbs/settle/adjudicate.ts:181-208`.
- Result fields the capsule declares for each task: `worktreePath` (string, required), `branch` (string, optional), then each `TaskCompletedData` field that settle does not derive — `src/verbs/prepare/compile-capsule.ts:300-316`. From the event schema those are `acceptanceTestRef?`, `artifacts?`, `duration?`, `implements?`, `tests?: {name, file}[]`, `files?: string[]` — `src/events/schemas.ts:664-679`. A dependent task also declares `forkCommit` (required) — `src/verbs/prepare/compile-capsule.ts:669-672`.
- `evidence` and `verified` are derived by settle, not claimed: "If a runtime returns them, the runtime certifies its own work." — `src/verbs/prepare/compile-capsule.ts:286-291`.
- A rationale "grants nothing: settlement runs the same gates for a task with one and for a task without one" — `src/verbs/settle/adjudicate.ts:177-179`.
- Critic claim: `{ stageId; reviewedTip; high; medium; low; blockedReason?; dimensionResults?: Record<string, { passed: boolean; findingCount: number }>; invariantAudit?: InvariantAuditReview; pluginFindings?: Record<string, unknown>[] }` — `src/verbs/settle/critic.ts:15-31`.
- Audit review inside the critic claim: `{ approvalDigest; results: { id; verdict: 'satisfied'|'violated'|'insufficient'; quote? }[] }` — `src/contract/capsule/invariant-policy.ts:44-51`.
- Deviations: `{ deviationKind; statement; affectedTasks?; proposedChange? }` — `src/verbs/settle/adjudicate.ts:213-218`. Allowed kinds are `invalidated-assumption` and `missing-context`; the first is material — `src/verbs/prepare/compile-capsule.ts:56`, `:63`.
- Decisions (operator): `{ deviationId; decision: 'accepted'|'rejected'; actor; rationale }` — `src/verbs/settle/types.ts:63-68`.
- Document claims list produced paths; settle checks that each path exists at the claimed head — `src/verbs/settle/types.ts:124-138`.

**Observed by Remit itself**
- Changed-file list for the batch: `git diff --name-status` between the base commit and the integration tip, statuses `A|M|D|T` only, sorted, max 4096 — `src/verbs/settle/evaluate-policy.ts:14-33`, `:52-54`. It is produced only in the policy path (critic stage).
- Policy diffs: the unified diff text per matched path set, retained in `InvariantEvidence.inputs[].diff` — `src/verbs/settle/evaluate-policy.ts:78-86`.
- Policy results: `InvariantEvidence.results[]` — `src/verbs/settle/evaluate-policy.ts:73`, `:111`.
- Task worktree observation: toplevel, repository, branch, head, `holdsBase`, `dirtyPaths` — used by `src/verbs/settle/settle-scope.ts:101-131`, `:172-175` and `src/verbs/settle/handler.ts:1138-1145`.
- Verification coordinate per task: `{ protocolVersion: '1'; taskId; capsule; repository; rootBaseCommit; diffBaseCommit; observedHeadCommit; blockers[] }` — `src/contract/capsule/remit-capsule.ts:435-440`, built at `src/verbs/settle/handler.ts:1134-1186` with ancestry checks (`:1154-1159`).
- Per-task gate runs. The `task-completion` runbook runs, in order: `check_contract_drift` (stop), `check_mock_boundary` (continue, advisory), `check_integration_suite` (stop), `check_static_analysis` (stop), `task_complete` (stop) — `src/runbooks/definitions.ts:21-68`. The verification policy decides which gates apply: low and medium run static analysis; high adds the integration suite; a boundary-touching task adds contract drift, and mock boundary for medium or high — `src/workflow/verification-policy.ts:37-72`.
- Gate row: `gate.executed` data is `{ gateName: string; layer: string; passed: boolean; duration?; details?: Record<string, unknown> }` — `src/events/schemas.ts:698-704`. Details can carry `commit`, `reason`, `category`, `taskId`, `attemptNumber` and more — `src/events/schemas.ts:687-696`.
- Gate carrier verdict: `'pass' | 'fail' | 'indeterminate'` and completeness `'complete' | 'degraded'` — `src/verbs/gates/gate-utils.ts:268`, `:278`, `:285-288`.
- Task verification outcome that adjudication reads: `{ kind: 'verified' } | { kind: 'already-complete' } | { kind: 'failed'; failedLeaf: string; message: string }` — `src/verbs/settle/adjudicate.ts:420-423`.
- Integration suite at the tip: `IntegrationAttemptOutcome` is `passed|failed` with `attemptBinding` and `evidenceDigest`, or `refused|pending` — `src/verbs/settle/integration-attempts.ts:96-100`. The integration record keeps `{ ref; tip; observedAt; attemptBinding?; suiteEvidenceDigest? }` — `src/verbs/settle/settlement-bundle.ts:111-119`.
- Critic segment leaves: `check_security_scan` (advisory), `check_invariant_conformance` (stop), `check_review_verdict` (stop) — `src/runbooks/definitions.ts:87-103`; leaf outcome `'passed' | 'failed' | 'advisory'` — `src/verbs/settle/critic.ts:37-41`.
- Evidence references: adjudication asks `evidenceResolves(evidence)`, defined as "a recorded row of the cited kind exists on the stream, and every blob it names is intact" — `src/verbs/settle/adjudicate.ts:442-446`. Admissible kinds are the gate classes of the four ladder gates — `src/verbs/prepare/compile-capsule.ts:319-330`.

**Test evidence**
- The only `TestEvidence`-shaped value is `TaskCompletedData.evidence: { type: 'test'|'build'|'typecheck'|'manual'; output: string; passed: boolean }`, declared locally in Remit — `src/events/schemas.ts:669-673`. It has the same three fields as Strategos `TestEvidence` (`SC/dist/TestEvidence.d.ts:2-6`) but is not imported from it.
- The claimed `tests: { name; file }[]` field (`src/events/schemas.ts:677`) has the shape of Strategos `TestRef` and is agent-claimed.

**Critic judgments**
- Verdict rule: `computeVerdict` over the claimed counts; a failed dimension forces `NEEDS_FIXES` — `src/verbs/settle/critic.ts:103-106`. The pinned rule is `{ rule: 'compute-verdict-v1', maxHigh: 0, blockOnReason: true }` — `src/contract/capsule/remit-capsule.ts:183-189`.
- Settle judges the critic only when `claim.reviewedTip` equals the observed integration tip — `src/verbs/settle/critic.ts:145-156`.
- Recorded judgment: `{ stageId; stepId; verdict: 'APPROVED'|'NEEDS_FIXES'|'BLOCKED'; tip; dimensions?: Record<string, boolean> }` — `src/verbs/settle/critic.ts:53-60`.

**Requirement coverage**
- `evaluatePlanCoverage(snapshot)` returns the plan validation, the sorted `implements` edges `{ taskId, requirementId }`, and advisories — `src/workflow/design-record/plan-checks.ts:13-34`.
- `UNIMPLEMENTED_REQUIREMENT` is one finding code of `validateDesignRecord`: "Requirement X has no implementing task." — `src/workflow/design-record/validate.ts:105`.
- It runs at prepare bootstrap as the `check_plan_coverage` plan gate — `src/workflow/design-record/bootstrap-plan.ts:102-107`.
- At settle, the `implements` field of a task result is an agent claim (`src/events/schemas.ts:675-676`). I found no settle code that compares claimed `implements` with the plan.

**Findings and outcomes**
- 27 finding kinds — `src/verbs/settle/adjudicate.ts:25-53`. Each has one class of `stale | refuse | hold | unresolved` — `src/verbs/settle/adjudicate.ts:79-107`.
- A finding is `{ kind; subject; at; message }` — `src/verbs/settle/adjudicate.ts:146-153`.
- Outcomes and their rules: `settled`, `rejected`, `deviation-pending`, `recompile-required`, `corrective-capsule`, `accepted-with-rationale` — `src/verbs/settle/adjudicate.ts:257-279`.
- Census (the denominator): `{ claims; requiredResults; fields; evidence; deviations; verification; decisions }` — `src/verbs/settle/adjudicate.ts:532-542`.

### Inferences
- Observed by Remit: changed paths, diffs, heads, ancestry, worktree state, gate verdicts, suite verdict, policy check results, document path existence. Claimed by the agent: every task result field (including `files`, `tests`, `implements`, `artifacts`), critic counts and dimension results, plugin findings, rationale, deviations.
- An audit-mode policy result is a hybrid: the verdict is claimed by the critic, and Remit checks only that the quoted line exists in the observed diff and that a local operator approved the digest.
- The facts live in different places: stream rows (`gate.executed`, `task.completed`), the adjudication context, the settlement bundle and `InvariantEvidence`. A fact model for `property-comparison` or `link-exists` would have to be built; nothing today projects these facts into named scalar properties and links, except the edge-condition fact fields of section 7.
- No per-task changed-file list exists as a fact. The only changed-file list is batch-wide (base to integration tip) and exists only when the critic policy path runs.

### Gaps
- `DiffClassification`: nothing in `src` computes or stores a diff class (grep returned no use). This fact is absent, not partial.
- I did not read `src/verbs/settle/task-standing.ts`, `settlement-reads.ts` or the body of `verifyTask` (`src/verbs/settle/handler.ts:791`), so the exact per-gate data that settle keeps beyond the `gate.executed` row is not listed here.
- At `src/verbs/settle/handler.ts:2553-2554` an immutable-compiler capsule starts with an empty `observations` map, while `coordinateFor` (`:1138`) reads `observations`. I did not trace where the map is filled for immutable capsules.
- At `src/verbs/settle/handler.ts:2546` the shape pass for immutable capsules uses `evidenceResolves: () => true`. I did not confirm whether a later pass uses a real resolver (`:1473` suggests `checkedEvidence` does).

## 4. Typed plan and tasks; scope escape

### Takeaway
A plan task declares files, test files, risk tier, a boundary flag, a test layer, free-text acceptance lines, requirement ids and optional policy checks. Acceptance is prose. No per-task scope-escape check exists; the only file-scope check is batch-wide and runs only with a scoped policy at the critic stage.

### Cited Findings
- `DesignTaskSchema` fields (verbatim names): `id`, `title`, `implements: DR-n[]`, `blockedBy`, `files` (min 1), `testFiles`, `riskTier: 'low'|'medium'|'high'`, `boundaryTouching: boolean`, `testLayer: 'acceptance'|'integration'|'unit'|'property'`, `acceptance: string[]` (min 1), `instructions`, `parallelizable`, `knowledgeSlice?`, `policyChecks?` (max 16) — `src/workflow/design-record/schema.ts:21-36`.
- Requirement ids match `/^DR-[1-9][0-9]*$/` — `src/workflow/design-record/schema.ts:8`.
- A high-risk task must list test files — `src/workflow/design-record/schema.ts:42-44`.
- `policyChecks[]` item: `{ id; summary; enforcement: { mode: 'check', check: Record<string, unknown> } | { mode: 'audit', 'audit-prompt': string } }` — `src/contract/capsule/invariant-policy.ts:14-21`. Prepare validates the check with the catalog `EnforcementSchema` — `src/verbs/prepare/bind-policy.ts:117`.
- Plan: `{ version: 1; workflow?; requirements: DR-n[] (min 1); tasks (min 1, unique ids) }` — `src/workflow/design-record/schema.ts:65-73`. A requirement definition is `{ id; title; span; bodySpan }` (prose with source spans) — `src/workflow/design-record/schema.ts:85-90`.
- Plan validation codes include `DUPLICATE_REQUIREMENT`, `UNLISTED_REQUIREMENT`, `UNKNOWN_IMPLEMENTS`, `MISSING_REQUIREMENT_DEFINITION`, `UNIMPLEMENTED_REQUIREMENT`, `SELF_DEPENDENCY`, `UNKNOWN_DEPENDENCY`, `PARALLEL_FILE_CONFLICT` — `src/workflow/design-record/validate.ts:77-120`.
- In the capsule, a task carries `taskContext`: `taskId`, `title`, `instructions`, `files` (min 1, max 64), `testFiles`, `acceptance` (strings), `riskTier`, `boundaryTouching`, `testLayer`, `blockedBy`, `source { reference; digest; span }`, `resultContractRef`, `knowledgeSlice`, `boundKnowledge?` — `src/contract/capsule/remit-capsule.ts:150-164`. `implements` is not in `taskContext`.
- Scope escape, batch-wide: `evaluate-policy.ts:55-59` (see section 1). It runs only when `policy.scoped` is true.
- "Scope" in `settle-scope.ts` means worktree identity, not files: nine rules with causes `unobservable`, `not-a-worktree-root`, `other-repository`, `the-checkout`, `on-the-base-branch`, `other-branch`, `base-not-held`, `uncommitted-changes`, `shared-worktree` — `src/verbs/settle/settle-scope.ts:46-55`, `:179-195`. The finding kind is `worktree-out-of-scope` — `src/verbs/settle/adjudicate.ts:876-880`.
- A grep of `src` for `taskContext.files` / `taskContext.testFiles` outside prepare found one use: the envelope at `src/verbs/settle/evaluate-policy.ts:55`.
- The plan check `PARALLEL_FILE_CONFLICT` compares the declared files of parallel tasks at plan time — `src/workflow/design-record/validate.ts:114-123`.

### Inferences
- A task that edits a file declared by another task of the same batch passes the scope check, because the envelope is the union.
- A task with no critic stage in its workflow, or a batch with no registered catalog and no `policyChecks`, gets no file-scope check at all.
- `acceptance` has no machine-checkable form. Nothing links an acceptance line or a requirement id to a gate, a check or a test.

### Gaps
- I did not read `partition-tasks.ts` or `task-risk.ts`, so any derived task attribute there is not listed.
- I did not check whether a gate (for example static analysis) restricts itself to the declared files of the task.

## 5. Capsule sections: `settlementContract` and digests

### Takeaway
`settlementContract` holds the required results, per-task verification terms, the repository scope, the pinned verification profile with its approval digest, the invariant policy with its approval digest, and the integration ref. All digests are SHA-256 over canonical JSON.

### Cited Findings
- `CapsuleSettlementContractSchema` fields: `requiredResults: string[]`, `verificationMode?: 'immutable-task-diff-v1'`, `skipPhases?`, `taskVerification?: Record<taskId, …>`, `scope?`, `verificationProfile?`, `verificationProfileApproval?`, `invariantPolicy?`, `invariantPolicyApproval?`, `integration?: { ref }` — `src/contract/capsule/remit-capsule.ts:498-526`.
- Task verification terms: `{ riskTier; boundaryTouching; baseRef; baseCommit? }` — `src/contract/capsule/remit-capsule.ts:466-473`. "A task that names its own tier or base at claim time chooses what judges it. Thus settlement reads the terms from the pinned capsule." — `:463-464`.
- Scope: `{ repository; checkout; configDigest }` — `src/contract/capsule/remit-capsule.ts:448-454`.
- Verification profile: `{ toolchains; tests { globs; support; probe }; staticAnalysis; integration { command; report: 'exit-code'|'vitest-json'; failureExitCodes }; contract { codegen; diff; typecheck }; boundaryChecks; firstParty }` — `src/workflow/verification/profile.ts:224-240`. A term can be `{ state: 'unresolved', reason }` — `src/workflow/verification/profile.ts:93-95`.
- Other capsule sections that decide a verdict: `contracts.taskResults`, `contracts.evidenceKinds`, `contracts.deviationEnvelope`, `settlementContract.requiredResults`, `settlementContract.taskVerification` — `src/verbs/settle/adjudicate.ts:10-11`; schema at `src/contract/capsule/remit-capsule.ts:320-327`.
- Stages: `task-batch`, `single-agent`, `verify`, `document` (with `fact`), `critic` (with `reviewContext`), `boundary` — `src/contract/capsule/remit-capsule.ts:227-243`. `reviewContext` is `{ acceptance; invariantIds; auditInvariantIds?; resultContractRef: 'critic-result-v1' }` — `:202-209`.
- `graph.completionPredicate` is `{ condition: EdgeConditionNode; declares: { fields; events } }` — `src/contract/capsule/remit-capsule.ts:262-269`. Prepare fills it with the fixed `TASKS_COMPLETE_CONDITION` — `src/verbs/prepare/compile-capsule.ts:546`, `:661-664`.
- Digest function: `createHash('sha256').update(canonicalJson(document), 'utf8').digest('hex')` — `src/contract/capsule/capsule-digest.ts:17-19`. `capsuleDigest(capsule)` is the same function over the whole capsule — `:22-24`.
- Policy approval digest inputs: `{ policy, profile, definition, design, config }` — `src/verbs/prepare/handler.ts:1125-1128`. Profile digest: `contentDigest(verificationProfile)` — `src/verbs/prepare/handler.ts:1075`.
- Rule source digests: a catalog rule uses the SHA-256 of the catalog file bytes plus the Git object id as `revision` — `src/verbs/prepare/bind-policy.ts:49-51`, `:58`. A shipped rule uses `contentDigest(entry.raw)` — `:97`. A design rule uses the design snapshot digest — `:116`.
- Provenance sources include `plan-tasks` and `authority` digests — `src/verbs/prepare/compile-capsule.ts:609-610`.
- The prepare operation id is `prepare:${contentDigest(inputs)}` — `src/verbs/prepare/handler.ts:1232`.

### Inferences
- A change to any policy rule, to the profile, the definition, the design or the config changes `invariantPolicyApproval`. The digest covers the whole policy, so it cannot say which rule changed or whether the change weakens the policy.
- The policy is inside the capsule, so `capsuleDigest` also covers it.

### Gaps
- The revision diff of #2341 ("refuses a weakened policy") has no code here. I found no comparison of two policies by strength.
- I did not read `src/contract/capsule/capsule-references.ts`, which holds the non-structural capsule rules.

## 6. Receipt: per-rule and per-check content; "how established"

### Takeaway
The receipt has no per-rule section. Policy results live only in the settlement bundle as `invariantEvidence`. No field states how a result was established (no proof class); the nearest signals are scattered.

### Cited Findings
- `SettlementReceipt` fields: `operationId`, `streamId`, `capsule`, `outcome`, `acceptedTasks`, `unresolved?`, `findings`, `adjudicated`, `requestDigest`, `tailSequence`, `verification?`, `bundleRefs?`, `round?`, `pendingDeviations?`, `decisions?`, `designRevision?`, `phaseMove?`, `critic?`, `boundary?`, `judgedStages?` — `src/verbs/settle/types.ts:177-239`. The output schema names the same fields — `src/verbs/settle/schemas.ts:179-244`.
- Per-task trace in the receipt: `{ taskId; outcome: 'verified'|'already-complete'|'failed'; operationId?; failedLeaf?; message?; bundleRefs?; qualifiers? }` — `src/verbs/settle/types.ts:43-51`.
- Trace qualifiers: `{ gate; mark: 'degraded'; advisorySkips }` or `{ gate; mark: 'skipped'; discriminant?; reason? }` — `src/verbs/settle/types.ts:27-29`. "The receipt holds it. The settlement bundle does not" — `:40-41`.
- Receipt critic: `{ stepId; verdict; tip; dimensions?: Record<string, boolean> }` — `src/verbs/settle/types.ts:109-114`.
- The settlement bundle adds `claims`, `deviations`, `integration?`, `criticClaim?`, `invariantEvidence?`, `documentClaims?` — `src/verbs/settle/settlement-bundle.ts:146-200`. The handler copies the critic segment's evidence into the bundle — `src/verbs/settle/handler.ts:2023`.
- A violated blocking rule reaches the receipt only as text inside a `critic-needs-fixes` finding message — `src/verbs/settle/critic.ts:170-171`, `:180-185`.
- Signals about how a result was established: `enforcement.mode` (`check` or `audit`) and `source.kind` on the pinned rule (`src/contract/capsule/invariant-policy.ts:7`, `:23-24`); the retained diff input per rule group (`:60`); trace `outcome` and `qualifiers` (above); gate carrier `completeness` (`src/verbs/gates/gate-utils.ts:278`).

### Inferences
- "Every pinned rule has a row in the receipt, with its proof class" (epic acceptance) needs a new receipt section. Today the rows are in the bundle, are a subset of the rules, and carry no class.
- A reader of the receipt alone cannot list which rules passed.

### Gaps
- I did not read `remit export` or `describe` to see whether they surface `invariantEvidence` from the bundle.

## 7. Workflow edge-condition IR and completion rules (workstream E context)

### Takeaway
The edge-condition IR is a closed AST of four leaf kinds and three connectives over named scalar facts and observed events, with a pure three-valued evaluator. The capsule completion predicate uses this IR. The Strategos kernel slot `completion: ActionGuaranteeV1` is not used.

### Cited Findings
- Node kinds: `eventObserved`, `factPresent`, `factEquals`, `counterCompare`, `all`, `any`, `not` — `src/contract/ir/admission-ir.ts:61-69`.
- Verbatim type: `{ kind: 'eventObserved'; event: string } | { kind: 'factPresent'; field: string } | { kind: 'factEquals'; field: string; value: string | number | boolean } | { kind: 'counterCompare'; field: string; op: 'lt'|'lte'|'eq'|'gte'|'gt'; value: number } | { kind: 'all'; operands } | { kind: 'any'; operands } | { kind: 'not'; operand }` — `src/contract/ir/admission-ir.ts:72`, `:86-102`. Strict Zod schema at `:108-127`.
- A condition travels with a declaration `{ fields: Record<name, 'string'|'number'|'boolean'>; events: string[] }` — `src/contract/ir/admission-ir.ts:133-138`.
- Runtime mirror and compiler: `src/workflow/admission/edge-condition.ts:26-35`, `:83`, `:497-511`.
- Evaluator: pure, total, three-valued (`'true' | 'false' | 'indeterminate'`), Kleene strong logic; an absent field is `false` for `factPresent` and `indeterminate` for `factEquals` and `counterCompare` — `src/workflow/admission/edge-condition-evaluate.ts:7-10`, `:21`, `:39-59`. Facts are `{ fields: Record<string, string|number|boolean>; events: string[] }` — `:33-36`.
- Declared fact fields include `validation.testsPass`, `validation.docsUpdated`, `implementation.complete`, `tasks.allComplete`, `reviews.allPassed`, `reviews.anyFailed`, `synthesis.boundaryReached`, `tasks.count`, `planReview.revisionCount` and more; one event, `synthesize.requested` — `src/workflow/admission/built-in-workflow-ir.ts:88-125`.
- The task-batch completion rule: `all [ counterCompare tasks.count gte 1, factEquals tasks.allComplete true ]` — `src/workflow/admission/built-in-workflow-ir.ts:138-144`, exported at `:152`.
- Edge verdict in the receipt: `{ transitionId; to; verdict: 'allow'|'deny'|'indeterminate'; falseFacts: string[] }` — `src/workflow/decide/decide.ts:19-24`.
- Definitions are JSON kernel documents with a Remit extension: `src/workflow/definitions/{feature,debug,refactor,oneshot,discovery}.workflow.json`. The extension edge has `route?: EdgeConditionNode` and `obligation: none | { kind: 'gate'; gateId; presence: EdgeConditionNode } | { kind: 'approval'; approvalClass; minimumApprovals; presence }` — `src/workflow/definitions/extension.ts:74-100`.
- In the five definition files, the keys `"completion"` and `"gates"` each occur 0 times; `"gateId"` occurs 2, 3, 2, 8 and 11 times (grep counts for discovery, feature, oneshot, refactor, debug).
- Sizes of the code that E removes: `edge-condition.ts` 547 lines, `edge-condition-evaluate.ts` 151, `edge-condition-select.ts` 94, `decide/*.ts` 1,140 in total, `definitions/step-locator.ts` 310 (from `wc -l`).

### Inferences
- The edge-condition IR and `ActionPredicateV1` overlap: `factEquals` and `counterCompare` map to `property-comparison`, and `all|any|not` map one to one. `eventObserved` and `factPresent` have no direct `ActionPredicateV1` arm (the closest are `link-exists` or a null comparison on a nullable property). This is a mapping observation, not a design.
- The existing evaluator returns three values. Strategos defines no evaluation semantics for `ActionPredicateV1`, so whether a missing property is `false` or `indeterminate` is undefined by the contract.
- The `gateId` values in the Remit extension are Remit-local ids in the extension, not `GateStep.gateId` references to a kernel `gates[]` list, because no file has a `"gates"` key.

### Gaps
- I did not read `projectStateToFacts` (`src/workflow/admission/legacy-state-translation.ts`), so I cannot list how each fact field is derived from stream state.
- I did not read `step-locator.ts` beyond its header, which says a capsule completion is located from the step exit condition (`src/workflow/definitions/step-locator.ts:6`, `:59`).

## 8. Anything that measures gate reliability or flags a vacuous check

### Takeaway
Nothing in `src` measures gate reliability today. The former `gate_reliability` view is retired. A few local signals mark a gate result as degraded or skipped, and the settlement census records a denominator, but no code flags a policy check as vacuous.

### Cited Findings
- `gate_reliability` is in the retired action list — `src/registry/retired-actions.ts:194`. The knowledge file records its retirement with ten other analytic views — `.remit/knowledge/semantic-plane.context.yaml:1200`.
- The per-task kill-probe gate left the policy table: `RETIRED_VERIFICATION_GATE_NAMES = ['check_test_adequacy']`, "The source-revert kill probe left the table on 2026-11-25" — `src/workflow/verification-policy.ts:27-31`.
- Gate completeness: a carrier states `complete` or `degraded`, and a degraded one names each advisory check with no verdict — `src/verbs/gates/gate-utils.ts:278`, `:291-303`. Settle copies this into trace `qualifiers` — `src/verbs/settle/types.ts:22-29`.
- A skipped gate reads as `indeterminate`, not as a pass — `src/verbs/gates/gate-utils.ts:383`.
- An unresolved profile term makes its gate fail closed with the discriminant `profile-unresolved` — `src/workflow/verification/profile.ts:33-34`, `:92-95`.
- The settlement census exists to tell an empty pass from a clean pass: "Zero findings over zero claims and zero findings over forty claims are different facts." — `src/verbs/settle/settlement-bundle.ts:62-66`; type at `src/verbs/settle/adjudicate.ts:532-542`.
- SDLC-2 asks a reviewer whether each test "can actually fail (not vacuous)". It is an audit prompt, and it does not bind — `src/architecture/sdlc-catalog.ts:75-80`, `src/verbs/prepare/bind-policy.ts:95`.
- The policy contradiction check is the only static check over rule content — `src/verbs/prepare/bind-policy.ts:122-132`.
- `ReliabilityState = 'reliable' | 'degraded' | 'unknown'` in `src/workflow/admission/requirement-context.ts:46` is about projection freshness, not gate reliability — `:43-44`, `:56-61`.
- The Strategos `GateReliability` record (`fpr`, `sampleSize`, `asOf`, `source`) is not imported anywhere in `src` (section 2).

### Inferences
- A check rule whose pattern can never match (for example a `file-glob` that selects no section) passes silently. `sectionBodiesInScope` returns an empty list and `grep` then finds no match — `src/architecture/check-evaluator.ts:88-94`, `:105-106`. Nothing reports that the rule saw zero input.
- A design rule with no matched path is evaluated on an empty diff (`src/verbs/settle/evaluate-policy.ts:71`, `:78-79`) and passes unless its tree is a `not`.
- The epic line "Reliability is measured, never authored … stays out until telemetry exists" is consistent with the code: there is no telemetry for it.

### Gaps
- I did not search `tools/` or `tests/` for seeded-violation or vacuity guards of the seven censuses that workstream F names. That is outside the `src` policy path.

## 9. Workstream P assumptions: EXISTS, PARTIAL or ABSENT

### Takeaway
Most of P's building blocks are absent as code. What exists is the text-rule family, the pinning and approval mechanics, plan-time requirement coverage, and the Strategos schemas as types.

### Cited Findings
- **Text rule as a `CheckNode` on the diff: EXISTS.** `src/architecture/check-evaluator.ts:244-251`; `src/verbs/settle/evaluate-policy.ts:100-105`.
- **Evidence rule as an `ActionGuaranteeV1`: ABSENT.** The pinned rule union has only `check` and `audit` (`src/contract/capsule/invariant-policy.ts:23-24`, `:32`); the policy tag is the literal `'invariant-diff-v1'` (`:36`); no `src` file imports `ActionGuaranteeV1` (section 2).
- **`ActionPredicateV1` evaluator: ABSENT.** Strategos ships none (`SC/dist/_references.d.ts:27` is the only function; `SC/README.md:150`); Remit has none (grep, section 2). Remit has a different evaluator for its own IR (`src/workflow/admission/edge-condition-evaluate.ts:39-44`).
- **Settle facts as one typed subject with scalar properties and links: ABSENT.** Facts are held in separate types (section 3). The nearest thing is the flat `EdgeConditionFacts` `{ fields; events }` of workflow state — `src/workflow/admission/edge-condition-evaluate.ts:33-36`.
- **Gate outcomes as facts: PARTIAL.** They exist as `gate.executed` rows and `TaskVerificationOutcome` (`src/events/schemas.ts:698-704`, `src/verbs/settle/adjudicate.ts:420-423`), not as named properties.
- **`TestEvidence` as a fact: PARTIAL.** A local type of the same shape exists on `task.completed` (`src/events/schemas.ts:669-673`); the Strategos type is not imported.
- **`DiffClassification` as a fact: ABSENT.** No classifier and no use (section 3 Gaps).
- **Task scope as a fact: PARTIAL.** `taskContext.files` and `testFiles` are pinned (`src/contract/capsule/remit-capsule.ts:153-154`); a per-task observed changed-file list does not exist (section 4).
- **`custom` predicate with a closed evaluator table: ABSENT.** No table keyed by `evaluatorKey` exists in `src`.
- **Plan task as an `ActionContractV1`: ABSENT.** The task is `DesignTaskSchema` (`src/workflow/design-record/schema.ts:21-36`). It has no `subject`, `requires`, `ensures`, `touches`, `authority` or `idempotent`.
- **Scope escape from `touches`: PARTIAL.** A batch-wide path check exists and runs only with a scoped policy at the critic stage (`src/verbs/settle/evaluate-policy.ts:55-59`).
- **`requires` with `hard` blocks and `soft` advises: ABSENT** as task preconditions. The near concepts are `blockedBy` task dependencies (`src/workflow/design-record/schema.ts:25`) and rule `effect: 'blocking' | 'advisory'` (`src/contract/capsule/invariant-policy.ts:30`).
- **Requirement names the check, guarantee or gate that proves it: ABSENT.** A requirement links only to tasks through `implements` (`src/workflow/design-record/schema.ts:24`).
- **prepare flags a requirement with no rule: ABSENT.** Prepare flags a requirement with no implementing task (`UNIMPLEMENTED_REQUIREMENT`, `src/workflow/design-record/validate.ts:105`; gate at `src/workflow/design-record/bootstrap-plan.ts:104`).
- **Proof class on each receipt row (`GateDeclaration` class): ABSENT.** No receipt rows per rule (section 6). Remit gate classes are a different vocabulary: `static-analysis`, `integration-suite`, `security-scan`, `review-verdict`, `contract-drift`, `mock-boundary`, `invariant-conformance` (`src/registry/internal-steps.ts:97`, `:145`, `:177`, `:219`, `:262`, `:325`, `:410`) and phase classes (`src/verbs/gates/gate-provider-registry.ts:23-42`). The Strategos classes are `typecheck | lint | scoped_test | full_suite | mutation_adequacy | merge_gate | llm_judge | rules` (`SC/dist/GateClass.d.ts:2-11`).
- **Receipt lists requirements that only `llm_judge` proves: ABSENT.**
- **Operator approves the pinned policy with the plan at prepare: EXISTS** for a policy with a non-shipped rule (`src/verbs/prepare/handler.ts:1131`, `:1266-1277`). A policy of shipped rules only needs no policy digest (`:1131`).
- **Revision diff refuses a weakened policy (#2341): ABSENT.** A changed policy changes the digest and needs a new approval (`src/verbs/prepare/handler.ts:1125-1128`); nothing compares strength.
- **Every pinned rule writes a row of `passed|failed|unresolved|not_applicable` (workstream F): PARTIAL.** Three outcomes exist; `not_applicable` does not; skipped rules write no row; no critic claim means no rows (`src/contract/capsule/invariant-policy.ts:63`; `src/verbs/settle/evaluate-policy.ts:71-72`; `src/verbs/settle/handler.ts:1657-1669`).
- **Default `mode: check` rules (workstream F), including one evidence rule: ABSENT.** All five shipped entries are `audit` (`src/architecture/sdlc-catalog.ts:44-146`).
- **Stage done rule in the kernel slot `completion: ActionGuaranteeV1` (workstream E): ABSENT.** The slot exists in the type (`SC/dist/GateStep.d.ts:17`) and no definition file uses it (section 7). The done rule today is `graph.completionPredicate` in the edge-condition IR (`src/contract/capsule/remit-capsule.ts:262-269`).
- **Strategos 0.18.0 for `StepDefinition`, `GateDeclaration`, `TestEvidence` (workstream E): PARTIAL.** The package is at 0.18.0 (`package.json:110`) and `WorkflowDefinitionV1` (which contains `StepDefinition`) is used; `GateDeclaration` and `TestEvidence` are not imported (section 2).

### Inferences
- The epic statement "Remit does not use the `Action*` contract family" is correct for the Strategos types. Remit has an unrelated local module `src/registry/action-contract.ts` (resource kinds `stream|path|worktree|git-ref`, host obligations; `:13-31`), so the name "action contract" is already taken locally.
- The epic's "No new rule language and no new leaf kind in Remit" meets a real limit: `ActionPredicateV1` has no list, path or glob form, and `touches` has no file arm (section 2 Inferences).
- The knowledge file's "Kernel published and consumed as @lvlup-sw/strategos-contracts 0.14.0" (`.remit/knowledge/semantic-plane.context.yaml:320`) is stale against `package.json:110` (0.18.0). The epic already lists this as a fact to correct.

### Gaps
- Open, with no code to read: the name and shape of the settle "subject" (`domainName`, `objectTypeName`), the list of scalar properties and links, the evaluator semantics for an absent property, the encoding of file scope in `touches`, and the mapping from Remit gate classes to the Strategos `GateClass` enum.
- I did not read `content/` skill text in detail. Seven skills mention `invariantPolicyDigest`, `invariantAudit` or `policyChecks` (`content/delivery/skills/delegate/SKILL.md`, `content/delivery/skills/delegate/references/worked-example.md`, `content/delivery/skills/oneshot/SKILL.md`, `content/design/skills/discover/SKILL.md`, `content/governance/skills/onboard/SKILL.md`, `content/remediation/skills/debug/SKILL.md`, `content/remediation/skills/refactor/SKILL.md`). Their wording of the operator approval step was not checked against the code.
