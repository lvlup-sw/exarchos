import { vacuityWaiver, withCappedShape } from '../../../output-schema-declaration.js';
import { CheckInvariantConformanceOutputSchema } from '../../../verbs/gates/check-invariant-conformance-schema.js';
import { z } from 'zod';
import { declared, none, withActionContract } from '../../action-contract.js';
import { LOCAL_MUTATION, READ_ONLY_LOCAL } from '../../annotations.js';
import { ALL_PHASES, PREPARE_REVIEW_PHASES, REVIEW_PHASES, ROLE_ANY, ROLE_LEAD, featureIdSchema } from '../../phases.js';
import type { BuiltinActionDraft, BuiltinToolAction } from '../../types.js';

function contracted(action: BuiltinActionDraft, contract: unknown): BuiltinToolAction {
  return withActionContract(action, contract, { annotations: action.annotations });
}

export const reviewOpsActions: readonly BuiltinToolAction[] = [
  contracted(
    {
      name: 'reconcile_state',
      description: 'Reconcile workflow state file against git and filesystem reality',
      schema: z.object({
        stateFile: z.string().min(1).optional(),
        featureId: z.string().min(1).optional(),
        repoRoot: z.string().min(1),
      }),
      phases: ALL_PHASES,
      roles: ROLE_LEAD,
      outputSchema: vacuityWaiver('exarchos_orchestrate.reconcile_state'),
      annotations: LOCAL_MUTATION,
    },
    {
      requires: none('reconcile_state compares local files against git without an admission obligation'),
      ensures: none('reconcile_state reports drift; it does not append a catalog event'),
      needs: declared('fs:read', 'fs:write'),
      touches: {
        frame: 'single-machine',
        resources: declared(
          { kind: 'path', selector: 'repoRoot' },
          { kind: 'git-ref', selector: 'HEAD' },
        ),
      },
      executionAuthority: { kind: 'local' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      emissions: none('reconcile_state emits no catalog events'),
    },
  ),
  contracted(
    {
      name: 'prepare_review',
      description: 'Prepare a review pass as structured data. Default scope serves the back-of-pipeline code-review check catalog. scope:"plan" serves the DR-10 front-of-pipeline plan-review provisioning — a dispatched, fresh-context, adversarial (refute-the-plan) read-only pass over the unified docs/specs/ artifact, provisioned with only {artifact, spec} (never the authoring transcript) and depth-scaled by the frozen designDepth.',
      schema: z.object({
        featureId: z.string().min(1),
        scope: z.string().optional(),
        dimensions: z.array(z.string()).optional(),
        repoRoot: z.string().optional(),
        /** For the plan scope: the artifact under review. `spec` is what it must satisfy, and `designDepth` scales the adversarial rung. */
        artifact: z.string().optional(),
        spec: z.string().optional(),
        designDepth: z.enum(['thin', 'standard', 'deep']).optional(),
      }),
      phases: PREPARE_REVIEW_PHASES,
      roles: ROLE_LEAD,
      gate: { blocking: false },
      outputSchema: vacuityWaiver('exarchos_orchestrate.prepare_review'),
      annotations: LOCAL_MUTATION,
    },
    {
      requires: none('prepare_review provisions the review packet; it does not admit a prior gate'),
      /**
       * The plan scope writes the dispatch record that the revision cap reads.
       * It is not an `ensures`, because the default scope succeeds and writes nothing.
       */
      ensures: none('the plan-review dispatch record is written only on the plan scope, which a postcondition observed on every success cannot express'),
      needs: declared('subagent:spawn'),
      touches: {
        frame: 'single-machine',
        resources: declared(
          { kind: 'path', selector: 'artifact' },
          { kind: 'stream', selector: 'featureId' },
        ),
      },
      executionAuthority: { kind: 'host', obligation: 'agent-spawn' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      emissions: declared({
        event: 'workflow.plan-review-dispatched',
        condition: 'conditional',
        owner: 'orchestrate',
        role: 'primary',
        description: 'One per plan-review dispatch; the default review scope appends nothing',
      }),
    },
  ),
  contracted(
    {
      name: 'discover_bridge',
      description: 'Opt-in deep-rung escalation (DR-7): bridge the unified spec to a /exarchos:discover research pre-pass, stitched by a deterministic correlationId. Requires author confirmation (confirm:true) — never auto-spawns. On confirmation it records the link as a state.patched event on the feature stream (report path + discover stream id + correlationId) so provenance spans both documents.',
      schema: z.object({
        featureId: featureIdSchema,
        artifact: z.string().min(1),
        confirm: z.boolean().optional(),
        reportPath: z.string().optional(),
        discoverFeatureId: z.string().optional(),
        correlationId: z.string().optional(),
      }),
      /** Only the `plan` phase. The full `PLAN_PHASES` set makes the action count as a canonical plan gate. */
      phases: new Set<string>(['plan']),
      roles: ROLE_LEAD,
      gate: { blocking: false },
      outputSchema: vacuityWaiver('exarchos_orchestrate.discover_bridge'),
      annotations: LOCAL_MUTATION,
    },
    {
      requires: declared({ kind: 'approvals', minimum: 1 }),
      ensures: declared({ source: 'event-append', when: 'success', event: 'state.patched' }),
      needs: none('discover_bridge records the confirmed link in-process'),
      touches: {
        frame: 'single-machine',
        resources: declared(
          { kind: 'path', selector: 'artifact' },
          { kind: 'stream', selector: 'featureId' },
        ),
      },
      executionAuthority: { kind: 'host', obligation: 'human-approval' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      /**
       * `wf update` is the canonical `state.patched` emitter, but this action appends its own row.
       * The recovery role and the expiry make the shortcut temporary.
       */
      emissions: declared({
        event: 'state.patched',
        condition: 'conditional',
        description: 'On confirm:true — records the discover-bridge link, stitched by correlationId',
        role: 'recovery',
        owner: 'orchestrate',
        recoveryExpiresAt: '2027-12-31T00:00:00.000Z',
      }),
    },
  ),
];
