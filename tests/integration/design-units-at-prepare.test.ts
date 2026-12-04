/**
 * Prepare writes the units of the design in the commit that pins the capsule, and a rebuild from the ledger gives the same rows.
 * @oracle-sources: ../../src/projections/views/design-units/store.ts, literal authored plans and their expected units
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DesignUnitLinkV1Schema,
  DesignUnitStateV1Schema,
  DesignUnitV1Schema,
} from '@lvlup-sw/strategos-contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { decodePreparedBundle } from '../../src/contract/capsule/prepared-bundle.js';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../src/events/store.js';
import {
  designUnitRowsFromLedger,
  readDesignUnitFold,
  readDesignUnitStore,
  rebuildDesignUnits,
} from '../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { findPreparedCapsule } from '../../src/verbs/prepare/prepared-record.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';
import { contractRowsOf } from '../helpers/design-units/contract-rows.js';

const STREAM = 'unit-store';
const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

/** Each store that a test opened. After each test, each row of each store must parse with the schemas of the package. */
const opened: EventStore[] = [];

afterEach(async () => {
  try {
    for (const events of opened.splice(0)) contractRowsOf(events);
  } finally {
    for (const close of cleanup.splice(0).reverse()) await close();
  }
});

/** A record with a title, two requirements, a prose section, the plan and its decisions. */
function recordOf(tasks: readonly DesignTask[], decisions: readonly Record<string, unknown>[]): string {
  const plan = { version: 1, requirements: ['DR-1', 'DR-2'], decisions, tasks };
  return '# Unit store\nWhy the store exists.\n## Design & Rationale\n### Problem Statement\nThe problem.\n' +
    '### DR-1: Requirement\nKeep all work.\n### DR-2: Second requirement\nKeep the rest.\n' +
    `## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

const TASKS = [
  task('root', { title: 'Root task', files: ['src/a.ts'], testFiles: ['tests/a.test.ts'], acceptance: ['A holds.', 'B holds.'] }),
  task('left', { implements: ['DR-1', 'DR-2'], blockedBy: ['root'] }),
];

const DECISIONS = [
  { id: 'D-1', question: 'Which store?', default: 'SQLite.', status: 'approved', appliesTo: ['DR-1'], round: 1 },
  { id: 'D-2', question: 'Which name?', default: 'Units.', status: 'answered', answer: 'Design units.', appliesTo: ['left'], round: 1 },
  { id: 'D-3', question: 'Which order?', default: 'Source order.', status: 'delegated', appliesTo: ['DR-2'], round: 1 },
];

async function fixture(first: string) {
  let text = first;
  const root = makeTempDir('design-units-');
  cleanup.push(() => rmrfAsync(root));
  const checkout = path.join(root, 'checkout');
  await mkdir(checkout);
  await writeFile(path.join(checkout, 'plan.md'), text);
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  opened.push(events);
  await events.append(STREAM, { type: 'workflow.started', schemaVersion: '1.1', data: {
    featureId: STREAM, workflowType: 'feature', initialPhase: 'delegate',
  } });
  await events.append(STREAM, { type: 'state.patched', data: { patch: { 'synthesis.integrationBranch': BASE } } });
  const deps: PrepareDeps = {
    now: () => '2026-12-03T00:00:00.000Z', catalogInvariants: () => [],
    scopeGit: {
      observe: async () => ({ kind: 'repository', toplevel: checkout, repository: path.join(checkout, '.git') }),
      commitOf: async (_checkout, ref) => ref.startsWith('refs/tags/') ? { kind: 'absent' } : { kind: 'commit', commit: HEAD },
      isAncestor: async () => ({ kind: 'ancestor' }),
    },
  };
  const prepare = async (next?: string) => {
    if (next !== undefined) text = next;
    await writeFile(path.join(checkout, 'plan.md'), text);
    const identity = deriveLocalOperatorIdentity(stateDir);
    const dispatch = mintDispatchContext(undefined, snapshotCallerAuthorization(identity,
      createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'remit'])));
    const result = await runWithDispatchContext(dispatch, () => handlePrepare({ featureId: STREAM, repoRoot: checkout, intent: {
      mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout),
        designDigest: createHash('sha256').update(text).digest('hex') },
    } }, stateDir, { stateDir, eventStore: events, enableTelemetry: false }, deps));
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    return PreparedCapsuleReceiptData.parse(result.data);
  };
  return { events, prepare };
}

const ref = (id: string) => `${STREAM}#${id}@1`;

/** Appends a settlement row of `capsuleVersion` whose bundle digest custody does not hold. */
async function appendSettlementWithoutCustody(events: EventStore, capsuleVersion: number): Promise<void> {
  await events.append(STREAM, { type: 'execution.settled', data: {
    operationId: `settle-gone:${capsuleVersion}`, capsuleVersion, batchId: 'batch-gone', acceptedTasks: [],
    bundleRefs: [{ artifactId: `run-bundle:settlement:batch-gone:${capsuleVersion}`, digest: { algorithm: 'sha256', value: 'f'.repeat(64) } }],
  } });
}
const digestOf = (text: string) => `sha256:${contentDigest(text)}`;

describe('design units at prepare', () => {
  /** Each requirement, task, decision and section is one unit in the contract shape, with its reference, title, text and digest. */
  it('Prepare_WritesEachUnitOfTheDesign_InTheContractShapes', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    const store = readDesignUnitStore(s.events, STREAM);
    expect(store.units.map(unit => [unit.kind, unit.reference, unit.title])).toEqual([
      ['requirement', ref('DR-1'), 'DR-1: Requirement'],
      ['requirement', ref('DR-2'), 'DR-2: Second requirement'],
      ['task', ref('root'), 'Root task'],
      ['task', ref('left'), 'left'],
      ['decision', ref('D-1'), 'Which store?'],
      ['decision', ref('D-2'), 'Which name?'],
      ['decision', ref('D-3'), 'Which order?'],
      ['section', ref('sec-unit-store'), 'Unit store'],
      ['section', ref('sec-design-rationale'), 'Design & Rationale'],
      ['section', ref('sec-problem-statement'), 'Problem Statement'],
      ['section', ref('sec-tasks'), 'Tasks'],
    ]);
    for (const unit of store.units) expect(DesignUnitV1Schema.parse(unit)).toEqual(unit);
    const unit = (id: string) => store.units.find(entry => entry.id === id);
    expect(unit('DR-1')).toEqual({ kind: 'requirement', reference: ref('DR-1'), feature: STREAM, id: 'DR-1', designVersion: 1,
      title: 'DR-1: Requirement', text: 'Keep all work.', digest: digestOf('Keep all work.') });
    expect(unit('root')).toMatchObject({ text: 'Build it.\n\nAcceptance:\n- A holds.\n- B holds.', touches: ['src/a.ts', 'tests/a.test.ts'] });
    expect(unit('D-1')).toMatchObject({ status: 'approved', text: 'D-1: Which store?\nSQLite.', appliesTo: [ref('DR-1')], round: 1,
      digest: digestOf('D-1: Which store?\nSQLite.') });
    expect(unit('D-2')).toMatchObject({ status: 'answered', answer: 'Design units.', text: 'D-2: Which name?\nDesign units.' });
    expect(unit('D-3')).toMatchObject({ status: 'delegated', text: 'Which order?\nDefault: Source order.' });
    expect(unit('sec-problem-statement')?.text).toBe('The problem.');
    expect(unit('sec-tasks')?.text).toBe('');
  });

  /** The digest of an approved decision unit is the digest of the bound decision that the capsule holds. */
  it('DecisionUnitDigest_MatchesTheBoundDecisionOfTheCapsule', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    const receipt = await s.prepare();
    const bound = receipt.capsule.graph.tasks.find(node => node.taskId === 'left')?.taskContext?.boundKnowledge?.decisions ?? [];
    const store = readDesignUnitStore(s.events, STREAM);
    for (const id of ['D-1', 'D-2']) {
      const digest = store.units.find(entry => entry.id === id)?.digest;
      expect(bound.map(entry => `sha256:${entry.digest}`)).toContain(digest);
    }
  });

  /** The relations: a task implements requirements and touches files, and a decision applies to requirements or tasks. */
  it('Prepare_WritesTheRelations', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    const { links } = readDesignUnitStore(s.events, STREAM);
    for (const link of links) expect(DesignUnitLinkV1Schema.parse(link)).toEqual(link);
    expect(links).toEqual([
      { kind: 'implements', from: ref('root'), to: ref('DR-1') },
      { kind: 'touches', from: ref('root'), to: 'src/a.ts' },
      { kind: 'touches', from: ref('root'), to: 'tests/a.test.ts' },
      { kind: 'implements', from: ref('left'), to: ref('DR-1') },
      { kind: 'implements', from: ref('left'), to: ref('DR-2') },
      { kind: 'touches', from: ref('left'), to: 'left.ts' },
      { kind: 'appliesTo', from: ref('D-1'), to: ref('DR-1') },
      { kind: 'appliesTo', from: ref('D-2'), to: ref('left') },
      { kind: 'appliesTo', from: ref('D-3'), to: ref('DR-2') },
    ]);
  });

  /** Each unit is approved, and the trigger is the prepared row of the same commit. A replay of the same prepare writes nothing new. */
  it('EachUnit_IsApproved_ByThePreparedRowOfTheCommit', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    const prepared = (await s.events.query(STREAM)).filter(row => row.type === 'workflow.prepared');
    expect(prepared).toHaveLength(1);
    const row = prepared[0];
    if (row === undefined) throw new Error('No prepared row');
    const store = readDesignUnitStore(s.events, STREAM);
    expect(store.states).toHaveLength(store.units.length);
    for (const [index, state] of store.states.entries()) {
      expect(DesignUnitStateV1Schema.parse(state)).toEqual(state);
      expect(state).toEqual({ reference: store.units[index]?.reference, state: 'approved', timestamp: row.timestamp,
        trigger: { streamId: STREAM, sequence: row.sequence, eventType: 'workflow.prepared' } });
    }
    const before = s.events.readDesignUnits(STREAM);
    await s.prepare();
    expect(s.events.readDesignUnits(STREAM)).toEqual(before);
  });

  /**
   * Each unit, link and state row that prepare writes parses with the schemas of the package, and the check counts each row.
   * A unit row that the package refuses makes the check throw, so the check after each test can fail.
   */
  it('EachRowThatPrepareWrites_ParsesWithTheSchemasOfThePackage', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    expect(contractRowsOf(s.events)).toEqual({ units: 11, links: 9, states: 11, results: 0 });
    const rows = s.events.readDesignUnits(STREAM);
    const [first, ...rest] = rows.units;
    if (first === undefined) throw new Error('No unit row');
    s.events.replaceDesignUnits(STREAM, { ...rows, units: [{ ...first, unit: JSON.stringify({ ...JSON.parse(first.unit), kind: 'note' }) }, ...rest] });
    expect(() => contractRowsOf(s.events)).toThrow(`${STREAM}/units/0`);
    s.events.replaceDesignUnits(STREAM, { ...rows, units: [{ ...first, title: 'Another title' }, ...rest] });
    expect(() => contractRowsOf(s.events)).toThrow('columns that differ');
    s.events.replaceDesignUnits(STREAM, rows);
  });

  /** The store is a fold: after the rows are deleted, a rebuild from the ledger and the bundle store gives the same rows. */
  it('Rebuild_FromTheLedgerAndTheBundleStore_GivesTheSameRows', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    const written = s.events.readDesignUnits(STREAM);
    expect(written.units.length).toBeGreaterThan(0);
    s.events.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    expect(s.events.readDesignUnits(STREAM)).toEqual(EMPTY_DESIGN_UNIT_ROWS);
    expect(await rebuildDesignUnits(s.events, STREAM)).toEqual(written);
    expect(s.events.readDesignUnits(STREAM)).toEqual(written);
  });

  /**
   * A stream prepared before the store existed holds a prepared row and no unit rows.
   * A later prepare of that stream starts from the rows of the ledger.
   * Each unit keeps the first prepared row as its trigger, and a rebuild agrees.
   */
  it('StreamFromBeforeTheStore_PreparedAgain_StartsFromTheLedgerRows', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await s.prepare();
    s.events.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    await s.prepare(recordOf(TASKS, DECISIONS).replace('Keep all work.', 'Keep all the work.'));
    const prepared = (await s.events.query(STREAM)).filter(row => row.type === 'workflow.prepared');
    expect(prepared).toHaveLength(2);
    const stored = s.events.readDesignUnits(STREAM);
    expect(stored.units).toHaveLength(11);
    expect(stored.states.map(state => [state.state, state.sequence])).toEqual(stored.units.map(() => ['approved', prepared[0]?.sequence]));
    expect(readDesignUnitStore(s.events, STREAM).units.find(unit => unit.id === 'DR-1')?.text).toBe('Keep all the work.');
    expect(await rebuildDesignUnits(s.events, STREAM)).toEqual(stored);
  });

  /**
   * A settlement row from before the units of the stream cannot change a unit, so the backfill does not read its custody.
   * A later prepare of a stream with an empty store then fills the rows from the ledger, and a rebuild agrees.
   */
  it('OlderSettlementWithMissingCustody_ThatCannotChangeAUnit_DoesNotStopAPrepare', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    await appendSettlementWithoutCustody(s.events, 1);
    await s.prepare();
    s.events.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    await s.prepare(recordOf(TASKS, DECISIONS).replace('Keep all work.', 'Keep all the work.'));
    const prepared = (await s.events.query(STREAM)).filter(row => row.type === 'workflow.prepared');
    const stored = s.events.readDesignUnits(STREAM);
    expect(stored.units).toHaveLength(11);
    expect(stored.states.map(state => state.sequence)).toEqual(stored.units.map(() => prepared[0]?.sequence));
    expect(await rebuildDesignUnits(s.events, STREAM)).toEqual(stored);
  });

  /**
   * A settlement of a capsule with units whose bundle custody does not hold does not stop the backfill, and the prepare still commits.
   * The backfill keeps the units of the first prepared row and marks the stream incomplete.
   */
  it('OlderSettlementWithMissingCustody_OfACapsuleWithUnits_DoesNotStopAPrepare', async () => {
    const s = await fixture(recordOf(TASKS, DECISIONS));
    const first = await s.prepare();
    await appendSettlementWithoutCustody(s.events, first.capsuleVersion);
    s.events.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    await s.prepare(recordOf(TASKS, DECISIONS).replace('Keep all work.', 'Keep all the work.'));
    const prepared = (await s.events.query(STREAM)).filter(row => row.type === 'workflow.prepared');
    expect(prepared).toHaveLength(2);
    const stored = s.events.readDesignUnits(STREAM);
    expect(stored.units).toHaveLength(11);
    expect(stored.states.map(state => state.sequence)).toEqual(stored.units.map(() => prepared[0]?.sequence));
    expect(stored.results).toEqual([]);
    expect(readDesignUnitFold(s.events, STREAM)).toMatchObject({ complete: false, capsuleVersion: first.capsuleVersion });
  });

  /** The prepared bundle keeps the exact text of the design record of each typed plan. */
  it('PreparedBundle_KeepsTheTextOfTheDesignRecord', async () => {
    const text = recordOf(TASKS, DECISIONS);
    const s = await fixture(text);
    const receipt = await s.prepare();
    const ref0 = receipt.bundleRefs[0];
    if (ref0 === undefined) throw new Error('No bundle reference');
    const bundle = decodePreparedBundle(await s.events.bundleStore.resolve(ref0.digest));
    expect(bundle.designRecord).toEqual({ reference: 'plan.md', text });
  });

  /** A capsule whose commit wrote no units reads as before, and a prepared row of another compiler adds no unit. */
  it('CapsuleWithoutUnits_ReadsAsBefore_AndAnOlderCompilerAddsNoUnit', async () => {
    const s = await fixture(recordOf(TASKS, []));
    const receipt = await s.prepare();
    const read = async () => {
      const found = await findPreparedCapsule({ stateDir: '', eventStore: s.events }, STREAM, receipt.capsuleVersion);
      return found.found ? { capsule: found.capsule, definition: found.definition, sequence: found.sequence } : undefined;
    };
    const withUnits = await read();
    s.events.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    expect(await read()).toEqual(withUnits);
    const rows = (await s.events.query(STREAM)).map(row => row.type !== 'workflow.prepared' ? row
      : { ...row, data: { ...row.data, compilerVersion: 'remit-prepare-9' } });
    const untouched = { resolve: async () => { throw new Error('An older prepared row must not be read from custody.'); } };
    expect(await designUnitRowsFromLedger(STREAM, rows, untouched)).toEqual(EMPTY_DESIGN_UNIT_ROWS);
  });
});
