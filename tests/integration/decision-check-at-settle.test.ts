/**
 * Settle compares the cases of the emitted test of a decision check with the approved table, by digest and with no test run.
 * A changed case leaves the task unresolved with a finding that names the decision. An unchanged emitted test gives no finding.
 * @oracle-sources: ../../src/verbs/settle/check-tables.ts, the testgen emitter for the bound request, a real settle over a prepared capsule
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import { dispatch as testgen } from '../../src/testgen/contract/operations.js';
import type { DesignDecision } from '../../src/workflow/design-record/schema.js';
import {
  STREAM,
  baseValidCapsule,
  closeStore,
  openSeededStore,
  passingClaim,
  preparedCapsules,
  receiptOf,
  repository,
  seedPrepared,
  settle,
  withVersion,
} from '../helpers/capsule/settle-handler-fixture.js';

const VERSION = 90;
const EMITTED = 'tests/badge.test.ts';
const TABLE = [{ input: '0', expected: '0' }, { input: '99', expected: '99' }, { input: '100', expected: '99+' }];

const DECISIONS: readonly DesignDecision[] = [{
  id: 'D-badge', question: 'Badge text for a large count?', default: 'Show 99+ over 99.', status: 'approved', appliesTo: ['DR-1'], round: 1,
  check: { kind: 'testgen', cases: TABLE, domain: {
    input: { kind: 'integer', min: '0', max: '1000' },
    expected: { kind: 'string', alphabet: '0123456789+', minLength: 1, maxLength: 4 },
  } },
}];

/** The base capsule at design version `design-v1`. */
function checkCapsule(): RemitCapsuleV1 {
  const capsule = withVersion(baseValidCapsule(), VERSION);
  return { ...capsule, identity: { ...capsule.identity, designVersion: 'design-v1' } };
}

/** The text of the test file that testgen emits for the request that the capsule binds to `task-verify`. */
function emittedTest(): string {
  const request = preparedCapsules.get(VERSION)?.graph.tasks.find(node => node.taskId === 'task-verify')?.taskContext?.boundKnowledge?.checks?.[0]?.request;
  if (request === undefined) throw new Error('the capsule binds no check to task-verify');
  const result = testgen('generate_property_tests', { ...request, framework: 'vitest', frameworkVersion: '3.2.7',
    target: { path: EMITTED, bindingModule: 'src/badge-binding.ts' } });
  if (!result.ok) throw new Error(JSON.stringify(result));
  const lines = result.patch.split('\n');
  return `${lines.slice(lines.findIndex(line => line.startsWith('@@')) + 1).filter(line => line.startsWith('+')).map(line => line.slice(1)).join('\n')}\n`;
}

/** Commits the emitted test into the worktree of `task-verify` and lands it on the integration branch. */
async function commitEmitted(text: string): Promise<void> {
  await repository.commitIn('task-verify', { [EMITTED]: text });
  await repository.land('task-verify');
}

beforeEach(async () => {
  await openSeededStore();
  await seedPrepared(checkCapsule(), [], DECISIONS, { bindKnowledge: true });
});

afterEach(closeStore);

describe('a decision check at settle', () => {
  /** The bound request holds the approved table under the unit reference of the decision. */
  it('Prepare_BindsTheRequestOfTheApprovedTable_UnderTheUnitReference', () => {
    const checks = preparedCapsules.get(VERSION)?.graph.tasks.find(node => node.taskId === 'task-verify')?.taskContext?.boundKnowledge?.checks;
    expect(checks?.map(({ decisionId, request }) => [decisionId, request.propertyRef, request.cases])).toEqual([
      ['D-badge', `${STREAM}#D-badge@1`, TABLE],
    ]);
  });

  /** An emitted test with one changed expected value leaves the task unresolved, and the finding names the decision. */
  it('Settle_EmittedTestWithAChangedExpectedValue_LeavesTheTaskUnresolvedWithAFinding', async () => {
    const text = emittedTest();
    const edited = text.replace('\\"expected\\":\\"99+\\"', '\\"expected\\":\\"100\\"');
    expect(edited).not.toBe(text);
    await commitEmitted(edited);
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-edited', claims: [passingClaim()] }));
    expect(receipt.findings.map(finding => [finding.kind, finding.subject, finding.at])).toEqual([
      ['check-table-mismatch', 'task-verify', 'claims[0].checks.D-badge'],
    ]);
    expect(receipt.findings[0]?.message).toContain('"D-badge"');
    expect(receipt.findings[0]?.message).toContain(EMITTED);
    expect(receipt.acceptedTasks).toEqual([]);
  });

  /** An emitted test that holds each approved case gives no finding, and the batch accepts the task. */
  it('Settle_EmittedTestWithTheApprovedCases_GivesNoFinding', async () => {
    await commitEmitted(emittedTest());
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-kept', claims: [passingClaim()] }));
    expect(receipt.findings).toEqual([]);
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
  });
});
