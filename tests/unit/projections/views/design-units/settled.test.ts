/**
 * The fold of a settlement into the states and the results of the design units of its design version.
 * @oracle-sources: ../../../../../src/projections/views/design-units/settled.ts, literal units, literal batches and literal expected rows
 */
import { DESIGN_UNIT_LIFECYCLE, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { describe, expect, it } from 'vitest';
import { foldSettledUnits, settledBatchOf, settledUnitFold } from '../../../../../src/projections/views/design-units/settled.js';
import { foldPreparedUnits } from '../../../../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS, type DesignUnitRowSet } from '../../../../../src/storage/sqlite/design-unit-rows.js';

const DIGEST = `sha256:${'0'.repeat(64)}`;
const TIP = 'c'.repeat(40);

/** The common fields of a unit of the workflow `f` at design version 1. */
function base(id: string) {
  return { reference: `f#${id}@1`, feature: 'f', id, designVersion: 1, title: id, text: id, digest: DIGEST };
}

/** A decision unit that applies to the units `targets`. */
function decision(id: string, status: 'approved' | 'delegated', targets: readonly string[]): DesignUnitV1 {
  return { kind: 'decision', ...base(id), status, question: `${id}?`, default: 'The default.', appliesTo: targets.map(target => `f#${target}@1`), round: 1 };
}

/**
 * The rows of `f` after its prepare. The requirement `keep` has the tasks `parse` and `emit`, and `name` has the task `index`.
 * The decision `store-choice` is approved for `keep`. The decisions `index-choice` and `parser-choice` are delegated for `index` and `parse`.
 * With `decisions` false, the plan holds no decision.
 */
function prepared(decisions = true): DesignUnitRowSet {
  const tasks = [['parse', 'keep'], ['emit', 'keep'], ['index', 'name']] as const;
  const units: DesignUnitV1[] = [
    { kind: 'requirement', ...base('keep') }, { kind: 'requirement', ...base('name') },
    ...tasks.map(([id]): DesignUnitV1 => ({ kind: 'task', ...base(id), touches: [`src/${id}.ts`] })),
    ...(decisions ? [decision('store-choice', 'approved', ['keep']), decision('index-choice', 'delegated', ['index']), decision('parser-choice', 'delegated', ['parse'])] : []),
  ];
  const links = [
    ...tasks.map(([id, requirement]) => ({ kind: 'implements' as const, from: `f#${id}@1`, to: `f#${requirement}@1` })),
    ...(decisions ? [{ kind: 'appliesTo' as const, from: 'f#store-choice@1', to: 'f#keep@1' }, { kind: 'appliesTo' as const, from: 'f#index-choice@1', to: 'f#index@1' },
      { kind: 'appliesTo' as const, from: 'f#parser-choice@1', to: 'f#parse@1' }] : []),
  ];
  return foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, { sequence: 2, type: 'workflow.prepared', timestamp: 't2' }, { designVersion: 1, units, links });
}

/** A settlement record of the operation `op`, with the tasks that it leaves unresolved. */
function record(op: string, unresolved: readonly string[] = []) {
  return { operationId: op, ...(unresolved.length === 0 ? {} : { unresolvedTasks: unresolved.map(taskId => ({ taskId, cause: 'verification-failed' })) }) };
}

/**
 * A settlement bundle of design version 1 with these accepted tasks, findings and claims, and the integration tip.
 * Each finding is of the kind `verification-failed`, so a bundle with a finding has the outcome `corrective-capsule`.
 */
function bundle(batchId: string, accepted: readonly string[], claims: readonly Record<string, unknown>[], findings: readonly string[] = []) {
  return {
    capsule: { designVersion: 'design-v1', batchId }, outcome: findings.length === 0 ? 'settled' : 'corrective-capsule', acceptedTasks: accepted,
    findings: findings.map(subject => ({ kind: 'verification-failed', subject, at: 'claims[0]', message: 'It failed.' })),
    claims, verification: accepted.map(taskId => ({ taskId, outcome: 'verified' })), integration: { tip: TIP },
  };
}

/** A completed claim of a task, with its evidence and its choices. */
function claim(taskId: string, evidence: readonly Record<string, string>[] = [], rationale?: readonly Record<string, string>[]) {
  return { taskId, fields: {}, evidence, ...(rationale === undefined ? {} : { rationale }) };
}

