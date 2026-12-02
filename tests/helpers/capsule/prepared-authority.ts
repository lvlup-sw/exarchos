/** Hand-authored records bind the current capsule to an approved plan. */
import { settlementFixture, task, textOf } from './settlement-fixture.js';
import { nodeTestProfile } from '../verification-profile.js';
import { readDesignRecord } from '../../../src/workflow/design-record/read.js';

export { task, textOf } from './settlement-fixture.js';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadRemitConfigOutcome } from '../../../src/config/load-remit-config.js';
import { resolveVerificationProfile } from '../../../src/config/verification-profile.js';
import { capsuleDigest, contentDigest } from '../../../src/contract/capsule/capsule-digest.js';
import { baseValidCapsule } from './remit-capsule-fixtures.js';
import type { PreparedBundleV1 } from '../../../src/contract/capsule/prepared-bundle.js';
import { WorkflowPreparedData, type WorkflowEvent } from '../../../src/events/schemas.js';
import { DesignTaskSchema, type DesignTask } from '../../../src/workflow/design-record/schema.js';

/** Approve the profile resolved from a controlled fixture checkout. */
export function approvedProfileDigest(checkout: string): string {
  return contentDigest(resolveVerificationProfile(checkout, {
    loadConfig: root => loadRemitConfigOutcome(root, { findRepoRoot: () => root }),
  }));
}

/** Write a typed plan and approve its exact terms in an isolated test checkout. */
export async function approvedPlanIntent(checkout: string, tasks: DesignTask[], baseRef: string) {
  const designRef = 'approved-fixture-plan.md';
  const source = textOf(tasks);
  await writeFile(path.join(checkout, designRef), source);
  return {
    mode: 'compile' as const, designRef, baseRef,
    approval: {
      decision: 'approved' as const,
      designDigest: createHash('sha256').update(source).digest('hex'),
      verificationProfileDigest: approvedProfileDigest(checkout),
    },
  };
}

export function fixture(text = textOf(), typed = true): PreparedBundleV1 {
  const designRecord = { reference: 'unavailable/plan.md', text };
  const source = readDesignRecord(Buffer.from(text), designRecord.reference);
  const capsule = structuredClone(baseValidCapsule());
  const baseRef = 'feature/capsule-corpus';
  const complete = settlementFixture({
    capsule,
    scope: { repository: '/fixture/.git', checkout: '/fixture', configDigest: 'a'.repeat(64) },
    baseRef,
    baseCommit: 'b'.repeat(40),
    profile: nodeTestProfile(),
    tasks: source.kind === 'typed' ? source.snapshot.tasks.map(({ span: _span, ...entry }) => DesignTaskSchema.parse(entry)) : [task('task-verify')],
    ...(source.kind === 'typed' ? { designRecord } : {}),
  });
  return { capsule: complete.capsule, definition: complete.definition, ...(typed ? { designRecord } : {}) };
}
export function row(sequence: number, type: string, data: Record<string, unknown>): WorkflowEvent {
  return { streamId: 'wf-capsule-corpus', sequence, timestamp: '2026-11-13T00:00:00.000Z', type, schemaVersion: '1.0', data };
}
export function prepared(bundle = fixture(), sequence = 1): WorkflowEvent {
  const c = bundle.capsule;
  return row(sequence, 'workflow.prepared', WorkflowPreparedData.parse({ operationId: 'prepare:fixture', workflowId: c.identity.workflowId,
    workflowType: 'feature', capsuleVersion: c.identity.capsuleVersion, definitionVersion: c.identity.definitionVersion,
    designVersion: c.identity.designVersion, capsuleDigest: capsuleDigest(c), compilerVersion: c.provenance.compilerVersion,
    taskCount: c.graph.tasks.length, requestDigest: 'request',
    ...(bundle.designRecord ? { planRecordDigest: createHash('sha256').update(bundle.designRecord.text).digest('hex') } : {}),
    bundleRefs: [{ artifactId: 'run-bundle:fixture', digest: { algorithm: 'sha256', value: 'a'.repeat(64) } }] }));
}
