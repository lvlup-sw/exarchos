/** Builds immutable settlement custody from approved test terms. */
import { fixtureStageKernel } from './stage-kernel.js';
import { stagePathForDefinitionVersion } from '../../../src/workflow/stages/kernel.js';
import { contentDigest } from '../../../src/contract/capsule/capsule-digest.js';
import { PREPARE_COMPILER_VERSION } from '../../../src/contract/capsule/compiler-version.js';
import type { CapsuleScope, CapsuleStage, RemitCapsuleV1 } from '../../../src/contract/capsule/remit-capsule.js';
import type { PreparedBundleV1 } from '../../../src/contract/capsule/prepared-bundle.js';
import { partitionTypedGraph } from '../../../src/verbs/prepare/partition-tasks.js';
import { readDesignRecord } from '../../../src/workflow/design-record/read.js';
import type { DesignDecision, DesignTask } from '../../../src/workflow/design-record/schema.js';
import type { VerificationProfile } from '../../../src/workflow/verification/profile.js';

export function task(id: string, patch: Partial<DesignTask> = {}): DesignTask {
  return { id, title: id, implements: ['DR-1'], blockedBy: [], files: [`${id}.ts`], testFiles: [], riskTier: 'low',
    boundaryTouching: false, testLayer: 'unit', acceptance: ['Works.'], instructions: 'Build it.', parallelizable: false, ...patch };
}

/** The text of a typed design record with these tasks. The plan holds a decisions list only when `decisions` is given. */
export function textOf(
  tasks = [task('task-compile'), task('task-verify', { blockedBy: ['task-compile'] }), task('later')],
  decisions?: readonly DesignDecision[],
): string {
  const plan = { version: 1, requirements: ['DR-1'], tasks, ...(decisions === undefined ? {} : { decisions }) };
  return `## Design & Rationale\n### DR-1: Requirement\nKeep all work.\n## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

interface SettlementFixtureOptions {
  readonly capsule: RemitCapsuleV1;
  readonly scope: CapsuleScope;
  readonly baseCommit: string;
  readonly baseRef: string;
  readonly profile: VerificationProfile;
  readonly tasks: readonly DesignTask[];
  readonly definition?: PreparedBundleV1['definition'];
  readonly stepId?: string;
  readonly skipPhases?: readonly string[];
  readonly designRecord?: NonNullable<PreparedBundleV1['designRecord']>;
  /** The task context of each named task in place of the partitioned one, such as a context with bound knowledge. */
  readonly taskContexts?: ReadonlyMap<string, NonNullable<RemitCapsuleV1['graph']['tasks'][number]['taskContext']>>;
}

/** Returns a prepared bundle and the digest needed to record its approved plan. */
export function settlementFixture(options: SettlementFixtureOptions) {
  const { capsule, scope, baseCommit, baseRef, profile, tasks } = options;
  const definition = options.definition ?? fixtureStageKernel().definition;
  const stepId = options.stepId ?? 'delegate';
  const designRecord = options.designRecord ?? { reference: 'fixture.md', text: textOf([...tasks]) };
  const read = readDesignRecord(Buffer.from(designRecord.text), designRecord.reference);
  if (read.kind !== 'typed') throw new Error('The settlement fixture has no typed plan');
  const { snapshot } = read;
  const partition = partitionTypedGraph(snapshot, stepId);
  if (!partition.ok) throw new Error(partition.refusal.message);
  const { batch } = partition;
  const digest = contentDigest(definition);
  const path = stagePathForDefinitionVersion(definition.name.replace(/^remit\./, ''), digest);
  if (path === undefined) throw new Error('The fixture must use a built-in stage kernel');
  const first = path.stages.findIndex((stage) => stage.stepId === stepId);
  if (first === -1) throw new Error(`The fixture has no '${stepId}' stage`);
  const stages = path.stages.slice(first).map((stage): CapsuleStage => {
    const identity = { stageId: stage.stepId, stepId: stage.stepId };
    if (stage.kind === 'critic') {
      return { ...identity, kind: 'critic', reviewContext: {
        acceptance: { rule: 'compute-verdict-v1', maxHigh: 0, blockOnReason: true },
        invariantIds: capsule.settlementContract.invariantPolicy?.rules.map((rule) => rule.id) ?? [],
        resultContractRef: 'critic-result-v1',
      } };
    }
    if (stage.kind === 'document') {
      return { ...identity, kind: 'document', fact: stage.fact ?? 'validation.docsUpdated' };
    }
    return { ...identity, kind: stage.kind };
  });
  const taskResults = Object.fromEntries(snapshot.tasks.map((entry) => {
    const fields = capsule.contracts.taskResults[entry.id] ?? [
      { name: 'worktreePath', type: 'string' as const, required: true },
    ];
    const hasFork = fields.some((field) => field.name === 'forkCommit');
    return [entry.id, entry.blockedBy.length > 0 && !hasFork
      ? [...fields, { name: 'forkCommit', type: 'string' as const, required: true }]
      : fields];
  }));
  const requiredResults = capsule.settlementContract.requiredResults.filter((taskId) => snapshot.tasks.some((task) => task.id === taskId));
  const fixture: PreparedBundleV1 = {
    definition,
    designRecord,
    capsule: {
      ...capsule,
      identity: { ...capsule.identity, definitionVersion: contentDigest(definition) },
      graph: {
        ...capsule.graph,
        stages,
        tasks: batch.tasks.map(({ taskId, title, taskContext }) => ({
          taskId, title, stepId, stage: { kind: 'task-batch', stepId }, taskContext: options.taskContexts?.get(taskId) ?? taskContext,
        })),
        dependencies: [...batch.dependencies],
        joins: batch.joins.map((join) => ({ ...join, waitsFor: [...join.waitsFor], mode: 'all' })),
      },
      contracts: { ...capsule.contracts, taskInputs: {}, taskResults },
      provenance: {
        ...capsule.provenance,
        compilerVersion: PREPARE_COMPILER_VERSION,
        sources: [...capsule.provenance.sources.filter((source) => source.sourceId !== 'design-record'),
          { sourceId: 'design-record', digest: snapshot.digest }],
      },
      settlementContract: {
        ...capsule.settlementContract,
        scope,
        requiredResults: requiredResults.length > 0 ? requiredResults : snapshot.tasks.map((task) => task.id),
        ...(snapshot.tasks.length === 0 ? {} : { integration: {
          ref: baseRef.startsWith('refs/heads/') ? baseRef : `refs/heads/${baseRef}`,
        } }),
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
