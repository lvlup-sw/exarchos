/**
 * Makes a compiled capsule durable and findable. `commitPreparedCapsule` puts the capsule and its
 * definition in the run-bundle store as one content-addressed document. Then it commits the
 * `workflow.prepared` record that names those bytes. A failed custody write fails the whole
 * preparation, so no record pins bytes that nobody can read back. The same commit writes the
 * design units of the stored design record, with the state `approved`.
 *
 * `settle` judges the capsule that a record pins, read back from custody. A submitted capsule must
 * match the digest of that record. The contract-layer codec owns the document shape.
 */

import {
  type WorkflowDefinitionV1,
} from '@lvlup-sw/strategos-contracts';

import { capsuleDigest } from '../../contract/capsule/capsule-digest.js';
import {
  type RemitCapsuleV1,
} from '../../contract/capsule/remit-capsule.js';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { outerCorrelation, stampFromAmbient } from '../../dispatch/core/outer-correlation.js';
import { runWithDispatchContext } from '../../dispatch/dispatch-context.js';
import type { EventInput } from '../../events/atomic-appender.js';
import { ConcurrencyError } from '../../events/concurrency-error.js';
import { recordedInitialPhaseOf, validateEventRowData } from '../../events/event-validation.js';
import type { BundleRefV1 } from '../../events/bundle/digest-references.js';
import type { RunBundleStore } from '../../events/bundle/run-bundle-store.js';
import {
  CapsuleRecompiledData,
  TaskAssignedData,
  WorkflowEventBase,
  WorkflowPreparedData,
  type EventType,
  type HarnessId,
  type WorkflowPrepared,
  type WorkflowEvent,
} from '../../events/schemas.js';
import { ArtifactIdSchema, type ArtifactId } from '../../workflow/admission/types.js';
import {
  backfillPreparedStreams,
  incompleteDesignUnitStreams,
  preparedUnitFold,
  supersededFeaturesOfBundle,
} from '../../projections/views/design-units/store.js';
import type { PreparedCapsuleReceipt, PreparedDecisionBinding, PreparedRecompile } from './types.js';
import type { CapsuleDiffReport } from '../../workflow/capsule/capsule-diff.js';

export { PREPARED_BUNDLE_KIND, PREPARED_BUNDLE_VERSION, PreparedBundleV1Schema, encodePreparedBundle, decodePreparedBundle, type PreparedBundleV1 } from '../../contract/capsule/prepared-bundle.js';
import { PREPARED_BUNDLE_KIND, encodePreparedBundle, validatePreparedBundle, type PreparedBundleV1 } from '../../contract/capsule/prepared-bundle.js';

export { capsuleOfRecord } from '../../workflow/capsule/prepared-custody.js';
import { capsuleOfRecord } from '../../workflow/capsule/prepared-custody.js';

/** The payload version `workflow.prepared` rows are stamped with. */
export const WORKFLOW_PREPARED_SCHEMA_VERSION = '1.0';

/** The event of one prepared record. `commitPreparedCapsule` is its one writer. */
export const WORKFLOW_PREPARED_TYPE = 'workflow.prepared' satisfies EventType;

const TASK_ASSIGNED_TYPE = 'task.assigned';

/** The event that records one recompile. This commit is its one writer. */
const CAPSULE_RECOMPILED_TYPE = 'capsule.recompiled' satisfies EventType;

/** Names the bundle beside its digest. The store keys bytes by digest, never by this id. */
export function preparedBundleArtifactId(workflowId: string, capsuleVersion: number): ArtifactId {
  return ArtifactIdSchema.parse(`run-bundle:${PREPARED_BUNDLE_KIND}:${workflowId}:${capsuleVersion}`);
}

