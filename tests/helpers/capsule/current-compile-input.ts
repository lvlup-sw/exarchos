import type { CompileCapsuleInput } from '../../../src/verbs/prepare/compile-capsule.js';
import { nodeTestProfile } from '../verification-profile.js';

export function currentCompileInput(input: CompileCapsuleInput): CompileCapsuleInput {
  const designRef = input.designRef ?? 'plan.md';
  const designRecordDigest = input.designRecordDigest ?? 'c'.repeat(64);
  return {
    ...input,
    designRef,
    designRecordDigest,
    integrationRef: input.integrationRef ?? `refs/heads/${input.baseRef}`,
    verificationProfile: input.verificationProfile ?? nodeTestProfile(),
    pin: input.pin ?? {
      scope: { repository: '/repos/compiler/.git', checkout: '/repos/compiler', configDigest: 'e'.repeat(64) },
      baseCommit: 'b'.repeat(40),
    },
    batch: {
      ...input.batch,
      tasks: input.batch.tasks.map(task => ({
        ...task,
        taskContext: task.taskContext ?? {
          taskId: task.taskId,
          title: task.title,
          instructions: 'Implement the task.',
          files: ['src/example.ts'],
          testFiles: [],
          acceptance: ['Pass.'],
          riskTier: task.verification.riskTier,
          boundaryTouching: task.verification.boundaryTouching,
          testLayer: 'unit',
          blockedBy: input.batch.dependencies.filter(edge => edge.to === task.taskId).map(edge => edge.from),
          resultContractRef: task.taskId,
          source: { reference: designRef, digest: designRecordDigest, span: { start: 0, end: 1, startLine: 1, endLine: 1 } },
          knowledgeSlice: { invariantIds: [], adrRefs: [], symbols: [], files: [] },
        },
      })),
      joins: input.batch.joins.filter(join => join.forTaskId !== undefined),
    },
  };
}
