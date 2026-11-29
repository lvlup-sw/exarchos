/**
 * The internal step table. It holds the contracts of the checks that settle runs as steps of its segments.
 * The registry does not hold these steps, so MCP, the CLI, describe and the compiled contract do not show them.
 * The segment compiler, the delegated evidence kinds of prepare and the severity wrapper read this table.
 * The walkers that need owners, emissions, effects or gate classes read the registry with this table added.
 *
 * A call of a step name through the CLI or MCP gets the refusal of its row in the retired-action table.
 * In process, handleOrchestrate and the segments that settle runs through the executor reach the steps.
 */
import { coercedNonnegativeInt, coercedPositiveInt, coercedRecord } from '../coerce.js';
import { unregisteredActionOutputSchema, withCappedShape } from '../output-schema-declaration.js';
import { CheckInvariantConformanceOutputSchema } from '../verbs/gates/check-invariant-conformance-schema.js';
import { z } from 'zod';
import { TaskVerificationCoordinateSchema } from '../contract/capsule/exarchos-capsule.js';
import { declared, none, withActionContract, type ActionContract } from './action-contract.js';
import { LOCAL_MUTATION, validateAction } from './annotations.js';
import { DELEGATE_PHASES, REVIEW_PHASES, ROLE_LEAD, ROLE_TEAMMATE, STACK_PHASES } from './phases.js';
import { TOOL_REGISTRY } from './tools.js';
import type { CompositeTool, ContractedToolAction, ToolAction } from './types.js';

/** The tool that owns each internal step. The leaves of a segment name this tool, and the handler table of settle belongs to it. */
export const INTERNAL_STEP_TOOL = 'exarchos_orchestrate';

/** A step declaration before its contract is attached. */
type InternalStepDraft = Omit<ContractedToolAction, 'actionContract'>;

function withContract(
  action: InternalStepDraft,
  partial: {
    readonly requires?: ActionContract['requires'];
    readonly ensures: ActionContract['ensures'];
    readonly needs: ActionContract['needs'];
    readonly resources?: ActionContract['touches']['resources'];
    readonly replay: ActionContract['replay'];
    readonly emissions?: ActionContract['emissions'];
  },
): ContractedToolAction {
  return withActionContract(
    action,
    {
      requires: partial.requires ?? none('this action does not consume a prior resolved gate or approval floor'),
      ensures: partial.ensures,
      needs: partial.needs,
      touches: {
        frame: 'single-machine',
        resources: partial.resources ?? none('this action does not address a stream, path, worktree, or git-ref'),
      },
      executionAuthority: { kind: 'local' },
      replay: partial.replay,
      emissions: partial.emissions ?? none('this action appends no catalog events'),
    },
    { annotations: action.annotations },
  );
}

function contracted(action: InternalStepDraft, contract: unknown): ContractedToolAction {
  return withActionContract(action, contract, { annotations: action.annotations });
}

/**
 * The eight internal steps. The task-completion and task-fix segments run the first five kinds of step.
 * The critic segment runs the security scan, the invariant conformance and the review verdict.
 */
