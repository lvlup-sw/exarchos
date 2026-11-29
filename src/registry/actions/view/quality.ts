import { coercedStringArray } from '../../../coerce.js';
import { vacuityWaiver } from '../../../output-schema-declaration.js';
import { z } from 'zod';
import { none, withActionContract } from '../../action-contract.js';
import { READ_ONLY_LOCAL } from '../../annotations.js';
import { ALL_PHASES, ROLE_ANY } from '../../phases.js';
import type { BuiltinActionDraft, BuiltinToolAction } from '../../types.js';

const READ_ONLY_VIEW_CONTRACT = {
  requires: none('read-only view has no admission obligations'),
  ensures: none('read-only view returns an ephemeral projection with no durable postcondition'),
  needs: none('read-only view folds in-process projections'),
  touches: {
    frame: 'single-machine',
    resources: none('read-only view does not claim exclusive stream, path, worktree, or git-ref ownership'),
  },
  executionAuthority: { kind: 'local' },
  replay: { kind: 'safe-repeat' },
  emissions: none('read-only view emits no catalog events'),
};

/**
 * The readiness and catalog view actions. The registry entry of each action gives it per-action
 * schema validation at dispatch, and `describe` shows its schema.
 */
const QUALITY_VIEW_DECLARATIONS: readonly BuiltinActionDraft[] = [
  {
    name: 'delegation_readiness',
    description: 'Check delegation readiness: plan approval, quality gates, and worktree status. Pass `tasks` to scope readiness to the active wave instead of every historical assignment (WFQ-002).',
    schema: z.object({
      workflowId: z.string().optional(),
      tasks: coercedStringArray()
        .optional()
        .describe("Active wave's task IDs; scopes expected/ready/blockers to exactly this set"),
      detail: z.boolean().optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    outputSchema: vacuityWaiver('exarchos_view.delegation_readiness'),
    annotations: READ_ONLY_LOCAL,
  },
  /**
   * The schema has no correlation-tuple filters. The handler reads only `stateDir` and gets no
   * event store, so there is no event query for the filters to scope.
   */
  {
    name: 'synthesis_readiness',
    description: 'Check synthesis readiness: task completion, reviews, tests, and typecheck status',
    schema: z.object({
      workflowId: z.string().optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    outputSchema: vacuityWaiver('exarchos_view.synthesis_readiness'),
    annotations: READ_ONLY_LOCAL,
  },
  {
    name: 'shepherd_status',
    description: 'PR shepherd status: CI, comments, unresolved findings, and iteration tracking',
    schema: z.object({
      workflowId: z.string().optional(),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    outputSchema: vacuityWaiver('exarchos_view.shepherd_status'),
    annotations: READ_ONLY_LOCAL,
  },
  /**
   * The effective invariant catalog for an SDLC context, from the one core function
   * `resolveEffectiveCatalog`. The CLI `--json` form uses the same handler. When MCP Resources
   * exist, expose this payload as `resources/exarchos-invariants/effective` (lvlup-sw/exarchos#1275).
   * Register no `resources/*` now.
   */
  {
    name: 'invariants_effective',
    description:
      'Effective invariant catalog (merged dev + user catalogs, overrides clamped to each floor, projected to the given phase/workflow) — the resolveEffectiveCatalog payload (DR-7)',
    schema: z.object({
      phase: z.string().describe('SDLC phase to project for (e.g. ideate, plan, delegate)'),
      workflowType: z
        .string()
        .describe('Workflow kind to project for (e.g. feature, debug, discovery)'),
      repoRoot: z
        .string()
        .optional()
        .describe('Repo root for .exarchos.yml + dev-catalog resolution; defaults to cwd'),
      touchedFiles: coercedStringArray()
        .optional()
        .describe('Files the current task touches (delegate-phase projection narrowing)'),
    }),
    phases: ALL_PHASES,
    roles: ROLE_ANY,
    outputSchema: vacuityWaiver('exarchos_view.invariants_effective'),
    annotations: READ_ONLY_LOCAL,
  },
];

export const qualityViewActions: readonly BuiltinToolAction[] = QUALITY_VIEW_DECLARATIONS.map((action) =>
  withActionContract(action, READ_ONLY_VIEW_CONTRACT, { annotations: action.annotations }),
);