export interface PreparedCommit {
  readonly streamId: string;
  readonly operationId: string;
  readonly requestDigest: string;
  readonly workflowType: string;
  readonly capsule: RemitCapsuleV1;
  readonly definition: WorkflowDefinitionV1;
  readonly bootstrap?: {
    readonly requestDigest: string;
    readonly rows: readonly WorkflowEvent[];
    readonly initialPhaseAttemptId: string;
    readonly phase: string;
    readonly phaseAttemptId: string;
  };
  readonly plan?: {
    readonly digest: string;
    readonly designRecord: NonNullable<PreparedBundleV1['designRecord']>;
  };
  /**
   * The stream tail the compilation read its capsule version from. The commit
   * is refused if the stream has moved since, so two compilations racing for
   * one version cannot both record it.
   */
  readonly expectedSequence?: number;
  /**
   * The stream rows that the compilation read, up to `expectedSequence`.
   * The backfill of the design unit store reads them, so the commit does not query the stream again.
   */
  readonly ledger?: readonly WorkflowEvent[];
  /**
   * The compiled tasks that the stream does not know yet. The commit appends one `task.assigned`
   * for each task before the record, so the compilation meets the event contract of the delegate phase.
   * The caller leaves out a task that the stream already shows as assigned, because the projection
   * reads a second announcement as a return to `assigned`.
   */
  readonly announce?: readonly { readonly taskId: string; readonly title: string }[];
  /** The track of the pinned stage path, or null for a path with no track. */
  readonly track?: string | null;
  /** The harness that ran this prepare, from its environment. */
  readonly detectedHarness?: HarnessId;
  /** On a continuation: the delta from the prior capsule. The receipt carries it. */
  readonly capsuleDiff?: CapsuleDiffReport;
  /**
   * The recompile of a continuation: the first compilation after a design revision. The commit
   * appends one `capsule.recompiled` row for it, after the announcements and before the record.
   * The receipt then carries the same recompile. An ordinary compilation passes none.
   */
  readonly recompile?: PreparedRecompile;
  /** The binding of the plan decisions. The receipt carries it. A plan with no decisions list passes none. */
  readonly decisions?: PreparedDecisionBinding;
}

/** Keep the planned envelope fields that an atomic append accepts. */
function bootstrapInput(row: WorkflowEvent): EventInput {
  const { type, schemaVersion, data, timestamp, source, correlationId } = row;
  return stampFromAmbient({ type, schemaVersion, data, timestamp, source, correlationId });
}

/** Validate the complete start and its prefix before custody. */
function validateBootstrapPrefix(commit: PreparedCommit): void {
  const { bootstrap, streamId, workflowType, definition } = commit;
  if (bootstrap === undefined) return;
  const rows = bootstrap.rows.map((row) => WorkflowEventBase.parse(row));
  rows.forEach((row) => validateEventRowData(row));
  const start = rows[0];
  if (start === undefined || recordedInitialPhaseOf(start) !== definition.entryStepId
      || start.data?.featureId !== streamId || start.data.workflowType !== workflowType
      || start.data.phaseAttemptId !== bootstrap.initialPhaseAttemptId) {
    throw new Error('The bootstrap batch does not match the validated start.');
  }
}

/**
 * Puts a compiled capsule in custody and commits the record that pins it.
 * The `task.assigned` announcements come first and the record comes last. The recompile row of a
 * continuation is between them. The sequence of the record, read inside the write lock, is the
 * tail of the receipt.
 * The append goes through `decideOnce`, which the emitter-closure census does not read. The
 * allowance row of the settlement record also covers this route.
 *
 * It throws what the appender throws: a lost race on the stream tail, or an operation claim held by
 * a different request. It returns the canonical receipt of the claim, which is the receipt of the winner on a race.
 */
