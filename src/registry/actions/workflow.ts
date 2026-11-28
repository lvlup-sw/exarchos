/**
 * The actions of the `exarchos_workflow` composite tool: `feedback` and `describe`.
 *
 * The workflow writers (init, update, transition, cancel, cleanup, checkpoint) and the workflow reads
 * (get, rehydrate, reconcile) are retired. The retired-action table refuses each of them.
 * Every emission here names `owner: 'workflow'`, because this file is the whole `workflow` area.
 */
import { withCappedShape } from '../../output-schema-declaration.js';
import { z } from 'zod';
import { declared, none, withActionContract, type ActionEmission } from '../action-contract.js';
import { LOCAL_MUTATION } from '../annotations.js';
import { makeWorkflowDescribeAction } from '../describe-actions.js';
import { WorkflowFeedbackOutputSchema } from '../output-schemas.js';
import { ALL_PHASES, ROLE_ANY } from '../phases.js';
import type { BuiltinToolAction } from '../types.js';

const FEEDBACK_EMISSIONS: readonly [ActionEmission, ...ActionEmission[]] = [
  { event: 'feedback.recorded', condition: 'always', role: 'primary', owner: 'workflow' },
];

export const workflowActions: readonly BuiltinToolAction[] = [
  withActionContract(
    {
      /**
       * The friction channel from an agent to the runtime. It takes no `featureId` and writes to the
       * shared `meta/feedback` stream, so reports are queryable across workflows. The handler writes
       * only to the local event store. `/exarchos:dogfood` reads the stream.
       */
      name: 'feedback',
      description:
        'File an agent→runtime friction report onto the shared meta/feedback stream (cross-workflow, queryable). Emits feedback.recorded and stays local: it sends no report to a remote service. No featureId — feedback is not feature-scoped.',
      schema: z.object({
        message: z.string().min(1).describe('The friction report (required, non-empty).'),
        /**
         * A `ZodObject`, not a union, so the CLI flag classifies as `object`. `coerceFlags` then
         * parses the `--sessionContext` JSON into the same shape that the MCP wire receives.
         */
        sessionContext: z
          .object({
            workflow: z.string().optional(),
            action: z.string().optional(),
            errorCode: z.string().optional(),
          })
          .optional()
          .describe('Optional provenance: the workflow / action / errorCode the agent hit friction in.'),
      }),
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      cli: {
        flags: { message: { alias: 'm' } },
        examples: [
          'exarchos feedback "rehydrate envelope omitted taskProgress when projection lagged"',
          'exarchos wf feedback -m "check_static_analysis ran in the wrong worktree" --sessionContext \'{"action":"check_static_analysis","errorCode":"GATE_FAILED"}\'',
        ],
      },
      outputSchema: withCappedShape(WorkflowFeedbackOutputSchema),
      annotations: LOCAL_MUTATION,
    },
    {
      requires: none('feedback records a friction report without an admission gate'),
      ensures: declared({ source: 'event-append', when: 'success', event: 'feedback.recorded' }),
      needs: none('feedback writes through the in-process event store'),
      touches: {
        frame: 'single-machine',
        resources: declared({ kind: 'stream', selector: 'meta/feedback' }),
      },
      executionAuthority: { kind: 'local' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      emissions: declared(...FEEDBACK_EMISSIONS),
    },
    { annotations: LOCAL_MUTATION },
  ),
  makeWorkflowDescribeAction(),
];
