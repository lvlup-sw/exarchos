/** Builds immutable settlement custody from approved test terms. */
import { contentDigest } from '../../../src/contract/capsule/capsule-digest.js';
import { IMMUTABLE_COMPILER_VERSION } from '../../../src/contract/capsule/compiler-policy.js';
import type { CapsuleScope, ExarchosCapsuleV1 } from '../../../src/contract/capsule/exarchos-capsule.js';
import type { PreparedBundleV1 } from '../../../src/contract/capsule/prepared-bundle.js';
import { partitionTypedGraph } from '../../../src/verbs/prepare/partition-tasks.js';
import { builtInDefinition } from '../../../src/workflow/definitions/built-in.js';
import { readDesignRecord } from '../../../src/workflow/design-record/read.js';
import type { DesignTask } from '../../../src/workflow/design-record/schema.js';
import type { VerificationProfile } from '../../../src/workflow/verification/profile.js';
import { textOf } from './prepared-authority.js';

interface SettlementFixtureOptions {
  readonly capsule: ExarchosCapsuleV1;
  readonly scope: CapsuleScope;
  readonly baseCommit: string;
  readonly baseRef: string;
  readonly profile: VerificationProfile;
  readonly tasks: readonly DesignTask[];
  readonly definition?: PreparedBundleV1['definition'];
  readonly stepId?: string;
  readonly skipPhases?: readonly string[];
}

/** Returns a compiler-8 bundle and the digest needed to record its approved plan. */
export function settlementFixture(options: SettlementFixtureOptions) {
  const { capsule, scope, baseCommit, baseRef, profile, tasks } = options;
  const definition = options.definition ?? builtInDefinition('feature');
  const stepId = options.stepId ?? 'delegate';
  const designRecord = { reference: 'fixture.md', text: textOf([...tasks]) };
  const read = readDesignRecord(Buffer.from(designRecord.text), designRecord.reference);
  if (read.kind !== 'typed') throw new Error('The settlement fixture has no typed plan');
  const { snapshot } = read;
  const partition = partitionTypedGraph(snapshot, stepId);
  if (!partition.ok) throw new Error(partition.refusal.message);
  const { batch } = partition;
  const taskResults = Object.fromEntries(snapshot.tasks.map((entry) => {
    const fields = capsule.contracts.taskResults[entry.id] ?? [
      { name: 'worktreePath', type: 'string' as const, required: true },
    ];
    const hasFork = fields.some((field) => field.name === 'forkCommit');
    return [entry.id, entry.blockedBy.length > 0 && !hasFork
      ? [...fields, { name: 'forkCommit', type: 'string' as const, required: true }]
      : fields];
  }));
  const fixture: PreparedBundleV1 = {
    definition,
    designRecord,
    capsule: {
      ...capsule,
      identity: { ...capsule.identity, definitionVersion: contentDigest(definition) },
      graph: {
        ...capsule.graph,
        tasks: batch.tasks.map(({ taskId, title, taskContext }) => ({
          taskId, title, stepId, stage: { kind: 'task-batch', stepId }, taskContext,
        })),
        dependencies: [...batch.dependencies],
        joins: batch.joins.map((join) => ({ ...join, waitsFor: [...join.waitsFor], mode: 'all' })),
      },
      contracts: { ...capsule.contracts, taskInputs: {}, taskResults },
      provenance: {
        ...capsule.provenance,
        compilerVersion: IMMUTABLE_COMPILER_VERSION,
        sources: [...capsule.provenance.sources.filter((source) => source.sourceId !== 'design-record'),
          { sourceId: 'design-record', digest: snapshot.digest }],
      },
      settlementContract: {
        ...capsule.settlementContract,
        scope,
        skipPhases: [...(options.skipPhases ?? [])],
        verificationMode: 'immutable-task-diff-v1',
        verificationProfile: profile,
        verificationProfileApproval: contentDigest(profile),
        taskVerification: Object.fromEntries(snapshot.tasks.map((entry) => [entry.id, {
          baseCommit, baseRef, riskTier: entry.riskTier, boundaryTouching: entry.boundaryTouching,
        }])),
      },
    },
  };
  return { ...fixture, designRecord, planDigest: snapshot.digest };
}