export async function commitPreparedCapsule(
  ctx: DispatchContext,
  commit: PreparedCommit,
  bundleStore?: RunBundleStore,
): Promise<PreparedCapsuleReceipt> {
  const { streamId, operationId, requestDigest, capsule, definition } = commit;
  validateBootstrapPrefix(commit);
  const digest = capsuleDigest(capsule);
  const bundle = {
    capsule,
    definition,
    ...(commit.plan !== undefined ? { designRecord: commit.plan.designRecord } : {}),
  };
  validatePreparedBundle(bundle);
  const bytes = encodePreparedBundle(bundle);
  const bundles = bundleStore ?? ctx.eventStore.bundleStore;
  await backfillPreparedStreams(ctx.eventStore, streamId, bundle, bundles, commit.ledger);
  const designUnits = preparedUnitFold(streamId, bundle, feature => ctx.eventStore.readDesignUnits(feature),
    reference => ctx.eventStore.readDesignUnitStatesOf(reference));
  const incompleteUnits = designUnits === undefined ? []
    : incompleteDesignUnitStreams(ctx.eventStore, [streamId, ...supersededFeaturesOfBundle(streamId, bundle)]);
  const artifactId = preparedBundleArtifactId(capsule.identity.workflowId, capsule.identity.capsuleVersion);
  const outer = outerCorrelation(ctx);

  return bundles.putThenReference(artifactId, bytes, async (ref: BundleRefV1) => {
    const data: Record<string, unknown> = WorkflowPreparedData.parse({
      operationId,
      workflowId: capsule.identity.workflowId,
      workflowType: commit.workflowType,
      capsuleVersion: capsule.identity.capsuleVersion,
      definitionVersion: capsule.identity.definitionVersion,
      designVersion: capsule.identity.designVersion,
      capsuleDigest: digest,
      compilerVersion: capsule.provenance.compilerVersion,
      taskCount: capsule.graph.tasks.length,
      requestDigest,
      bundleRefs: [ref],
      ...(commit.plan !== undefined ? { planRecordDigest: commit.plan.digest } : {}),
      ...(commit.bootstrap !== undefined ? { bootstrapRequestDigest: commit.bootstrap.requestDigest } : {}),
      ...(commit.track === undefined ? {} : { track: commit.track }),
      ...(commit.detectedHarness === undefined ? {} : { detectedHarness: commit.detectedHarness }),
    });

    return runWithDispatchContext(outer, async () => {
      const announcements = (commit.announce ?? []).map((task) =>
        stampFromAmbient({
          type: TASK_ASSIGNED_TYPE,
          data: TaskAssignedData.parse({ taskId: task.taskId, title: task.title }),
          timestamp: capsule.provenance.compiledAt,
        }),
      );
      const record = stampFromAmbient({
        type: WORKFLOW_PREPARED_TYPE,
        data,
        timestamp: capsule.provenance.compiledAt,
        schemaVersion: WORKFLOW_PREPARED_SCHEMA_VERSION,
      });
      const { recompile } = commit;
      const recompiled =
        recompile === undefined
          ? []
          : [
              stampFromAmbient({
                type: CAPSULE_RECOMPILED_TYPE,
                data: CapsuleRecompiledData.parse({
                  operationId,
                  workflowId: capsule.identity.workflowId,
                  capsuleVersion: capsule.identity.capsuleVersion,
                  capsuleDigest: digest,
                  priorCapsuleVersion: recompile.priorCapsuleVersion,
                  priorDesignVersion: recompile.priorDesignVersion,
                  nextDesignVersion: recompile.nextDesignVersion,
                  declaredTasks: recompile.declaredTasks,
                  invalidatedTasks: recompile.invalidatedTasks,
                  bundleRefs: [ref],
                }),
                timestamp: capsule.provenance.compiledAt,
              }),
            ];
      const events = [...(commit.bootstrap?.rows.map(bootstrapInput) ?? []), ...announcements, ...recompiled, record];
      return ctx.eventStore
        .getAppender()
        .decideOnce<PreparedCapsuleReceipt>(operationId, requestDigest, (tx) => {
          const snapshot = tx.readStream(streamId);
          if (commit.bootstrap !== undefined && (snapshot.version !== 0 || snapshot.events.length !== 0)) {
            throw new ConcurrencyError({
              streamId, reducerId: 'prepare-bootstrap', expectedVersion: 0, actualVersion: snapshot.version, operationId,
            });
          }
          if (commit.bootstrap !== undefined) {
            events.forEach((event, index) => validateEventRowData(
              WorkflowEventBase.parse({ ...event, streamId, sequence: index + 1 }),
            ));
          }
          const expectedSequence = commit.bootstrap === undefined ? commit.expectedSequence : 0;
          return {
            streamId,
            events,
            ...(expectedSequence !== undefined ? { expectedSequence } : {}),
            ...(designUnits === undefined ? {} : { designUnits }),
            result: {
              operationId,
              streamId,
              workflowId: capsule.identity.workflowId,
              capsuleVersion: capsule.identity.capsuleVersion,
              capsuleDigest: digest,
              definitionVersion: capsule.identity.definitionVersion,
              capsule,
              tailSequence: snapshot.version + events.length,
              bundleRefs: [ref],
              ...(recompile !== undefined ? { recompile } : {}),
              ...(commit.capsuleDiff === undefined ? {} : { capsuleDiff: commit.capsuleDiff }),
              ...(commit.decisions === undefined ? {} : { decisions: commit.decisions }),
              ...(incompleteUnits.length === 0 ? {} : { designUnits: { incomplete: incompleteUnits } }),
            },
          };
        });
    });
  });
}

