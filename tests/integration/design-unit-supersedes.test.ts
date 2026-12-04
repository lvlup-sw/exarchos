/**
 * Prepare checks each `supersedes` value of a plan against the unit store and marks each named unit of an earlier workflow as superseded.
 * @oracle-sources: ../../src/projections/views/design-units/store.ts, literal authored plans and their expected states
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { envelopeWrap } from '../../src/envelope-wrap.js';
import { EventStore } from '../../src/events/store.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import { DesignOutputSchema, type DesignUnitVersion } from '../../src/projections/views/design-units/read-schema.js';
import {
  designUnitRowsFromLedger,
  readDesignUnit,
  readDesignUnitStore,
  rebuildDesignUnits,
} from '../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';
import { contractRowsOf } from '../helpers/design-units/contract-rows.js';

const EARLIER = 'earlier-flow';
const LATER = 'later-flow';
const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

/** Each store that a test opened. After each test, each row of each store must parse with the schemas of the package. */
const opened: EventStore[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  try {
    for (const events of opened.splice(0)) contractRowsOf(events);
  } finally {
    for (const close of cleanup.splice(0).reverse()) await close();
  }
});

/** A record with two requirements and the plan. */
function recordOf(requirements: readonly unknown[], tasks: readonly DesignTask[], decisions: readonly unknown[] = []): string {
  const plan = { version: 1, requirements, ...(decisions.length === 0 ? {} : { decisions }), tasks };
  return '# Flow\n## Design & Rationale\n### DR-1: First\nKeep all work.\n### DR-2: Second\nKeep the rest.\n' +
    `## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

const TASKS = [task('root', { implements: ['DR-1', 'DR-2'] })];

/** One event store with a checkout per stream. `prepare` writes the record of the stream and prepares it at the time `now`. */
async function fixture() {
  const root = makeTempDir('design-unit-supersedes-');
  cleanup.push(() => rmrfAsync(root));
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  opened.push(events);
  const prepare = async (stream: string, text: string, now = '2026-12-03T00:00:00.000Z') => {
    const checkout = path.join(root, stream);
    await mkdir(checkout, { recursive: true });
    await writeFile(path.join(checkout, 'plan.md'), text);
    if ((await events.query(stream)).length === 0) {
      await events.append(stream, { type: 'workflow.started', schemaVersion: '1.1', data: {
        featureId: stream, workflowType: 'feature', initialPhase: 'delegate',
      } });
      await events.append(stream, { type: 'state.patched', data: { patch: { 'synthesis.integrationBranch': BASE } } });
    }
    const deps: PrepareDeps = {
      now: () => now, catalogInvariants: () => [],
      scopeGit: {
        observe: async () => ({ kind: 'repository', toplevel: checkout, repository: path.join(checkout, '.git') }),
        commitOf: async (_checkout, ref) => ref.startsWith('refs/tags/') ? { kind: 'absent' } : { kind: 'commit', commit: HEAD },
        isAncestor: async () => ({ kind: 'ancestor' }),
      },
    };
    const identity = deriveLocalOperatorIdentity(stateDir);
    const dispatch = mintDispatchContext(undefined, snapshotCallerAuthorization(identity,
      createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'remit'])));
    return runWithDispatchContext(dispatch, () => handlePrepare({ featureId: stream, repoRoot: checkout, intent: {
      mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout),
        designDigest: createHash('sha256').update(text).digest('hex') },
    } }, stateDir, { stateDir, eventStore: events, enableTelemetry: false }, deps));
  };
  return { events, prepare, ctx: { stateDir, eventStore: events, enableTelemetry: false } };
}

describe('supersedes at prepare', () => {
  /** A requirement, a task and a decision of a later workflow mark the named units as superseded. A rebuild gives the same rows. */
  it('LaterPlan_MarksTheNamedUnitsSuperseded_AndRebuildsToTheSameRows', async () => {
    const s = await fixture();
    const earlierDecision = { id: 'D-1', question: 'Which store?', default: 'SQLite.', status: 'approved', appliesTo: ['DR-1'], round: 1 };
    const first = await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS, [earlierDecision]));
    expect(first.success, JSON.stringify(first.error)).toBe(true);
    const laterDecision = { ...earlierDecision, id: 'D-2', default: 'Postgres.', supersedes: [`${EARLIER}#D-1@1`] };
    const later = await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'],
      [task('root', { implements: ['DR-1', 'DR-2'], supersedes: [`${EARLIER}#root`] })], [laterDecision]));
    expect(later.success, JSON.stringify(later.error)).toBe(true);

    for (const id of ['DR-1', 'root', 'D-1']) {
      const states = readDesignUnit(s.events, `${EARLIER}#${id}`)?.states ?? [];
      expect(states.map(state => [state.state, state.trigger.streamId])).toEqual([['approved', EARLIER], ['superseded', LATER]]);
    }
    expect(readDesignUnit(s.events, `${EARLIER}#DR-2`)?.states.map(state => state.state)).toEqual(['approved']);
    const store = readDesignUnitStore(s.events, LATER);
    expect(store.links.filter(link => link.kind === 'supersedes')).toEqual([
      { kind: 'supersedes', from: `${LATER}#DR-1@1`, to: `${EARLIER}#DR-1@1` },
      { kind: 'supersedes', from: `${LATER}#root@1`, to: `${EARLIER}#root@1` },
      { kind: 'supersedes', from: `${LATER}#D-2@1`, to: `${EARLIER}#D-1@1` },
    ]);
    expect(store.units.find(unit => unit.id === 'DR-1')).toMatchObject({ supersedes: [`${EARLIER}#DR-1@1`] });
    const superseded = s.events.readDesignUnits(LATER).states.filter(state => state.state === 'superseded');
    expect(superseded).toHaveLength(3);
    expect(contractRowsOf(s.events).states).toBe(s.events.readDesignUnits(EARLIER).states.length + s.events.readDesignUnits(LATER).states.length);

    const written = s.events.readDesignUnits(LATER);
    s.events.replaceDesignUnits(LATER, EMPTY_DESIGN_UNIT_ROWS);
    s.events.replaceDesignUnits(EARLIER, EMPTY_DESIGN_UNIT_ROWS);
    expect(await rebuildDesignUnits(s.events, LATER)).toEqual(written);
  });

  /**
   * A correction after settle is a new workflow. No prepare runs on the settled workflow.
   * The decision of the new plan supersedes the earlier unit, and the history read names the row and the decision that replaced it.
   */
  it('CorrectionAfterSettle_NewWorkflowSupersedesTheEarlierUnit_AndHistoryNamesTheReplacingDecision', async () => {
    const s = await fixture();
    const earlierDecision = { id: 'D-1', question: 'Which order?', default: 'Source order.', status: 'delegated', appliesTo: ['DR-1'], round: 1 };
    const first = await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS, [earlierDecision]));
    expect(first.success, JSON.stringify(first.error)).toBe(true);
    await s.events.append(EARLIER, { type: 'workflow.transition', data: { from: 'delegate', to: 'review', trigger: 'settle', featureId: EARLIER } });
    const earlierRows = (await s.events.query(EARLIER)).length;
    const again = await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS, [{ ...earlierDecision, status: 'answered', answer: 'Reverse order.' }]));
    expect(again.success).toBe(false);
    expect(again.error?.code).toBe('PHASE_NOT_PREPARABLE');
    expect((await s.events.query(EARLIER)).length).toBe(earlierRows);

    const correction = { id: 'D-1', question: 'Which order?', default: 'Source order.', status: 'answered', answer: 'Reverse order.',
      appliesTo: ['DR-1'], round: 1, supersedes: [`${EARLIER}#D-1`] };
    const later = await s.prepare(LATER, recordOf(['DR-1', 'DR-2'], TASKS, [correction]));
    expect(later.success, JSON.stringify(later.error)).toBe(true);
    const [prepared] = (await s.events.query(LATER)).filter(row => row.type === 'workflow.prepared');

    const result = await handleDesign({ history: `${EARLIER}#D-1` }, s.ctx);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    expect(DesignOutputSchema.safeParse(envelopeWrap(result, Date.now())).success, JSON.stringify(result)).toBe(true);
    const versions = (result.data as { versions: DesignUnitVersion[] }).versions;
    expect(versions.map(version => version.reference)).toEqual([`${EARLIER}#D-1@1`]);
    const changes = versions[0]?.changes ?? [];
    expect(changes.map(change => change.state)).toEqual(['approved', 'superseded']);
    expect(changes[0]?.supersededBy).toBeUndefined();
    expect(changes[1]).toMatchObject({
      state: 'superseded',
      trigger: { streamId: LATER, sequence: prepared?.sequence, eventType: 'workflow.prepared' },
      supersededBy: [`${LATER}#D-1@1`],
    });
    const replacing = await handleDesign({ id: [`${LATER}#D-1@1`] }, s.ctx);
    expect(replacing.success, JSON.stringify(replacing.error)).toBe(true);
    expect((replacing.data as { units: { kind: string }[] }).units.map(unit => unit.kind)).toEqual(['decision']);
  });

  /** A plan supersedes a unit of a workflow prepared before the store existed. Prepare folds that ledger first, so a rebuild agrees. */
  it('LaterPlan_SupersedesAUnitOfAStreamFromBeforeTheStore', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const earlierRows = s.events.readDesignUnits(EARLIER);
    s.events.replaceDesignUnits(EARLIER, EMPTY_DESIGN_UNIT_ROWS);
    const later = await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS));
    expect(later.success, JSON.stringify(later.error)).toBe(true);
    expect(s.events.readDesignUnits(EARLIER)).toEqual(earlierRows);
    expect(readDesignUnit(s.events, `${EARLIER}#DR-1`)?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', EARLIER], ['superseded', LATER]]);
    const written = s.events.readDesignUnits(LATER);
    expect(await rebuildDesignUnits(s.events, LATER)).toEqual(written);
    expect(await rebuildDesignUnits(s.events, EARLIER)).toEqual(earlierRows);
  });

  /**
   * A fold of the ledger with no reader of stored states reads no terminal state of a `supersedes` target in its own stream.
   * The target that the earlier rows show as revised still gets its superseded row, as the earlier fold gave.
   */
  it('LedgerFoldWithNoStatesReader_TerminalTargetInItsOwnStream_StillGetsTheSupersededRow', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const earlierRows = s.events.readDesignUnits(EARLIER);
    expect((await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS))).success).toBe(true);
    const written = s.events.readDesignUnits(LATER);
    const approved = earlierRows.states.find(state => state.reference === `${EARLIER}#DR-1@1`);
    if (approved === undefined) throw new Error('No approved row of the target');
    const revisedEarlier = { ...earlierRows, states: [...earlierRows.states, { ...approved, state: 'revised' }] };
    const rows = await designUnitRowsFromLedger(LATER, await s.events.query(LATER), s.events.bundleStore, async () => revisedEarlier);
    expect(rows).toEqual(written);
    expect(rows.states.filter(state => state.reference === `${EARLIER}#DR-1@1`).map(state => state.state)).toEqual(['superseded']);
  });

  /** A value that names no unit of the store, or a unit of the same workflow, refuses with PLAN_UNSOUND and commits nothing. */
  it('UnknownOrOwnReference_RefusesWithPlanUnsound', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const unknown = await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-9`] }, 'DR-2'], TASKS));
    expect(unknown.success).toBe(false);
    expect(unknown.error?.code).toBe('PLAN_UNSOUND');
    expect(JSON.stringify(unknown.error)).toContain('UNKNOWN_SUPERSEDES');
    const version = await s.prepare(LATER, recordOf(['DR-1', 'DR-2'], [task('root', { implements: ['DR-1', 'DR-2'], supersedes: [`${EARLIER}#root@2`] })]));
    expect(version.error?.code).toBe('PLAN_UNSOUND');
    const own = await s.prepare(EARLIER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1@1`] }, 'DR-2'], TASKS));
    expect(own.error?.code).toBe('PLAN_UNSOUND');
    expect(JSON.stringify(own.error)).toContain('SUPERSEDES_OWN_WORKFLOW');
    expect((await s.events.query(LATER)).filter(row => row.type === 'workflow.prepared')).toEqual([]);
    expect(readDesignUnit(s.events, `${EARLIER}#DR-1`)?.states.map(state => state.state)).toEqual(['approved']);
  });

  /**
   * The check of the plan resolves each value as of the time of the commit.
   * A unit approved after that time refuses with PLAN_UNSOUND in the check, and the commit throws no plain error.
   */
  it('UnitApprovedAfterTheCommitTime_RefusesInTheCheck', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const later = await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS),
      '2026-12-02T00:00:00.000Z');
    expect(later.success).toBe(false);
    expect(later.error?.code).toBe('PLAN_UNSOUND');
    expect(JSON.stringify(later.error)).toContain('UNKNOWN_SUPERSEDES');
    expect((await s.events.query(LATER)).filter(row => row.type === 'workflow.prepared')).toEqual([]);
  });

  /**
   * A second later workflow that names a unit that a first later workflow superseded refuses with PLAN_UNSOUND.
   * The message names the unit, its state and the unit that replaced it. The first workflow can prepare its plan again.
   */
  it('SupersededUnit_NamedByASecondWorkflow_RefusesWithPlanUnsound', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const plan = recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS);
    expect((await s.prepare(LATER, plan)).success).toBe(true);
    const second = await s.prepare('second-flow', plan);
    expect(second.success).toBe(false);
    expect(second.error?.code).toBe('PLAN_UNSOUND');
    expect(JSON.stringify(second.error)).toContain('SUPERSEDES_NOT_LIVE');
    expect(JSON.stringify(second.error)).toContain(`${EARLIER}#DR-1@1 is superseded`);
    expect(JSON.stringify(second.error)).toContain(`${LATER}#DR-1@1 replaced it`);
    expect((await s.events.query('second-flow')).filter(row => row.type === 'workflow.prepared')).toEqual([]);
    const again = await s.prepare(LATER, plan.replace('Keep all work.', 'Keep all the work.'));
    expect(again.success, JSON.stringify(again.error)).toBe(true);
    expect(readDesignUnit(s.events, `${EARLIER}#DR-1`)?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', EARLIER], ['superseded', LATER]]);
  });

  /** A unit that a second workflow superseded after the check gets no second superseded row from the commit. */
  it('UnitSupersededAfterTheCheck_TheCommitWritesNoSecondSupersededRow', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const plan = recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS);
    expect((await s.prepare(LATER, plan)).success).toBe(true);
    const read = s.events.readDesignUnitStatesOf.bind(s.events);
    let reads = 0;
    vi.spyOn(s.events, 'readDesignUnitStatesOf').mockImplementation((reference) => {
      reads += 1;
      return reads === 1 ? [] : read(reference);
    });
    const second = await s.prepare('second-flow', plan);
    expect(reads).toBeGreaterThan(1);
    expect(second.success, JSON.stringify(second.error)).toBe(true);
    expect(s.events.readDesignUnits('second-flow').states.map(state => [state.reference, state.state]))
      .toEqual(s.events.readDesignUnits('second-flow').units.map(unit => [unit.reference, 'approved']));
    expect(read(`${EARLIER}#DR-1@1`).map(state => [state.state, state.streamId])).toEqual([['approved', EARLIER], ['superseded', LATER]]);
  });

  /** A store that loses the named unit after the check makes the commit refuse with PLAN_UNSOUND, and the commit writes nothing. */
  it('StoreChangedAfterTheCheck_RefusesTheCommitWithPlanUnsound', async () => {
    const s = await fixture();
    expect((await s.prepare(EARLIER, recordOf(['DR-1', 'DR-2'], TASKS))).success).toBe(true);
    const read = s.events.readDesignUnits.bind(s.events);
    let reads = 0;
    vi.spyOn(s.events, 'readDesignUnits').mockImplementation((feature) => {
      if (feature !== EARLIER) return read(feature);
      reads += 1;
      return reads === 1 ? read(feature) : EMPTY_DESIGN_UNIT_ROWS;
    });
    const later = await s.prepare(LATER, recordOf([{ id: 'DR-1', supersedes: [`${EARLIER}#DR-1`] }, 'DR-2'], TASKS));
    expect(reads).toBeGreaterThan(1);
    expect(later.success).toBe(false);
    expect(later.error?.code).toBe('PLAN_UNSOUND');
    expect(later.error?.message).toContain(`${EARLIER}#DR-1`);
    expect((await s.events.query(LATER)).filter(row => row.type === 'workflow.prepared')).toEqual([]);
    expect(read(LATER)).toEqual(EMPTY_DESIGN_UNIT_ROWS);
  });
});
