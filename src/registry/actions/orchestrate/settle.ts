/**
 * The registration of the `settle` action: schema, contract, and economy. `settle` judges one batch
 * of returned claims against the capsule that was pinned at compile time. The judge and the custody
 * write are in `verbs/settle/`.
 *
 * It takes no intent name from the caller. It judges returned work, then compiles the
 * task-completion segment of each accepted task and runs it through the executor. Settle and the
 * executor share content-addressed custody, canonical encoding, and the operation claim.
 */

import { InvariantAuditReviewSchema } from '../../../contract/capsule/invariant-policy.js';
import { z } from 'zod';
import { withCappedShape } from '../../../output-schema-declaration.js';
import { CLAIM_STATUSES } from '../../../verbs/settle/adjudicate.js';
import {
  MAX_CLAIM_REASON_LENGTH,
  MAX_CRITIC_DIMENSIONS,
  MAX_CRITIC_FINDING_COUNT,
  MAX_CRITIC_PLUGIN_FINDINGS,
  MAX_DOCUMENT_CLAIMS,
  MAX_DOCUMENT_PATHS,
  MAX_DELEGATED_DECISION_ID_LENGTH,
  MAX_RATIONALE_ENTRIES_PER_CLAIM,
  MAX_RATIONALE_STATEMENT_LENGTH,
} from '../../../verbs/settle/claim-codec.js';
import {
  SETTLE_DETAIL_READ,
  SETTLE_ECONOMY_BUDGET_TOKENS,
  summarizeSettlementReceipt,
} from '../../../verbs/settle/economy.js';
import { SettlementDetailInvocationSchema, SettlementOutputSchema } from '../../../verbs/settle/schemas.js';
import {
  MAX_AFFECTED_TASKS_PER_DEVIATION,
  MAX_DEVIATIONS_PER_BATCH,
} from '../../../verbs/settle/types.js';
import { declared, none, withActionContract, type ActionContract } from '../../action-contract.js';
import { LOCAL_MUTATION } from '../../annotations.js';
import { DELEGATE_PHASES, REVIEW_PHASES, ROLE_ANY } from '../../phases.js';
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

