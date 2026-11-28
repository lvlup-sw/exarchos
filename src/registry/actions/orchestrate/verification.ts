import { vacuityWaiver } from '../../../output-schema-declaration.js';
import { z } from 'zod';
import { declared, none, withActionContract, type ActionContract } from '../../action-contract.js';
import { COMPENSABLE_LOCAL, LOCAL_MUTATION, READ_ONLY_LOCAL } from '../../annotations.js';
import { ALL_PHASES, DELEGATE_PHASES, PLAN_PHASES, REVIEW_PHASES, ROLE_ANY, ROLE_LEAD, SYNTHESIS_REVIEW_PHASES, featureIdSchema } from '../../phases.js';
import type { BuiltinActionDraft, BuiltinToolAction } from '../../types.js';

function withContract(
  action: BuiltinActionDraft,
  partial: {
    readonly requires?: ActionContract['requires'];
    readonly ensures: ActionContract['ensures'];
    readonly needs: ActionContract['needs'];
    readonly resources?: ActionContract['touches']['resources'];
    readonly replay: ActionContract['replay'];
    readonly emissions?: ActionContract['emissions'];
  },
): BuiltinToolAction {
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

export const verificationActions: readonly BuiltinToolAction[] = [
  withContract({
    name: 'extract_task',
    description: 'Extract a task definition from a plan file by task ID',
    schema: z.object({
      planPath: z.string().min(1),
      taskId: z.string().min(1),
    }),
    phases: DELEGATE_PHASES,
    roles: ROLE_LEAD,
    outputSchema: vacuityWaiver('exarchos_orchestrate.extract_task'),
    annotations: READ_ONLY_LOCAL,
  }, {
    ensures: none('extract_task returns an in-memory task definition and writes nothing durable'),
    needs: declared('fs:read'),
    resources: declared({ kind: 'path', selector: 'planPath' }),
    replay: { kind: 'safe-repeat' },
  }),
  withContract({
    name: 'select_debug_track',
    description: 'Select hotfix or thorough debug track based on urgency and root cause knowledge',
    schema: z.object({
      /**
       * Without direct values, `urgency` and `rootCauseKnown` resolve from the event-store projection.
       * `featureId` names the stream for that resolution, so no state file is necessary.
       */
      featureId: z.string().min(1).optional(),
      urgency: z.string().optional(),
      rootCauseKnown: z.union([z.boolean(), z.string()]).optional(),
      stateFile: z.string().optional(),
    }),
    phases: new Set<string>(['investigate']),
    roles: ROLE_LEAD,
    outputSchema: vacuityWaiver('exarchos_orchestrate.select_debug_track'),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: none('select_debug_track chooses a track from caller or projected facts and appends no catalog events'),
    needs: declared('mcp:exarchos'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
  }),
  withContract({
    name: 'investigation_timer',
    description: 'Check investigation time budget and recommend continue or escalate',
    schema: z.object({
      /**
       * Without a direct value, `investigation.startedAt` resolves from the event-store projection.
       * `featureId` names the stream for that resolution, so no state file is necessary.
       */
      featureId: z.string().min(1).optional(),
      startedAt: z.string().optional(),
      stateFile: z.string().optional(),
      budgetMinutes: z.number().optional(),
    }),
    phases: new Set<string>(['investigate']),
    roles: ROLE_LEAD,
    outputSchema: vacuityWaiver('exarchos_orchestrate.investigation_timer'),
    annotations: READ_ONLY_LOCAL,
  }, {
    ensures: none('investigation_timer reports budget remaining and writes nothing durable'),
    needs: declared('mcp:exarchos:readonly'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'safe-repeat' },
  }),
  withContract({
    name: 'assess_refactor_scope',
    description: 'Assess refactoring scope and recommend polish or overhaul track',
    schema: z.object({
      /**
       * Without a `files` list, `explore.scopeAssessment.filesAffected` resolves from the event-store
       * projection. `featureId` names the stream for that resolution.
       */
      featureId: z.string().min(1).optional(),
      files: z.array(z.string()).optional(),
      stateFile: z.string().optional(),
    }),
    phases: new Set<string>(['explore', 'brief']),
    roles: ROLE_LEAD,
    outputSchema: vacuityWaiver('exarchos_orchestrate.assess_refactor_scope'),
    annotations: READ_ONLY_LOCAL,
  }, {
    ensures: none('assess_refactor_scope classifies scope from caller or projected facts and writes nothing durable'),
    needs: declared('mcp:exarchos:readonly'),
    resources: declared({ kind: 'stream', selector: 'featureId' }),
    replay: { kind: 'safe-repeat' },
  }),
  withContract({
    name: 'extract_fix_tasks',
    description: 'Extract fix tasks from review findings and map to worktrees',
    schema: z.object({
      /**
       * The handler requires `featureId` or `stateFile`, because a single-field `.min(1)` cannot
       * express the cross-field rule.
       */
      featureId: z.string().min(1).optional(),
      /**
       * An optional override for file-based workflows. Otherwise the findings and worktrees resolve
       * from the event-store projection.
       */
      stateFile: z.string().min(1).optional(),
      reviewReport: z.string().optional(),
      repoRoot: z.string().optional(),
    }),
    phases: REVIEW_PHASES,
    roles: ROLE_LEAD,
    outputSchema: vacuityWaiver('exarchos_orchestrate.extract_fix_tasks'),
    annotations: LOCAL_MUTATION,
  }, {
    ensures: none('extract_fix_tasks maps findings to worktrees and appends no catalog events'),
    needs: declared('fs:read', 'mcp:exarchos'),
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'repoRoot' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
  }),
];