export const INTERNAL_STEPS: readonly ContractedToolAction[] = Object.freeze([
  withContract({
    name: 'check_static_analysis',
    description:
      'Run static analysis gate (lint + typecheck) and persist canonical subject-bound evidence. ' +
      'A run with a taskId and no repoRoot scans nothing and records a repo-root-missing skip.',
    schema: z.object({
      coordinate: TaskVerificationCoordinateSchema.optional(),
      featureId: z.string().min(1),
      /**
       * The text names the params of the static-analysis step of the completion runbooks. The registry cannot import
       * the runbooks, so a test compares the two.
       */
      taskId: z
        .string()
        .optional()
        .describe(
          'The task that the run records its verdict for. task_complete counts only a passing run with this taskId. ' +
            "The task-completion runbook binds taskId, repoRoot 'auto' and worktreePath.",
        ),
      branch: z.string().optional(),
      baseBranch: z.string().optional(),
      repoRoot: z.string().optional(),
      /**
       * The handler passes it to `resolveRepoRoot`, so `repoRoot: 'auto'` resolves the agent's worktree.
       * Without this declaration, dispatch refuses the field before the handler sees it.
       */
      worktreePath: z.string().optional(),
      skipLint: z.boolean().optional(),
      skipTypecheck: z.boolean().optional(),
    }),
    phases: REVIEW_PHASES,
    roles: ROLE_LEAD,
    gate: { blocking: true, dimension: 'D2', gateClass: 'static-analysis' },
    /** It runs `npm run lint` and `npm run typecheck`, which exceed the 2s heartbeat threshold on a large repo. */
    longRunning: true,
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'admission.evidence-recorded' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('fs:read', 'mcp:exarchos', 'shell:exec'),
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'repoRoot' },
      { kind: 'worktree', selector: 'worktreePath' },
      { kind: 'git-ref', selector: 'branch' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared(
      { event: 'admission.evidence-recorded', condition: 'always', owner: 'orchestrate', role: 'primary' },
      { event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' },
    ),
  }),
  withContract({
    name: 'check_integration_suite',
    description:
      'Run the resolved integration command and judge its exit code: 0 passes, a ' +
      'configured failure code fails, any other end is indeterminate and blocks. ' +
      'A report format is opt-in and folds file-LOAD failures into the count (#1329). ' +
      'A leaf of the high-tier task segment; the policy skips it at lower tiers. ' +
      'Also the cumulative backstop between merges: set repoRoot to the integration ' +
      'worktree (or "auto" for the calling delegation\'s worktree). Persists ' +
      'subject-bound evidence. Do NOT use for one task\'s scoped tests: run ' +
      'them in the task worktree.',
    schema: z.object({
      coordinate: TaskVerificationCoordinateSchema.optional(),
      featureId: z.string().min(1),
      repoRoot: z.string().optional(),
      worktreePath: z.string().optional(),
      taskId: z.string().optional(),
      branch: z.string().optional(),
      baseBranch: z.string().optional(),
      riskTier: z.enum(['low', 'medium', 'high']).optional(),
      boundaryTouching: z.boolean().optional(),
    }).strict(),
    phases: STACK_PHASES,
    roles: ROLE_LEAD,
    gate: { blocking: true, dimension: 'D2', gateClass: 'integration-suite' },
    /** It runs the full test suite, which exceeds the 2s heartbeat threshold on a real repo. */
    longRunning: true,
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'admission.evidence-recorded' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('fs:read', 'mcp:exarchos', 'shell:exec'),
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'repoRoot' },
      { kind: 'worktree', selector: 'worktreePath' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared(
      { event: 'admission.evidence-recorded', condition: 'always', owner: 'orchestrate', role: 'primary' },
      { event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' },
    ),
  }),
  withContract({
    name: 'check_security_scan',
    description: 'Run security pattern scan on diff. Emits gate.executed event with dimension D1.',
    schema: z.object({
      featureId: z.string().min(1),
      diffContent: z.string().optional(),
    }),
    phases: REVIEW_PHASES,
    roles: ROLE_LEAD,
    gate: { blocking: false, dimension: 'D1', gateClass: 'security-scan' },
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('mcp:exarchos'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared({ event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' }),
  }),
  withContract({
    name: 'check_review_verdict',
    description: 'Compute review verdict from finding counts. Emits per-dimension and summary gate.executed events. On NEEDS_FIXES, bounds the fix-loop via the shared escalation policy (DR-3): returns escalate:true when the auto-fix bound is hit or a finding is intent-touching.',
    schema: z.object({
      featureId: z.string().min(1),
      high: coercedNonnegativeInt(),
      medium: coercedNonnegativeInt(),
      low: coercedNonnegativeInt(),
      blockedReason: z.string().optional(),
      dimensionResults: z.record(z.string(), z.object({
        passed: z.boolean(),
        findingCount: z.number().int().nonnegative(),
      })).optional(),
      pluginFindings: z.array(z.object({
        source: z.string(),
        severity: z.enum(['HIGH', 'MEDIUM', 'LOW']),
        dimension: z.string().optional(),
        file: z.string().optional(),
        line: z.number().int().positive().optional(),
        message: z.string(),
        /** The classification for the escalation policy. A `spec` finding or a flagged finding escalates at once. */
        category: z.string().optional(),
        intentTouching: z.boolean().optional(),
      })).optional(),
      /** Overrides the auto-fix bound for this loop. It takes precedence over `escalation.maxIterations` and the default. */
      maxFixCycles: coercedPositiveInt().optional(),
    }),
    phases: REVIEW_PHASES,
    roles: ROLE_LEAD,
    gate: { blocking: true, gateClass: 'review-verdict' },
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('mcp:exarchos'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared({ event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' }),
  }),
  withContract({
    name: 'check_contract_drift',
    description:
      'Per-task contract-drift gate (verification-ladder slice 1): regenerates ' +
      'schema bindings (codegen), typechecks the regen, then runs a ' +
      'breaking-change diff against the MERGE-BASE (git merge-base baseBranch ' +
      'HEAD). A drift gate, NOT a write-lock — reports findings, never mutates ' +
      'the tree. Persists canonical subject-bound evidence. Degrades to a ' +
      'skipped/advisory pass when no contract tool resolves ' +
      '(INV-4). Pass repoRoot ("auto" to resolve the calling delegation\'s ' +
      'worktree). On a ' +
      'clean pass, surfaces a one-semantic-test steer in next_actions.',
    /**
     * The field names and base types match `check_mock_boundary`, so `buildRegistrationSchema` sees no
     * field name with two base types.
     */
    schema: z.object({
      coordinate: TaskVerificationCoordinateSchema.optional(),
      featureId: z.string().min(1),
      taskId: z.string().min(1),
      branch: z.string().optional(),
      baseBranch: z.string().optional(),
      repoRoot: z.string().optional(),
      worktreePath: z.string().optional(),
      operationId: z.string().optional(),
      riskTier: z.enum(['low', 'medium', 'high']).optional(),
      boundaryTouching: z.boolean().optional(),
    }),
    phases: DELEGATE_PHASES,
    roles: ROLE_LEAD,
    gate: { blocking: true, dimension: 'D1', gateClass: 'contract-drift' },
    /** It runs codegen, typecheck and a breaking-change diff, which exceed the 2s heartbeat threshold. */
    longRunning: true,
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'admission.evidence-recorded' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('fs:read', 'mcp:exarchos', 'shell:exec'),
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'repoRoot' },
      { kind: 'worktree', selector: 'worktreePath' },
      { kind: 'git-ref', selector: 'branch' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared(
      { event: 'admission.evidence-recorded', condition: 'always', owner: 'orchestrate', role: 'primary' },
      { event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' },
    ),
  }),
  withContract({
    name: 'check_mock_boundary',
    description:
      'Per-task mock-boundary gate (verification-ladder slice 1, SIV-4): scans ' +
      "the task's NEW test hunks for mock sites (mock/stub/spy/fake/patch/" +
      'monkeypatch at an identifier boundary) and cross-references each mocked ' +
      'target against the resolved `ownership.firstParty` scope. Mocking a ' +
      'FIRST-PARTY module is low-risk (its contract is visible); mocking an ' +
      'UNOWNED dependency asserts against a fiction — the high-risk pattern. ' +
      'ADVISORY by default (severity resolved via DEFAULTS.review.gates, like ' +
      'tdd-compliance; a project review-gate override still wins). On an unowned ' +
      'finding, surfaces a per-finding steer in next_actions (replace with a ' +
      'hermetic fixture / contract-verified stub / a fake). An explicit `reason` ' +
      'is an escape hatch that passes the gate advisory AND records the ' +
      'acknowledgement in durable evidence. Pass repoRoot ("auto" to resolve ' +
      "the calling delegation's worktree).",
    /**
     * The field names and base types match `check_contract_drift`, so
     * `buildRegistrationSchema` sees no field name with two base types. `reason` is an optional string.
     */
    schema: z.object({
      featureId: z.string().min(1),
      taskId: z.string().min(1),
      coordinate: TaskVerificationCoordinateSchema.optional(),
      branch: z.string().optional(),
      baseBranch: z.string().optional(),
      repoRoot: z.string().optional(),
      worktreePath: z.string().optional(),
      operationId: z.string().optional(),
      reason: z.string().optional(),
      riskTier: z.enum(['low', 'medium', 'high']).optional(),
      boundaryTouching: z.boolean().optional(),
    }),
    phases: DELEGATE_PHASES,
    roles: ROLE_LEAD,
    /**
     * Advisory by default. `resolveGateSeverity` reads the severity from
     * `DEFAULTS.review.gates['mock-boundary']`, and this flag mirrors it for the runbook drift check.
     */
    gate: { blocking: false, dimension: 'D1', gateClass: 'mock-boundary' },
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared(
      { source: 'durable-evidence', when: 'always', evidenceType: 'gate' },
      { source: 'event-append', when: 'always', event: 'admission.evidence-recorded' },
      { source: 'event-append', when: 'always', event: 'gate.executed' },
    ),
    needs: declared('fs:read', 'mcp:exarchos'),
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'repoRoot' },
      { kind: 'worktree', selector: 'worktreePath' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared(
      { event: 'admission.evidence-recorded', condition: 'always', owner: 'orchestrate', role: 'primary' },
      { event: 'gate.executed', condition: 'always', owner: 'orchestrate', role: 'primary' },
    ),
  }),
  withContract({
    name: 'task_complete',
    /**
     * The prerequisite names the params of the static-analysis step of the completion runbooks. The registry cannot
     * import the runbooks, so a test compares the two.
     */
    description:
      'Mark a task as complete with optional result and evidence. Auto-emits task.completed event. When evidence is provided, verified=true in event data; otherwise verified=false. ' +
      "Requires a passing check_static_analysis run for the task, with taskId, repoRoot 'auto' and worktreePath, as the task-completion runbook binds them. " +
      'That run must name the tree of result.worktreePath at its current commit, and a prepared workflow requires result.worktreePath.',
    schema: z.object({
      coordinate: TaskVerificationCoordinateSchema.optional(),
      taskId: z.string().min(1),
      result: coercedRecord().optional(),
      evidence: z.object({
        type: z.enum(['test', 'build', 'typecheck', 'manual']),
        output: z.string(),
        passed: z.boolean(),
      }).optional(),
      /**
       * The capsule that the task compiled in. A design revision after that capsule that names the task
       * refuses the completion. With no version, the latest prepared record of the stream is the reference.
       * The constraints match the declaration of `settle`, because the registration schema keeps the first declaration.
       */
      capsuleVersion: z.number().int().min(1).optional().describe('The capsule version prepare returned'),
      /**
       * `streamId` is the bare featureId, and the schema accepts both names. `resolveStreamIdentity`
       * in `verbs/tasks/tools.ts` needs at least one, and `streamId` wins when both are present.
       */
      streamId: z.string().min(1).optional(),
      featureId: z.string().min(1).optional(),
    }),
    phases: DELEGATE_PHASES,
    roles: ROLE_TEAMMATE,
    outputSchema: unregisteredActionOutputSchema(),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: declared({ source: 'event-append', when: 'success', event: 'task.completed' }),
    /** The tree rule spawns git to observe the tree that the completion names. */
    needs: declared('mcp:exarchos', 'shell:exec'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    emissions: declared({ event: 'task.completed', condition: 'always', owner: 'orchestrate', role: 'primary' }),
  }),
  contracted(
    {
      name: 'check_invariant_conformance',
      description: 'Evaluate invariant conformance as a review dimension (DR-3/DR-4). Projects the effective invariant catalog for (workflow-type, review, touched-files), evaluates check-mode combinator trees against the diff, renders audit-mode prompts for the review subagent, and folds findings into the review verdict by context-resolved severity. Emits gate.executed; read-only otherwise.',
      schema: z.object({
        featureId: z.string().min(1),
        workflowType: z.string().optional(),
        phase: z.string().optional(),
        touchedFiles: z.array(z.string()).optional(),
        diff: z.string().optional(),
        diffContent: z.string().optional(),
        repoRoot: z.string().optional(),
      }),
      phases: REVIEW_PHASES,
      roles: ROLE_LEAD,
      /**
       * The gate blocks only on check-mode findings. A blocking-severity check violation folds to HIGH and `NEEDS_FIXES`.
       * Audit-mode entries go into the review subagent prompt, not into handler findings.
       * An advisory-severity check finding shows as MEDIUM and does not block.
       */
      gate: { blocking: true, gateClass: 'invariant-conformance' },
      /**
       * The schema requires `auditPrompt` and `auditInvariantIds`, because a consumer acts on the audit prompt.
       * `architecture/audit-delivery-closure.ts` fails if either field becomes optional.
       */
      outputSchema: withCappedShape(CheckInvariantConformanceOutputSchema),
      /**
       * The gate appends a gate event on each call, so it is not read-only.
       * A read-only annotation lets read-only clients write to the event store.
       * The `RegistryDrift_AutoEmitsImpliesNotReadOnly` test enforces this.
       */
      annotations: LOCAL_MUTATION,
    },
    {
      requires: declared({ family: 'review', gate: 'review' }),
      ensures: declared(
        { source: 'event-append', when: 'always', event: 'gate.executed' },
        { source: 'durable-evidence', when: 'success', evidenceType: 'gate' },
      ),
      needs: declared('fs:read'),
      touches: {
        frame: 'single-machine',
        resources: declared(
          { kind: 'path', selector: 'repoRoot' },
          { kind: 'stream', selector: 'featureId' },
        ),
      },
      executionAuthority: { kind: 'local' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      emissions: declared({
        event: 'gate.executed',
        condition: 'always',
        role: 'primary',
        owner: 'orchestrate',
      }),
    },
  ),
]);

for (const step of INTERNAL_STEPS) {
  validateAction(step, INTERNAL_STEP_TOOL, 'load');
}

/** The internal step that `tool` and `action` name, or undefined. */
export function findInternalStep(tool: string, action: string): ContractedToolAction | undefined {
  if (tool !== INTERNAL_STEP_TOOL) return undefined;
  return INTERNAL_STEPS.find((step) => step.name === action);
}

/** The internal step that `tool` and `action` name, or else the registered action, or undefined. The segment compiler reads it. */
export function findStepOrAction(tool: string, action: string): ToolAction | undefined {
  return findInternalStep(tool, action) ?? TOOL_REGISTRY.find((t) => t.name === tool)?.actions.find((a) => a.name === action);
}

/** True when `action` names an internal step. */
export function isInternalStep(action: string): boolean {
  return INTERNAL_STEPS.some((step) => step.name === action);
}

/**
 * The registry with the internal steps added to the actions of their tool.
 * A walker that needs owners, emissions, effects or gate classes reads this view, so a declared append keeps its owner.
 * A tool that holds no step stays the same object.
 */
export function withInternalSteps(registry: readonly CompositeTool[]): readonly CompositeTool[] {
  return registry.map((tool) => (tool.name === INTERNAL_STEP_TOOL ? { ...tool, actions: [...tool.actions, ...INTERNAL_STEPS] } : tool));
}