export const settleActions: readonly BuiltinToolAction[] = [
  withContract({
    name: 'settle',
    /**
     * The text fits the per-action description budget. It names the fact that the schema cannot
     * show: each verdict is a successful call, not an error. A rejected batch is one of them.
     * The call that follows each outcome is in the output schema. That text counts against the
     * response budget of `describe`, which returns the output schema once.
     */
    description:
      'Adjudicate ONE batch of claims against a prepared capsule and commit one ' +
      'execution.settled record. `capsuleVersion` names the capsule terms. The verdict also ' +
      'reads task standing and design revisions after the capsule: a revision that names a ' +
      'claimed or unfinished required task gives `recompile-required` (prepare again). Claims ' +
      'are judged by result shape, evidence by admitted recorded rows, deviations by the ' +
      'envelope. A batch not stale, rejected or held RUNS each in-scope completed claim\'s ' +
      'task-completion segment (ladder gates, then task_complete) in its `worktreePath`. A gate ' +
      'halt or a claim not `completed` gives `corrective-capsule`: tasks that pass are complete. ' +
      'Every verdict is a successful call; findings say what to fix. A HELD batch names ' +
      '`pendingDeviations`; settle the SAME batch with `decisions`. A batch held by a blocked ' +
      '`critic` names none: settle a new `batchId`. Errors (nothing adjudicated): CAPSULE_INVALID, ' +
      'CAPSULE_NOT_PREPARED, CAPSULE_DIGEST_MISMATCH, CAPSULE_UNRESOLVED, BATCH_NOT_HELD, ' +
      'DECISION_INCOMPLETE, CRITIC_UNSUPPORTED. A retry of (capsuleVersion, `batchId`) returns its verdict.',
    schema: z
      .object({
        capsuleVersion: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('The capsule version prepare returned. Required unless the capsule itself is submitted'),
        capsule: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('The compiled capsule, checked against the prepared record by digest'),
        batchId: z
          .string()
          .min(1)
          .describe(
            'Names this batch. With the capsule version it is the settlement key: a retry reuses ' +
              'it, and a correction takes a new one',
          ),
        claims: z
          .array(
            z
              .object({
                taskId: z.string().min(1),
                status: z
                  .enum(CLAIM_STATUSES)
                  .optional()
                  .describe(
                    '`failed`: attempted, no result to verify. `blocked`: waits for a change ' +
                      'outside the task. `skipped`: not attempted in this run. Default `completed`',
                  ),
                reason: z
                  .string()
                  .min(1)
                  .max(MAX_CLAIM_REASON_LENGTH)
                  .optional()
                  .describe(
                    'Required unless `completed`: why the task is not completed. A claim with a ' +
                      'reason has no fields and no evidence',
                  ),
                fields: z.record(z.string(), z.unknown()).optional(),
                evidence: z
                  .array(z.object({ kind: z.string().min(1), ref: z.string().min(1) }).strict())
                  .optional(),
                rationale: z
                  .array(
                    z
                      .object({
                        delegatedDecision: z.string().min(1).max(MAX_DELEGATED_DECISION_ID_LENGTH),
                        statement: z.string().min(1).max(MAX_RATIONALE_STATEMENT_LENGTH),
                      })
                      .strict(),
                  )
                  .max(MAX_RATIONALE_ENTRIES_PER_CLAIM)
                  .optional()
                  .describe(
                    'Completed claims only: choices under a capsule `delegatedDecisions` id',
                  ),
              })
              .strict(),
          )
          .optional()
          .describe(
            'The batch: one entry per task that it reports, and at least one. A required task ' +
              'that the stream shows complete needs no claim',
          ),
        critic: z
          .object({
            stageId: z.string().min(1).max(256),
            reviewedTip: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/),
            high: z.number().int().min(0).max(MAX_CRITIC_FINDING_COUNT),
            medium: z.number().int().min(0).max(MAX_CRITIC_FINDING_COUNT),
            low: z.number().int().min(0).max(MAX_CRITIC_FINDING_COUNT),
            blockedReason: z.string().min(1).max(MAX_CLAIM_REASON_LENGTH).optional(),
            dimensionResults: z
              .record(z.string(), z.object({ passed: z.boolean(), findingCount: z.number().int().min(0) }).strict())
              .optional(),
            invariantAudit: InvariantAuditReviewSchema.optional(),
            pluginFindings: z.array(z.record(z.string(), z.unknown())).max(MAX_CRITIC_PLUGIN_FINDINGS).optional(),
          })
          .strict()
          .optional()
          .describe(
            `Compiler 9 and 10: the critic stage verdict at the integration tip it reviewed (at most ${MAX_CRITIC_DIMENSIONS} dimensions)`,
          ),
        documents: z
          .array(
            z
              .object({
                stageId: z.string().min(1).max(256),
                head: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/),
                paths: z.array(z.string().min(1).max(512)).min(1).max(MAX_DOCUMENT_PATHS),
              })
              .strict(),
          )
          .min(1)
          .max(MAX_DOCUMENT_CLAIMS)
          .optional()
          .describe('Compiler 10 only: one claim per document stage, with the commit that holds the produced paths'),
        deviations: z
          .array(
            z
              .object({
                deviationKind: z.string().min(1),
                statement: z.string().min(1),
                affectedTasks: z
                  .array(z.string().min(1))
                  .max(MAX_AFFECTED_TASKS_PER_DEVIATION)
                  .optional()
                  .describe('Unfinished current-plan tasks that the deviation changes, none claimed as completed'),
                proposedChange: z.string().min(1).optional(),
              })
              .strict(),
          )
          .max(MAX_DEVIATIONS_PER_BATCH)
          .optional()
          .describe('Proposed when a capsule assumption did not hold'),
        decisions: z
          .array(
            z
              .object({
                deviationId: z.string().min(1),
                decision: z.enum(['accepted', 'rejected']),
                actor: z.string().min(1),
                rationale: z.string().min(1),
              })
              .strict(),
          )
          .optional()
          .describe(
            'The decision round of a held batch: one entry per deviation the held receipt named ' +
              'in pendingDeviations, and no claims',
          ),
        /**
         * An alias, because `streamId` is the bare featureId. The call needs
         * at least one of the two. When it passes both, the values must match.
         */
        streamId: z.string().min(1).optional(),
        featureId: z.string().min(1).optional(),
      })
      .strict(),
    /**
     * Advisory: only the next-actions computer reads it. A returned batch follows delegated and
     * reviewed work, so the plan phases are not in the set.
     */
    phases: new Set<string>([...DELEGATE_PHASES, ...REVIEW_PHASES]),
    roles: ROLE_ANY,
    cli: { topLevel: 'settle' },
    /**
     * It runs the compiled segment of each accepted task in-process, and those gates shell out to
     * the project toolchain.
     */
    longRunning: true,
    outputSchema: withCappedShape(SettlementOutputSchema, SettlementDetailInvocationSchema),
    economy: {
      budgetTokens: SETTLE_ECONOMY_BUDGET_TOKENS,
      summarize: summarizeSettlementReceipt,
      detailRead: SETTLE_DETAIL_READ,
    },
    annotations: LOCAL_MUTATION,
  }, {
    requires: none(
      'the capsule carries its own terms, pinned at compile time, so settlement consumes no ' +
        'prior gate or approval floor. The verdict does read three facts of the current stream ' +
        'that no gate resolves: the plan standing of a task a deviation names, each design ' +
        'revision recorded after the capsule, and the completion row of a required task the ' +
        'batch does not claim',
    ),
    /**
     * The replay contract is the reason for no postcondition. The ensures check looks for a row
     * with the operation id of the current dispatch. A replay appends nothing and returns success,
     * so an event-append ensure refuses every replay.
     */
    ensures: none(
      'the settlement record is appended once, on the call that adjudicates; a replay ' +
        'returns the persisted verdict without appending, so a per-dispatch append ' +
        'observation would refuse the replay path by construction',
    ),
    /**
     * `fs:write` is the custody write under the state directory, before the record commits.
     * `mcp:exarchos` and `shell:exec` belong to the composed segment, which runs the ladder gates
     * and the completion leaf. A posture that denies either one must deny this action.
     */
    needs: declared('fs:read', 'fs:write', 'mcp:exarchos', 'shell:exec'),
    /**
     * Each accepted claim names the worktree that its segment runs against and the branch that its
     * gates diff. Both are inside the claim, not at the top of the request.
     */
    resources: declared(
      { kind: 'stream', selector: 'featureId' },
      { kind: 'path', selector: 'claims[].fields.worktreePath' },
      { kind: 'worktree', selector: 'claims[].fields.worktreePath' },
      { kind: 'git-ref', selector: 'claims[].fields.branch' },
    ),
    replay: { kind: 'claim-required', scope: 'stream-subject-request' },
    /**
     * Conditional, because a replay returns the persisted verdict and appends nothing. An
     * unconditional declaration reports every replay as an `emission.violated` row.
     *
     * The declaration names only the append of this action. The composed leaves append the gate
     * rows, the completion fact, and the segment operation records, and each leaf declares its own.
     * A phase move gives at most the three rows of a plain edge, so the commit declares only those three.
     * Their owner is `workflow`, because the transition action declares the same rows under that owner.
     */
    emissions: declared(
      {
        event: 'execution.settled',
        condition: 'conditional',
        owner: 'orchestrate',
        role: 'primary',
        description:
          'appended on every adjudicated outcome, including a rejection; a replay of an ' +
          'already-claimed operation id returns the persisted verdict and appends nothing',
      },
      {
        event: 'deviation.proposed',
        condition: 'conditional',
        owner: 'orchestrate',
        role: 'primary',
        description:
          'one per deviation a held batch waits on, in the same commit as the record that holds ' +
          'it and ahead of it; none on any other outcome, on the decision round, or on a replay',
      },
      {
        event: 'deviation.decided',
        condition: 'conditional',
        owner: 'orchestrate',
        role: 'primary',
        description:
          'one per decision the decision round records, in the same commit as the record that ' +
          'closes the batch and ahead of it; none on the submitting round or on a replay',
      },
      {
        event: 'design.revised',
        condition: 'conditional',
        owner: 'orchestrate',
        role: 'primary',
        description:
          'one per decision round that accepts a deviation of a kind the capsule lists as ' +
          'material, in the same commit as the record that closes the batch, after the decisions ' +
          'and ahead of the record, whatever the outcome; none on any other round or on a replay',
      },
      {
        event: 'workflow.transition',
        condition: 'conditional',
        owner: 'workflow',
        role: 'primary',
        description: 'one when exactly one plain edge out of the batch step admits, ahead of the record; none on a replay',
      },
      {
        event: 'phase.exited',
        condition: 'conditional',
        owner: 'workflow',
        role: 'primary',
        description: 'one with each phase move of the commit, after its workflow.transition row',
      },
      {
        event: 'phase.entered',
        condition: 'conditional',
        owner: 'workflow',
        role: 'primary',
        description: 'one with each phase move into a step with a kind; it freezes the gates of the target',
      },
    ),
  }),
];