export type PreparedLookup =
  | {
      readonly found: true;
      readonly record: WorkflowPrepared;
      /** The stream sequence of the record. A row with a higher sequence came after the compilation. */
      readonly sequence: number;
      readonly capsule: RemitCapsuleV1;
      readonly definition: WorkflowDefinitionV1;
    }
  | { readonly found: false };

/**
 * The latest prepared record of one capsule version, with its stream sequence, or `undefined` with
 * no such record. `rows` is the stream in commit order, and it can hold rows of any type. A record
 * that the row schema refuses is skipped.
 */
export function preparedRecordOf(
  rows: readonly { readonly type: string; readonly sequence: number; readonly data?: unknown }[],
  capsuleVersion: number,
): { readonly record: WorkflowPrepared; readonly sequence: number } | undefined {
  let latest: { readonly record: WorkflowPrepared; readonly sequence: number } | undefined;
  for (const row of rows) {
    if (row.type !== WORKFLOW_PREPARED_TYPE) continue;
    const parsed = WorkflowPreparedData.safeParse(row.data);
    if (!parsed.success || parsed.data.capsuleVersion !== capsuleVersion) continue;
    latest = { record: parsed.data, sequence: row.sequence };
  }
  return latest;
}

/**
 * The last prepared record of the stream, of any capsule version, with its stream sequence, or
 * `undefined` with no record. `rows` is the stream in commit order, and it can hold rows of any
 * type. A record that the row schema refuses is skipped.
 */
export function latestPreparedRecordOf(
  rows: readonly { readonly type: string; readonly sequence: number; readonly data?: unknown }[],
): { readonly record: WorkflowPrepared; readonly sequence: number } | undefined {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (row === undefined || row.type !== WORKFLOW_PREPARED_TYPE) continue;
    const parsed = WorkflowPreparedData.safeParse(row.data);
    if (parsed.success) return { record: parsed.data, sequence: row.sequence };
  }
  return undefined;
}

/**
 * Finds the prepared record for one capsule version on one workflow stream, and reads the capsule
 * and definition back from custody with {@link capsuleOfRecord}. It matches by version alone, because versions are per stream.
 * The digest comparison checks which workflow a submitted capsule claims to be.
 * `found: false` means that no record exists. Custody bytes that do not match their record throw,
 * because that is corruption and a "not prepared" answer sends the caller to compile again.
 *
 * The lookup also gives the stream sequence of the record that it found.
 */
export async function findPreparedCapsule(
  ctx: DispatchContext,
  streamId: string,
  capsuleVersion: number,
  bundleStore?: RunBundleStore,
): Promise<PreparedLookup> {
  const rows = await ctx.eventStore.query(streamId, { type: WORKFLOW_PREPARED_TYPE });
  const latest = preparedRecordOf(rows, capsuleVersion);
  if (latest === undefined) return { found: false };
  const { record, sequence } = latest;

  const decoded = await capsuleOfRecord(record, bundleStore ?? ctx.eventStore.bundleStore);
  if (decoded === undefined) return { found: false };
  return { found: true, record, sequence, capsule: decoded.capsule, definition: decoded.definition };
}