const settledRow = (sequence: number, data: unknown) => ({ sequence, type: 'execution.settled', timestamp: `t${sequence}`, data });

/** The state rows that the fold added after the prepare, as reference, state and event type. */
function addedStates(rows: DesignUnitRowSet): string[][] {
  return rows.states.filter(state => state.eventType !== 'workflow.prepared').map(state => [state.reference, state.state, state.eventType]);
}

/** The results of the rows, parsed. */
function resultsOf(rows: DesignUnitRowSet): Record<string, unknown>[] {
  return rows.results.map(row => JSON.parse(row.result) as Record<string, unknown>);
}

describe('settlement fold', () => {
  /**
   * The batch accepts each task of `keep`. The tasks are settled and their results hold the claim, the verification and the tip.
   * `keep` is settled with the evidence and the tip of the batch. `parser-choice` holds the choice of the agent at the level `chosen`.
   * `store-choice` is settled under the batch. The units that the batch does not reach get no row.
   */
  it('Batch_AcceptsEachTaskOfARequirement_SettlesItWithTheEvidenceAndTipOfTheBatch', () => {
    const data = record('op-1');
    const document = bundle('batch-1', ['parse', 'emit'], [
      claim('parse', [{ kind: 'test', ref: 'run-1' }], [{ delegatedDecision: 'implementation-approach', statement: 'A table drives it.', decision: 'parser-choice' }]),
      claim('emit', [{ kind: 'test', ref: 'run-1' }, { kind: 'test', ref: 'run-2' }], [{ delegatedDecision: 'execution-order', statement: 'In sequence.' }]),
    ]);
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, document), settledRow(9, data), [], new Map());
    expect(addedStates(rows)).toEqual([
      ['f#parse@1', 'settled', 'execution.settled'], ['f#emit@1', 'settled', 'execution.settled'],
      ['f#keep@1', 'settled', 'execution.settled'], ['f#store-choice@1', 'settled', 'execution.settled'], ['f#parser-choice@1', 'settled', 'execution.settled'],
    ]);
    expect(resultsOf(rows)).toEqual([
      { kind: 'task', reference: 'f#parse@1', batchId: 'batch-1', status: 'completed', evidence: [{ kind: 'test', ref: 'run-1' }],
        verification: [{ outcome: 'verified' }], integrationTip: TIP, choices: [{ decision: 'f#parser-choice@1', statement: 'A table drives it.' }] },
      { kind: 'task', reference: 'f#emit@1', batchId: 'batch-1', status: 'completed',
        evidence: [{ kind: 'test', ref: 'run-1' }, { kind: 'test', ref: 'run-2' }], verification: [{ outcome: 'verified' }], integrationTip: TIP,
        choices: [{ delegatedDecision: 'execution-order', statement: 'In sequence.' }] },
      { kind: 'requirement', reference: 'f#keep@1', batchId: 'batch-1',
        evidence: [{ kind: 'test', ref: 'run-1' }, { kind: 'test', ref: 'run-2' }], integrationTip: TIP },
      { kind: 'decision', reference: 'f#store-choice@1', batchId: 'batch-1', level: 'settled-under' },
      { kind: 'decision', reference: 'f#parser-choice@1', batchId: 'batch-1', level: 'chosen', choices: [{ decision: 'f#parser-choice@1', statement: 'A table drives it.' }] },
    ]);
    expect(rows.results.every(row => row.sequence === 9 && row.eventType === 'execution.settled')).toBe(true);
  });

  /**
   * A finding on `parse` leaves it unresolved, with the status of its claim and its failed leaf. Its requirement becomes unresolved.
   * The task `emit` is settled. The decision of the requirement reaches `emit`, so it gets a result.
   * The decision of `parse` reaches only that task, so it gets a state and no result.
   */
  it('Finding_LeavesTheTaskAndItsRequirementUnresolved', () => {
    const data = record('op-2', ['parse']);
    const document = { ...bundle('batch-2', ['emit'], [{ ...claim('parse'), status: 'failed', reason: 'It broke.' }, claim('emit')], ['parse']),
      verification: [{ taskId: 'parse', outcome: 'failed', failedLeaf: 'static-analysis' }, { taskId: 'emit', outcome: 'verified' }] };
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, document), settledRow(9, data), [], new Map());
    expect(addedStates(rows)).toEqual([
      ['f#parse@1', 'unresolved', 'execution.settled'], ['f#emit@1', 'settled', 'execution.settled'],
      ['f#keep@1', 'unresolved', 'execution.settled'], ['f#store-choice@1', 'unresolved', 'execution.settled'], ['f#parser-choice@1', 'unresolved', 'execution.settled'],
    ]);
    expect(resultsOf(rows).map(result => [result.reference, result.kind, result.status ?? result.level])).toEqual([
      ['f#parse@1', 'task', 'failed'], ['f#emit@1', 'task', 'completed'], ['f#store-choice@1', 'decision', 'settled-under'],
    ]);
    expect(resultsOf(rows)[0]?.verification).toEqual([{ outcome: 'failed', failedLeaf: 'static-analysis' }]);
  });

  /** A delegated decision with no stated choice is settled under the batch, and a later batch that settles the last task settles its requirement. */
  it('DelegatedDecisionWithNoChoice_IsSettledUnder_AndALaterBatchCompletesTheRequirement', () => {
    const first = record('op-3');
    const rows = foldSettledUnits(prepared(), settledBatchOf(first, bundle('batch-3', ['parse'], [claim('parse')])), settledRow(9, first), [], new Map());
    expect(addedStates(rows)).toEqual([['f#parse@1', 'settled', 'execution.settled'], ['f#parser-choice@1', 'settled', 'execution.settled']]);
    expect(resultsOf(rows).map(result => [result.reference, result.level])).toEqual([
      ['f#parse@1', undefined], ['f#store-choice@1', 'settled-under'], ['f#parser-choice@1', 'settled-under'],
    ]);
    const second = record('op-4');
    const next = foldSettledUnits(rows, settledBatchOf(second, bundle('batch-4', ['emit'], [claim('emit')])), settledRow(12, second), [], new Map());
    expect(addedStates(next).slice(2)).toEqual([
      ['f#emit@1', 'settled', 'execution.settled'], ['f#keep@1', 'settled', 'execution.settled'], ['f#store-choice@1', 'settled', 'execution.settled'],
    ]);
  });

  /** A capsule whose plan holds no decision folds to units with a state, and no decision unit and no decision result exist. */
  it('PlanWithNoDecisions_FoldsToUnitsWithAStateAndNoDecision', () => {
    const data = record('op-5');
    const rows = foldSettledUnits(prepared(false), settledBatchOf(data, bundle('batch-5', ['index'], [claim('index')])), settledRow(9, data), [], new Map());
    expect(addedStates(rows)).toEqual([['f#index@1', 'settled', 'execution.settled'], ['f#name@1', 'settled', 'execution.settled']]);
    expect(rows.units.some(unit => unit.kind === 'decision')).toBe(false);
    expect(resultsOf(rows).map(result => result.kind)).toEqual(['task', 'requirement']);
  });

  /** A batch of a design version with no units leaves the rows as they are. So does a batch of a version id of another form. */
  it('DesignVersionWithNoUnits_LeavesTheRows', () => {
    const data = record('op-6');
    for (const designVersion of ['design-v2', 'design-1']) {
      const document = { ...bundle('batch-6', ['parse'], [claim('parse')]), capsule: { designVersion, batchId: 'batch-6' } };
      const rows = prepared();
      expect(foldSettledUnits(rows, settledBatchOf(data, document), settledRow(9, data), [], new Map())).toBe(rows);
    }
  });

  /**
   * The rows of a decision round feed the history of their tasks as related rows, in ledger order. They write no state row.
   * An accepted deviation, a rejected deviation and a revision each add one related row for each task that they name.
   * A row of another settle call adds nothing.
   */
  it('DecisionRows_FeedTheHistoryAsRelatedRows_AndWriteNoState', () => {
    const data = record('op-7');
    const related = [
      { sequence: 7, type: 'design.revised', timestamp: 't7', data: { operationId: 'op-7', affectedTasks: ['index'] } },
      { sequence: 5, type: 'deviation.decided', timestamp: 't5', data: { operationId: 'op-7', deviationId: 'dev:a', decision: 'accepted', actor: 'human:r', rationale: 'Fine.' } },
      { sequence: 6, type: 'deviation.decided', timestamp: 't6', data: { operationId: 'op-7', deviationId: 'dev:b', decision: 'rejected', actor: 'human:r', rationale: 'No.' } },
    ];
    const proposals = new Map([['dev:a', ['index']], ['dev:b', ['emit']]]);
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, bundle('batch-7', [], [])), settledRow(8, data), related, proposals);
    expect(addedStates(rows)).toEqual([]);
    expect(rows.related).toEqual([
      { reference: 'f#index@1', sequence: 5, eventType: 'deviation.decided', timestamp: 't5' },
      { reference: 'f#emit@1', sequence: 6, eventType: 'deviation.decided', timestamp: 't6' },
      { reference: 'f#index@1', sequence: 7, eventType: 'design.revised', timestamp: 't7' },
    ]);
    const fold = settledUnitFold(bundle('batch-7', [], []), [
      { sequence: 3, type: 'deviation.proposed', timestamp: 't3', data: { deviationId: 'dev:b', affectedTasks: ['emit'] } },
    ]);
    const committed = [
      { sequence: 5, type: 'deviation.decided', timestamp: 't5', data: { operationId: 'other', deviationId: 'dev:b', decision: 'rejected' } },
      { sequence: 6, type: 'deviation.decided', timestamp: 't6', data: { operationId: 'op-7', deviationId: 'dev:b', decision: 'rejected' } },
      settledRow(8, data),
    ];
    const folded = fold(prepared(), committed);
    expect(addedStates(folded)).toEqual([]);
    expect(folded.related).toEqual([{ reference: 'f#emit@1', sequence: 6, eventType: 'deviation.decided', timestamp: 't6' }]);
  });

  /**
   * A rejected deviation leaves the state that the last settlement row set. The task `parse` stays settled after the rejection.
   * An accepted deviation in the same settle call as a settlement adds a related row, and the settlement row sets the state.
   */
  it('RejectedDeviation_LeavesTheStateOfTheLastSettlement', () => {
    const first = record('op-15');
    const settled = foldSettledUnits(prepared(), settledBatchOf(first, bundle('batch-15', ['parse'], [claim('parse')])), settledRow(9, first), [], new Map());
    const data = record('op-16');
    const related = [
      { sequence: 10, type: 'deviation.decided', timestamp: 't10', data: { operationId: 'op-16', deviationId: 'dev:c', decision: 'rejected', actor: 'human:r' } },
      { sequence: 11, type: 'deviation.decided', timestamp: 't11', data: { operationId: 'op-16', deviationId: 'dev:d', decision: 'accepted', actor: 'human:r' } },
    ];
    const rows = foldSettledUnits(settled, settledBatchOf(data, bundle('batch-16', ['emit'], [claim('emit')])), settledRow(12, data), related,
      new Map([['dev:c', ['parse']], ['dev:d', ['emit']]]));
    expect(addedStates(rows).filter(([reference]) => reference === 'f#parse@1')).toEqual([['f#parse@1', 'settled', 'execution.settled']]);
    expect(addedStates(rows).slice(2)).toEqual([
      ['f#emit@1', 'settled', 'execution.settled'], ['f#keep@1', 'settled', 'execution.settled'], ['f#store-choice@1', 'settled', 'execution.settled'],
    ]);
    expect(rows.states.every(state => state.eventType === 'workflow.prepared' || state.eventType === 'execution.settled')).toBe(true);
    expect(rows.related.map(row => [row.reference, row.eventType, row.sequence])).toEqual([
      ['f#parse@1', 'deviation.decided', 10], ['f#emit@1', 'deviation.decided', 11],
    ]);
  });

  /**
   * A stored settlement can hold text of white space only, which the result contract refuses. The fold does not throw.
   * It drops a blank evidence entry, a blank choice and a blank failed leaf. A blank batch id writes the states and no result.
   */
  it('StoredSettlementWithBlankText_FoldsWithoutThrowing', () => {
    const data = record('op-8', ['emit']);
    const document = {
      ...bundle('batch-8', ['parse'], [
        claim('parse', [{ kind: ' ', ref: 'run-1' }, { kind: 'test', ref: '\t' }, { kind: 'test', ref: 'run-2' }],
          [{ delegatedDecision: 'implementation-approach', statement: ' ', decision: 'parser-choice' }, { delegatedDecision: ' ', statement: 'In order.' }]),
        { ...claim('emit'), status: 'failed', reason: 'It broke.' },
      ], ['emit']),
      verification: [{ taskId: 'parse', outcome: 'verified' }, { taskId: 'emit', outcome: 'failed', failedLeaf: ' ' }],
    };
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, document), settledRow(9, data), [], new Map());
    const results = resultsOf(rows);
    expect(results.find(result => result.reference === 'f#parse@1')).toMatchObject({ evidence: [{ kind: 'test', ref: 'run-2' }], choices: [] });
    expect(results.find(result => result.reference === 'f#emit@1')?.verification).toEqual([{ outcome: 'failed' }]);
    expect(results.find(result => result.reference === 'f#parser-choice@1')).toEqual({ kind: 'decision', reference: 'f#parser-choice@1', batchId: 'batch-8', level: 'settled-under' });

    const blank = { ...document, capsule: { designVersion: 'design-v1', batchId: ' ' } };
    const unnamed = foldSettledUnits(prepared(), settledBatchOf(data, blank), settledRow(9, data), [], new Map());
    expect(addedStates(unnamed)).toEqual(addedStates(rows));
    expect(unnamed.results).toEqual([]);
  });

  /**
   * A refused batch verifies nothing. Its deviation names the settled task `parse`, so the finding has that task as its subject.
   * The batch still lists `emit` as accepted. The fold at the commit and the fold of a rebuild change no unit.
   */
  it('RejectedBatch_WithAFindingOnASettledTask_ChangesNoUnit', () => {
    const first = record('op-9');
    const settled = foldSettledUnits(prepared(), settledBatchOf(first, bundle('batch-9', ['parse'], [claim('parse')])), settledRow(9, first), [], new Map());
    const data = record('op-10');
    const document = {
      ...bundle('batch-10', ['emit'], [claim('emit')]), outcome: 'rejected',
      findings: [{ kind: 'deviation-names-finished-task', subject: 'parse', at: 'deviations[0].affectedTasks[0]', message: 'It is finished.' }],
    };
    expect(foldSettledUnits(settled, settledBatchOf(data, document), settledRow(12, data), [], new Map())).toEqual(settled);
    expect(settledUnitFold(document, [])(settled, [settledRow(12, data)])).toEqual(settled);
  });

  /**
   * A revision of a settle call adds a related row to the task `index` and leaves it approved. Only a later prepare marks it revised.
   * A stale batch then verifies nothing. Its claim of `index` gets the finding `claim-superseded-by-revision`.
   * The rows stay as they are, and the fold writes no result for the claim that settle did not judge.
   */
  it('RecompileRequiredBatch_KeepsTheStateAfterARevision_AndWritesNoResult', () => {
    const revised = foldSettledUnits(prepared(), settledBatchOf(record('op-11'), bundle('batch-11', [], [])), settledRow(8, record('op-11')),
      [{ sequence: 7, type: 'design.revised', timestamp: 't7', data: { operationId: 'op-11', affectedTasks: ['index'] } }], new Map());
    expect(addedStates(revised)).toEqual([]);
    expect(revised.states.filter(state => state.reference === 'f#index@1').map(state => state.state)).toEqual(['approved']);
    expect(revised.related).toEqual([{ reference: 'f#index@1', sequence: 7, eventType: 'design.revised', timestamp: 't7' }]);
    const data = record('op-12');
    const document = {
      ...bundle('batch-12', [], [claim('index')]), outcome: 'recompile-required',
      findings: [{ kind: 'claim-superseded-by-revision', subject: 'index', at: 'claims[0].taskId', message: 'A revision names it.' }],
    };
    const rows = foldSettledUnits(revised, settledBatchOf(data, document), settledRow(12, data), [], new Map());
    expect(rows).toEqual(revised);
    expect(rows.results).toEqual([]);
  });

  /** In a corrective batch, only a task that the record names is unresolved. A finding whose subject is another task changes nothing. */
  it('CorrectiveBatch_LeavesOnlyTheTasksOfTheRecordUnresolved', () => {
    const data = record('op-13', ['parse']);
    const document = { ...bundle('batch-13', [], [{ ...claim('parse'), status: 'failed', reason: 'It broke.' }], ['parse', 'index']) };
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, document), settledRow(9, data), [], new Map());
    expect(addedStates(rows).map(([reference, state]) => [reference, state])).toEqual([
      ['f#parse@1', 'unresolved'], ['f#keep@1', 'unresolved'], ['f#store-choice@1', 'unresolved'], ['f#parser-choice@1', 'unresolved'],
    ]);
  });

  /** An outcome that this build does not know does not verify, so the fold changes no unit. A bundle with no outcome does not parse. */
  it('UnknownOutcome_ChangesNoUnit_AndABundleWithNoOutcomeThrows', () => {
    const data = record('op-14');
    const rows = prepared();
    expect(foldSettledUnits(rows, settledBatchOf(data, { ...bundle('batch-14', ['parse'], [claim('parse')]), outcome: 'later-outcome' }),
      settledRow(9, data), [], new Map())).toEqual(rows);
    expect(() => settledBatchOf(data, { ...bundle('batch-14', ['parse'], [claim('parse')]), outcome: undefined })).toThrow();
  });
  /**
   * Four settle calls move `parse` and its requirement `keep` through each transition of the table with the settlement trigger.
   * Each state change of the fold is a transition of the table, and each such transition of the table occurs.
   */
  it('SettleSteps_TakeEachSettlementTransitionOfTheTable', () => {
    let rows = prepared();
    const steps: [readonly string[], readonly string[]][] = [[['emit'], ['parse']], [['parse'], []], [[], ['parse']], [['parse'], []]];
    for (const [index, [accepted, unresolved]] of steps.entries()) {
      const data = record(`op-${20 + index}`, unresolved);
      const document = bundle(`batch-${20 + index}`, accepted, [...accepted, ...unresolved].map(taskId => claim(taskId)), unresolved);
      rows = foldSettledUnits(rows, settledBatchOf(data, document), settledRow(20 + index, data), [], new Map());
    }
    const observed = new Set<string>();
    for (const reference of new Set(rows.states.map(state => state.reference))) {
      const states = rows.states.filter(state => state.reference === reference);
      for (const [index, state] of states.entries()) {
        if (index > 0 && state.eventType === 'execution.settled') observed.add(`${states[index - 1]?.state} -> ${state.state}`);
      }
    }
    const table = DESIGN_UNIT_LIFECYCLE.transitions.filter(transition => transition.trigger.eventType === 'execution.settled')
      .map(transition => `${transition.from ?? 'no state'} -> ${transition.to}`);
    expect([...observed].sort()).toEqual([...new Set(table)].sort());
    expect(rows.states.filter(state => state.reference === 'f#parse@1').map(state => state.state))
      .toEqual(['approved', 'unresolved', 'settled', 'unresolved', 'settled']);
    expect(rows.states.filter(state => state.reference === 'f#keep@1').map(state => state.state))
      .toEqual(['approved', 'unresolved', 'settled', 'unresolved', 'settled']);
  });

  /**
   * The batch accepts only `index`. The requirement `keep`, its tasks and the decision `store-choice` get no state row.
   * The claim of `index` names `parser-choice`, whose task the batch does not reach. That decision gets no state and still gets its result.
   */
  it('BatchThatReachesNoTaskOfAUnit_GivesItNoState', () => {
    const data = record('op-30');
    const document = bundle('batch-30', ['index'], [
      claim('index', [], [{ delegatedDecision: 'implementation-approach', statement: 'A map.', decision: 'parser-choice' }]),
    ]);
    const rows = foldSettledUnits(prepared(), settledBatchOf(data, document), settledRow(30, data), [], new Map());
    expect(addedStates(rows).map(([reference, state]) => [reference, state])).toEqual([
      ['f#index@1', 'settled'], ['f#name@1', 'settled'], ['f#index-choice@1', 'settled'],
    ]);
    expect(resultsOf(rows).find(result => result.reference === 'f#parser-choice@1')).toEqual({
      kind: 'decision', reference: 'f#parser-choice@1', batchId: 'batch-30', level: 'chosen',
      choices: [{ decision: 'f#parser-choice@1', statement: 'A map.' }],
    });
  });

  /**
   * The decision `store-choice` is approved, and the rows already hold the states of its tasks `parse` and `emit`.
   * The batch reaches neither task. It accepts `index`, whose claim states a choice for `store-choice`, so that task counts as reached.
   * The decision takes the state of its tasks: settled when both are settled, unresolved when one is unresolved.
   */
  it('AcceptedChoiceNamesADecisionWhoseTasksTheBatchDoesNotReach_DecisionTakesTheStateOfItsTasks', () => {
    const data = record('op-34');
    const document = bundle('batch-34', ['index'], [
      claim('index', [], [{ delegatedDecision: 'implementation-approach', statement: 'One file.', decision: 'store-choice' }]),
    ]);
    for (const [emit, expected] of [['settled', 'settled'], ['unresolved', 'unresolved']] as const) {
      const base = prepared();
      const taskRows = [['f#parse@1', 'settled'], ['f#emit@1', emit]].map(([reference, state]) => ({
        reference, state, sequence: 3, eventType: 'execution.settled', timestamp: 't3' }));
      const rows = foldSettledUnits({ ...base, states: [...base.states, ...taskRows] }, settledBatchOf(data, document), settledRow(34, data), [], new Map());
      expect(addedStates(rows).slice(taskRows.length).map(([reference, state]) => [reference, state])).toEqual([
        ['f#index@1', 'settled'], ['f#name@1', 'settled'], ['f#store-choice@1', expected], ['f#index-choice@1', 'settled'],
      ]);
      expect(resultsOf(rows).find(result => result.reference === 'f#store-choice@1')).toEqual({
        kind: 'decision', reference: 'f#store-choice@1', batchId: 'batch-34', level: 'settled-under',
        choices: [{ decision: 'f#store-choice@1', statement: 'One file.' }],
      });
    }
  });

  /**
   * A task that is superseded in its own stream, or terminal in another stream, has no settle transition in the table.
   * The batch accepts it, so it gets its result and no state row, and its requirement stays approved.
   */
  it('TerminalTask_GetsItsResultAndNoState', () => {
    const base = prepared(false);
    const superseded = { ...base, states: [...base.states, { reference: 'f#index@1', state: 'superseded', sequence: 3, eventType: 'workflow.prepared', timestamp: 't3' }] };
    const data = record('op-31');
    const document = bundle('batch-31', ['index'], [claim('index')]);
    for (const [rows, elsewhere] of [[superseded, () => undefined], [base, (reference: string) => (reference === 'f#index@1' ? 'revised' : undefined)]] as const) {
      const folded = foldSettledUnits(rows, settledBatchOf(data, document), settledRow(31, data), [], new Map(), elsewhere);
      expect(addedStates(folded)).toEqual([]);
      expect(resultsOf(folded).map(result => [result.reference, result.kind])).toEqual([['f#index@1', 'task']]);
    }
  });

  /**
   * A later workflow supersedes only `parse` after the batch that settled it. A second batch settles `emit`.
   * The facts of `keep` and its decision read the state of `parse` in this stream, so both are settled and `keep` gets its result.
   * The superseded state of `parse` in the other stream is only the state before the row of `parse` itself.
   */
  it('TaskSupersededElsewhereAfterItSettled_StillCountsAsSettledForItsRequirement', () => {
    const first = record('op-32');
    const rows = foldSettledUnits(prepared(), settledBatchOf(first, bundle('batch-32', ['parse'], [claim('parse')])), settledRow(32, first), [], new Map());
    const second = record('op-33');
    const elsewhere = (reference: string) => (reference === 'f#parse@1' ? 'superseded' : undefined);
    const next = foldSettledUnits(rows, settledBatchOf(second, bundle('batch-33', ['emit'], [claim('emit')])), settledRow(33, second), [], new Map(), elsewhere);
    expect(addedStates(next).slice(addedStates(rows).length)).toEqual([
      ['f#emit@1', 'settled', 'execution.settled'], ['f#keep@1', 'settled', 'execution.settled'], ['f#store-choice@1', 'settled', 'execution.settled'],
    ]);
    expect(resultsOf(next).slice(rows.results.length).map(result => [result.reference, result.kind])).toEqual([
      ['f#emit@1', 'task'], ['f#keep@1', 'requirement'], ['f#store-choice@1', 'decision'],
    ]);
  });
});
