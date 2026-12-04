/**
 * `remit design` reads the units that prepare wrote: by reference, as the context of a task or of files, by text, and as an outline.
 * It also gives the live units that reach a path, each version of a unit with its state changes, and markdown from the units.
 * Each read takes a budget, a list of parts and the digest of an earlier answer, and it appends no event.
 * @oracle-sources: ../../src/projections/views/design-units/read.ts, literal authored plans and their expected units
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { dispatch, type DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { envelopeWrap } from '../../src/envelope-wrap.js';
import { EventStore } from '../../src/events/store.js';
import { ECONOMY_META_DEGRADED, ECONOMY_META_TRUNCATED, type ToolResult } from '../../src/format.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import { DesignOutputSchema } from '../../src/projections/views/design-units/read-schema.js';
import { foldSettledUnits, settledBatchOf } from '../../src/projections/views/design-units/settled.js';
import { foldPreparedUnits, rebuildDesignUnits } from '../../src/projections/views/design-units/store.js';
import { WorkflowPreparedData } from '../../src/events/schemas.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handleOrchestrate } from '../../src/verbs/composite.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { STORE_DB_FILENAME } from '../../src/utils/paths.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';

const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** A record with a title, three requirements, the plan and its decisions. */
function recordOf(title: string, tasks: readonly DesignTask[], decisions: readonly Record<string, unknown>[],
  requirements: readonly unknown[] = ['DR-1', 'DR-2', 'DR-3']): string {
  const plan = { version: 1, requirements, decisions, tasks };
  return `# ${title}\nWhy the store exists.\n## Design & Rationale\n` +
    '### DR-1: Keep the ledger\nThe ledger keeps each operator grant.\n' +
    '### DR-2: Name the units\nEach unit has a reference.\n' +
    '### DR-3: Fold the rows\nThe rows fold from the ledger.\n' +
    `## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

const TASKS = [
  task('root', { title: 'Root task', files: ['src/a.ts'], testFiles: ['tests/a.test.ts'], implements: ['DR-1'] }),
  task('left', { title: 'Left task', files: ['src/b.ts'], implements: ['DR-2'], blockedBy: ['root'] }),
  task('right', { title: 'Right task', files: ['src/c.ts'], implements: ['DR-3'], blockedBy: ['root'] }),
];

const DECISIONS = [
  { id: 'D-1', question: 'Which store?', default: 'SQLite.', status: 'approved', appliesTo: ['DR-2'], round: 1 },
  { id: 'D-2', question: 'Which name?', default: 'Units.', status: 'answered', answer: 'Design units.', appliesTo: ['left'], round: 1 },
  { id: 'D-3', question: 'Which order?', default: 'Source order.', status: 'delegated', appliesTo: ['DR-3'], round: 1 },
];

/** A store with each stream prepared from its own checkout at the time `now`, and a read through the handler. */
async function fixture() {
  const root = makeTempDir('design-read-');
  cleanup.push(() => rmrfAsync(root));
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  const ctx: DispatchContext = { stateDir, eventStore: events, enableTelemetry: false };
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
    const result = await runWithDispatchContext(dispatch, () => handlePrepare({ featureId: stream, repoRoot: checkout, intent: {
      mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout),
        designDigest: createHash('sha256').update(text).digest('hex') },
    } }, stateDir, ctx, deps));
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    return checkout;
  };
  const read = async (args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const result: ToolResult = await handleDesign(args, ctx);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    expect(DesignOutputSchema.safeParse(envelopeWrap(result, Date.now())).success, JSON.stringify(result)).toBe(true);
    const data = result.data;
    if (typeof data !== 'object' || data === null) throw new Error('A design read returned no data.');
    return data as Record<string, unknown>;
  };
  return { events, ctx, prepare, read, root };
}

/** The references of the units or the heads of an answer. */
function referencesOf(data: Record<string, unknown>): string[] {
  const items = (data.units ?? data.heads) as { reference: string }[];
  return items.map(item => item.reference);
}

const digestOf = (text: string) => `sha256:${contentDigest(text)}`;

/** A unit of the workflow `old` at a design version, with the digest of its text. */
function unitOf(kind: 'requirement' | 'task', id: string, version: number, text: string): DesignUnitV1 {
  const base = { reference: `old#${id}@${version}`, feature: 'old', id, designVersion: version, title: id, text, digest: digestOf(text) };
  return kind === 'task' ? { kind, ...base, touches: ['src/x.ts'] } : { kind, ...base };
}

/** A decision of the workflow `old` at a design version: round 1 takes the default, round 2 holds the answer of the person. */
function decisionOf(version: number): DesignUnitV1 {
  const text = version === 1 ? 'Which store?\nSQLite.' : 'Which store?\nPostgres.';
  const base = { reference: `old#D-1@${version}`, feature: 'old', id: 'D-1', designVersion: version,
    title: 'Which store?', text, digest: digestOf(text), question: 'Which store?', default: 'SQLite.', appliesTo: [`old#DR-1@${version}`] };
  return version === 1 ? { kind: 'decision', ...base, status: 'approved', round: 1 }
    : { kind: 'decision', ...base, status: 'answered', answer: 'Postgres.', round: 2 };
}

/** The rows of `old` after two design versions. Version 2 changes the task and the decision, so their version 1 is revised. */
function twoVersionRows(firstSequence: number, secondSequence: number) {
  const version = (n: number, task: string) => ({ designVersion: n, units: [unitOf('requirement', 'DR-1', n, 'Keep it.'),
    unitOf('task', 'T-1', n, task), decisionOf(n)], links: [
    { kind: 'implements', from: `old#T-1@${n}`, to: `old#DR-1@${n}` }, { kind: 'touches', from: `old#T-1@${n}`, to: 'src/x.ts' },
    { kind: 'appliesTo', from: `old#D-1@${n}`, to: `old#DR-1@${n}` }] });
  const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, { sequence: firstSequence, type: 'workflow.prepared', timestamp: '2026-12-01T00:00:00.000Z' },
    version(1, 'Build it.'));
  return foldPreparedUnits(first, { sequence: secondSequence, type: 'workflow.prepared', timestamp: '2026-12-02T00:00:00.000Z' },
    version(2, 'Build it again.'));
}

describe('remit design', () => {
  /** The context of a task is the task, the text of each requirement that it implements and its decisions, and no other task. */
  it('ContextOfATask_HoldsTheTaskItsRequirementTextsAndItsDecisions_AndNoOtherTask', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const data = await s.read({ featureId: 'feat', taskId: 'left' });
    expect(data.read).toBe('context');
    expect(data.empty).toBe(false);
    expect(referencesOf(data)).toEqual(['feat#left@1', 'feat#DR-2@1', 'feat#D-1@1', 'feat#D-2@1']);
    const units = data.units as { reference: string; kind: string; digest: string; intent: { text: string }; decisions: unknown;
      state: { state: string }; result: unknown }[];
    expect(units.filter(unit => unit.kind === 'task')).toHaveLength(1);
    expect(units[1]?.intent.text).toBe('Each unit has a reference.');
    expect(units[1]?.digest).toBe(digestOf('Each unit has a reference.'));
    expect(units[0]?.decisions).toEqual([
      { reference: 'feat#D-1@1', status: 'approved' }, { reference: 'feat#D-2@1', status: 'answered' },
    ]);
    expect(units[0]?.state.state).toBe('approved');
    expect(units[0]?.result).toBeNull();
    expect(data.omitted).toEqual([]);
  });

  /** A unit read returns each named unit with its reference and its digest, and names each reference that names no unit. */
  it('UnitRead_ReturnsEachUnitWithItsReferenceAndDigest_AndNamesTheMissingReferences', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const data = await s.read({ id: ['feat#DR-1', 'feat#D-2@1', 'feat#nothing'] });
    expect(referencesOf(data)).toEqual(['feat#DR-1@1', 'feat#D-2@1']);
    const units = data.units as { digest: string; intent: Record<string, unknown> }[];
    expect(units[0]?.digest).toBe(digestOf('The ledger keeps each operator grant.'));
    expect(units[1]?.intent).toMatchObject({ status: 'answered', answer: 'Design units.', appliesTo: ['feat#left@1'] });
    expect(data.missing).toEqual(['feat#nothing']);
  });

  /** A malformed reference and two reads in one call are refused. */
  it('MalformedReferenceOrTwoReads_AreRefused', async () => {
    const s = await fixture();
    for (const args of [{ id: ['no-hash'] }, { id: ['feat#a'], query: 'x' }, { taskId: 'left' }, {}]) {
      const result = await handleDesign(args, s.ctx);
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
    }
  });

  /** The context of files holds each live task that touches one, with its requirements and decisions, from each workflow. */
  it('ContextOfFiles_HoldsEachLiveTaskThatTouchesOne', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/b.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], []));
    const data = await s.read({ files: ['./src/b.ts'] });
    expect(referencesOf(data)).toEqual(['feat#left@1', 'other#solo@1', 'feat#DR-2@1', 'feat#D-1@1', 'feat#D-2@1',
      'other#DR-1@1', 'other#DR-2@1', 'other#DR-3@1']);
    const scoped = await s.read({ files: ['src/b.ts'], featureId: 'other' });
    expect(referencesOf(scoped)).toEqual(['other#solo@1', 'other#DR-1@1', 'other#DR-2@1', 'other#DR-3@1']);
  });

  /** A requirement reads from the store after the design file and the checkout are gone, so a read needs no docs mount. */
  it('Requirement_ReadsFromTheStore_WithNoDesignFile', async () => {
    const s = await fixture();
    const checkout = await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await rmrfAsync(checkout);
    const data = await s.read({ id: ['feat#DR-3'] });
    expect((data.units as { intent: { text: string } }[])[0]?.intent.text).toBe('The rows fold from the ledger.');
  });

  /** A budget that the units do not fit keeps the units that fit, most relevant first, and names each unit that it left out. */
  it('Budget_TheUnitsDoNotFit_NamesEachUnitLeftOut', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const whole = await s.read({ featureId: 'feat', taskId: 'left' });
    const used = (whole.budget as { used: number }).used;
    const data = await s.read({ featureId: 'feat', taskId: 'left', budget: Math.floor(used / 2) });
    const kept = referencesOf(data);
    const omitted = (data.omitted as { reference: string; tokens: number }[]).map(entry => entry.reference);
    expect(kept[0]).toBe('feat#left@1');
    expect(omitted.length).toBeGreaterThan(0);
    expect([...kept, ...omitted].sort()).toEqual(referencesOf(whole).sort());
    expect((data.budget as { used: number }).used).toBeLessThanOrEqual(Math.floor(used / 2));
  });

  /** Parts select what each unit holds. A caller that needs the state only does not get the text. */
  it('Parts_StateOnly_LeavesOutTheText', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const data = await s.read({ id: ['feat#DR-1'], parts: ['state'] });
    const unit = (data.units as Record<string, unknown>[])[0];
    expect(Object.keys(unit ?? {}).sort()).toEqual(['digest', 'kind', 'reference', 'size', 'state', 'title']);
  });

  /** The same read with the digest of its answer returns unchanged, and a changed store gives a new digest. */
  it('IfDigest_TheSameAnswer_ReturnsUnchanged', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const first = await s.read({ featureId: 'feat', taskId: 'root' });
    const again = await s.read({ featureId: 'feat', taskId: 'root', ifDigest: first.digest });
    expect(again).toEqual({ read: 'context', digest: first.digest, unchanged: true });
    const other = await s.read({ featureId: 'feat', taskId: 'root', ifDigest: 'sha256:0' });
    expect(other).toEqual(first);
  });

  /** Find searches the title and the text of the units with the full-text index, and returns heads. */
  it('Find_MatchesTheTextOfUnits_AsHeads', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/z.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], []));
    const data = await s.read({ query: 'operator grant' });
    expect(data.read).toBe('find');
    expect(referencesOf(data).sort()).toEqual(['feat#DR-1@1', 'other#DR-1@1']);
    expect((data.heads as Record<string, unknown>[])[0]).toEqual({
      reference: expect.stringMatching(/#DR-1@1$/u), kind: 'requirement', title: 'DR-1: Keep the ledger',
      digest: digestOf('The ledger keeps each operator grant.'), state: 'approved', size: 'The ledger keeps each operator grant.'.length,
    });
    expect(referencesOf(await s.read({ query: 'operator grant', featureId: 'other' }))).toEqual(['other#DR-1@1']);
    expect(referencesOf(await s.read({ query: '"AND" OR(' }))).toEqual([]);
  });

  /**
   * A store that got its unit rows before the full-text table existed is indexed at the first find.
   * The test removes the text rows through a second handle on the SQLite file, as a store of the earlier build holds them.
   */
  it('Find_AStoreWithNoTextRows_IndexesItFirst', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const db = new Database(path.join(s.ctx.stateDir, STORE_DB_FILENAME));
    try {
      db.prepare('DELETE FROM design_unit_text').run();
      expect(db.prepare('SELECT count(*) AS texts FROM design_unit_text').get()).toEqual({ texts: 0 });
      expect((db.prepare('SELECT count(*) AS units FROM design_units').get() as { units: number }).units).toBeGreaterThan(0);
    } finally {
      db.close();
    }
    expect(referencesOf(await s.read({ query: 'reference' }))).toEqual(['feat#DR-2@1']);
  });

  /**
   * A small record on disk under the working directory makes a text read point to the file in place of the unit text.
   * Each unit keeps its head, its decisions, its state and its result, and a unit read keeps its missing references.
   * A read with no intent part does not point to the file, so a caller that asks for the state gets the state.
   */
  it('FileRead_ASmallRecord_KeepsTheStateOfEachUnitAndTheMissingReferences', async () => {
    const s = await fixture();
    const checkout = await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const atCheckout = async (args: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const result = await handleDesign(args, { ...s.ctx, cwd: checkout });
      expect(result.success, JSON.stringify(result.error)).toBe(true);
      expect(DesignOutputSchema.safeParse(envelopeWrap(result, Date.now())).success, JSON.stringify(result)).toBe(true);
      return result.data as Record<string, unknown>;
    };
    const stateOnly = await atCheckout({ id: ['feat#DR-1'], parts: ['state'] });
    expect(stateOnly.fileRead).toBeUndefined();
    expect(stateOnly.units).toEqual([expect.objectContaining({ reference: 'feat#DR-1@1', state: expect.objectContaining({ state: 'approved' }) })]);
    const whole = await atCheckout({ id: ['feat#DR-1', 'feat#nothing'] });
    expect(whole.fileRead).toMatchObject({ path: 'plan.md', reason: 'small-record' });
    expect(whole.missing).toEqual(['feat#nothing']);
    const units = whole.units as Record<string, unknown>[];
    expect(units.map(unit => unit.reference)).toEqual(['feat#DR-1@1']);
    expect(Object.keys(units[0] ?? {}).sort()).toEqual(['decisions', 'digest', 'kind', 'reference', 'result', 'size', 'state', 'title']);
    expect(units[0]?.state).toMatchObject({ state: 'approved' });
    const again = await atCheckout({ id: ['feat#DR-1', 'feat#nothing'], ifDigest: whole.digest });
    expect(again).toEqual({ read: 'unit', digest: whole.digest, unchanged: true });
  });

  /** A current read that points to the file keeps its liveness filter, so a unit that a later workflow superseded is not in the answer. */
  it('FileRead_ACurrentRead_KeepsOnlyTheLiveUnits', async () => {
    const s = await fixture();
    const checkout = await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/z.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], [],
      ['DR-1', { id: 'DR-2', supersedes: ['feat#DR-2'] }, 'DR-3']), '2026-12-03T01:00:00.000Z');
    const result = await handleDesign({ current: true, path: 'src/b.ts' }, { ...s.ctx, cwd: checkout });
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    const data = result.data as Record<string, unknown>;
    expect(data.fileRead).toMatchObject({ path: 'plan.md', reason: 'small-record' });
    expect(referencesOf(data)).toEqual(['feat#left@1', 'feat#D-1@1', 'feat#D-2@1']);
    expect((data.units as { state: { state: string } }[]).map(unit => unit.state.state)).toEqual(['approved', 'approved', 'approved']);
  });

  /**
   * The outline of a plan with many units, at the largest budget, stays below the response ceiling of dispatch.
   * Dispatch does not cap the answer, and the answer names each unit that it left out.
   */
  it('Outline_ManyUnitsAtTheLargestBudget_ThroughDispatch_IsNotCapped_AndNamesEachUnitLeftOut', async () => {
    const s = await fixture();
    const count = 600;
    const units: DesignUnitV1[] = Array.from({ length: count }, (_, index) => {
      const text = `Requirement ${index} keeps one rule of the store.`;
      return { kind: 'requirement', reference: `big#DR-${index}@1`, feature: 'big', id: `DR-${index}`, designVersion: 1,
        title: `DR-${index}: A requirement with a title of some length for the outline`, text, digest: digestOf(text) };
    });
    s.events.replaceDesignUnits('big', foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS,
      { sequence: 1, type: 'workflow.prepared', timestamp: '2026-12-01T00:00:00.000Z' }, { designVersion: 1, units, links: [] }));
    const result = await dispatch('remit', { action: 'design', featureId: 'big', budget: 14000 }, s.ctx);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    const meta: unknown = result._meta ?? {};
    expect(meta).not.toHaveProperty(ECONOMY_META_TRUNCATED);
    expect(meta).not.toHaveProperty(ECONOMY_META_DEGRADED);
    const data = result.data as { heads: { reference: string }[]; omitted: { reference: string }[] };
    expect(data.omitted.length).toBeGreaterThan(0);
    expect([...data.heads, ...data.omitted].map(entry => entry.reference)).toEqual(units.map(unit => unit.reference));
  });

  /** An empty answer says that it is empty. */
  it('EmptyAnswer_SaysThatItIsEmpty', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    for (const args of [{ query: 'kubernetes' }, { featureId: 'feat', taskId: 'nothing' }, { featureId: 'none' }, { files: ['src/none.ts'] }]) {
      const data = await s.read(args);
      expect(data.empty, JSON.stringify(args)).toBe(true);
      expect(data.message).toEqual(expect.any(String));
      expect(data.omitted).toEqual([]);
    }
  });

  /** The outline is the heads of the newest design version, in the order of the design record. */
  it('Outline_ListsTheHeadsOfTheNewestDesignVersion', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const data = await s.read({ featureId: 'feat' });
    expect(data.read).toBe('outline');
    expect(referencesOf(data)).toEqual([
      'feat#DR-1@1', 'feat#DR-2@1', 'feat#DR-3@1', 'feat#root@1', 'feat#left@1', 'feat#right@1',
      'feat#D-1@1', 'feat#D-2@1', 'feat#D-3@1', 'feat#sec-feat@1', 'feat#sec-design-rationale@1', 'feat#sec-tasks@1',
    ]);
  });

  /** The action routes through the composite, and a read appends no event. */
  it('DesignThroughTheComposite_AppendsNoEvent', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const before = (await s.events.query('feat')).length;
    const result = await handleOrchestrate({ action: 'design', featureId: 'feat', taskId: 'root' }, s.ctx);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    await handleOrchestrate({ action: 'design', query: 'ledger' }, s.ctx);
    expect((await s.events.query('feat')).length).toBe(before);
  });

  /** A path that tasks of two workflows reach gives the live units of both, the newest workflow first, and no superseded unit. */
  it('Current_APathThatTasksOfTwoWorkflowsReach_HoldsTheLiveUnitsOfBoth_NewestFirst_AndNoSupersededUnit', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/b.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], [],
      ['DR-1', { id: 'DR-2', supersedes: ['feat#DR-2'] }, 'DR-3']), '2026-12-03T01:00:00.000Z');
    const data = await s.read({ current: true, path: 'src/' });
    expect(data.read).toBe('current');
    expect(referencesOf(data)).toEqual([
      'other#solo@1', 'other#DR-1@1', 'other#DR-2@1', 'other#DR-3@1',
      'feat#root@1', 'feat#left@1', 'feat#right@1', 'feat#DR-1@1', 'feat#DR-3@1', 'feat#D-1@1', 'feat#D-2@1', 'feat#D-3@1',
    ]);
    expect((data.units as { state: { state: string } }[]).map(unit => unit.state.state)).toEqual(Array(12).fill('approved'));
    expect(referencesOf(await s.read({ current: true, path: './src/b.ts' }))).toEqual([
      'other#solo@1', 'other#DR-1@1', 'other#DR-2@1', 'other#DR-3@1', 'feat#left@1', 'feat#D-1@1', 'feat#D-2@1',
    ]);
    expect(referencesOf(await s.read({ current: true, path: 'src', featureId: 'feat' })))
      .toEqual(['feat#root@1', 'feat#left@1', 'feat#right@1', 'feat#DR-1@1', 'feat#DR-3@1', 'feat#D-1@1', 'feat#D-2@1', 'feat#D-3@1']);
    const none = await s.read({ current: true, path: 'src/b' });
    expect(none.empty).toBe(true);
    expect(none.message).toContain("'src/b'");
  });

  /** A current read gives the units of the newest design version only, so no revised unit is in the answer. */
  it('Current_AWorkflowWithTwoDesignVersions_LeavesOutTheRevisedUnits', async () => {
    const s = await fixture();
    s.events.replaceDesignUnits('old', twoVersionRows(3, 8));
    const data = await s.read({ current: true, path: 'src/x.ts' });
    expect(referencesOf(data)).toEqual(['old#T-1@2', 'old#DR-1@2', 'old#D-1@2']);
  });

  /** A history read gives each version of a unit, each row that changed its state, and the actor of a decision of round 2. */
  it('History_ADecisionOfTwoVersions_HoldsBothVersionsTheirStateRowsAndTheActorOfTheChange', async () => {
    const s = await fixture();
    await s.events.append('old', { type: 'workflow.started', schemaVersion: '1.1', agentId: 'operator-1', source: 'cli',
      data: { featureId: 'old', workflowType: 'feature', initialPhase: 'delegate' } });
    s.events.replaceDesignUnits('old', twoVersionRows(1, 8));
    const data = await s.read({ history: 'old#D-1@2' });
    expect(data.read).toBe('history');
    const versions = data.versions as { reference: string; designVersion: number; intent: Record<string, unknown>;
      changes: { state: string; trigger: Record<string, unknown> }[]; actor: unknown }[];
    expect(versions.map(version => version.reference)).toEqual(['old#D-1@1', 'old#D-1@2']);
    expect(versions.map(version => version.designVersion)).toEqual([1, 2]);
    expect(versions[0]?.changes).toEqual([
      { state: 'approved', timestamp: '2026-12-01T00:00:00.000Z',
        trigger: { streamId: 'old', sequence: 1, eventType: 'workflow.prepared', agentId: 'operator-1', source: 'cli' } },
      { state: 'revised', timestamp: '2026-12-02T00:00:00.000Z', trigger: { streamId: 'old', sequence: 8, eventType: 'workflow.prepared' } },
    ]);
    expect(versions[0]?.actor).toEqual({ kind: 'person', status: 'approved' });
    expect(versions[1]?.actor).toEqual({ kind: 'person', status: 'answered' });
    expect(versions[1]?.intent).toMatchObject({ answer: 'Postgres.', round: 2 });
    const task = await s.read({ history: 'old#T-1', parts: ['state'] });
    const taskVersions = task.versions as Record<string, unknown>[];
    expect(taskVersions.map(version => version.actor)).toEqual([undefined, undefined]);
    expect(Object.keys(taskVersions[0] ?? {}).sort()).toEqual(['changes', 'designVersion', 'digest', 'kind', 'reference', 'related', 'size', 'state', 'title']);
  });

  /** A history read of prepared units holds the delegated actor, and the superseded state that a later workflow wrote. */
  it('History_PreparedUnits_HoldTheDelegatedActorAndTheSupersededRowOfALaterWorkflow', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const delegated = await s.read({ history: 'feat#D-3' });
    const [version] = delegated.versions as { actor: unknown; changes: { state: string; trigger: { streamId: string; eventType: string } }[] }[];
    expect(version?.actor).toEqual({ kind: 'agent', status: 'delegated' });
    expect(version?.changes.map(change => [change.state, change.trigger.streamId, change.trigger.eventType]))
      .toEqual([['approved', 'feat', 'workflow.prepared']]);
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/z.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], [],
      ['DR-1', { id: 'DR-2', supersedes: ['feat#DR-2'] }, 'DR-3']));
    const requirement = await s.read({ history: 'feat#DR-2' });
    const changes = (requirement.versions as { changes: { state: string; trigger: { streamId: string } }[] }[])[0]?.changes ?? [];
    expect(changes.map(change => [change.state, change.trigger.streamId])).toEqual([['approved', 'feat'], ['superseded', 'other']]);
    const missing = await s.read({ history: 'feat#nothing' });
    expect(missing.empty).toBe(true);
    expect(missing.versions).toEqual([]);
  });

  /**
   * After a settlement, a current read gives the state and the newest result of each unit, and a history read gives each result.
   * The decided deviation changes no state. Its related row names the actor, the decision and the reason of the decider.
   */
  it('CurrentAndHistory_AfterASettlement_ReturnTheStateTheResultAndTheDecider', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const decided = await s.events.append('feat', { type: 'deviation.decided', data: { operationId: 'op-settle', workflowId: 'feat',
      capsuleVersion: 1, batchId: 'batch-1', deviationId: 'dev:a', decision: 'accepted', actor: 'human:reviewer', rationale: 'It is sound.' } });
    const record = { operationId: 'op-settle' };
    const batch = settledBatchOf(record, { capsule: { designVersion: 'design-v1', batchId: 'batch-1' }, outcome: 'settled', acceptedTasks: ['left'], findings: [],
      claims: [{ taskId: 'left', fields: {}, evidence: [{ kind: 'test', ref: 'run-1' }] }], verification: [{ taskId: 'left', outcome: 'verified' }] });
    const trigger = { sequence: decided.sequence + 1, type: 'execution.settled', timestamp: new Date(Date.parse(decided.timestamp) + 1000).toISOString(), data: record };
    const decidedRow = { sequence: decided.sequence, type: decided.type, timestamp: decided.timestamp, data: decided.data };
    s.events.replaceDesignUnits('feat', foldSettledUnits(s.events.readDesignUnits('feat'), batch, trigger, [decidedRow], new Map([['dev:a', ['left']]])),
      { sequence: trigger.sequence, complete: true });
    const current = await s.read({ current: true, path: 'src/b.ts' });
    const units = current.units as { reference: string; state: { state: string }; result: Record<string, unknown> | null }[];
    expect(units.map(unit => [unit.reference, unit.state.state, unit.result?.kind ?? null, unit.result?.level ?? null])).toEqual([
      ['feat#left@1', 'settled', 'task', null], ['feat#DR-2@1', 'settled', 'requirement', null],
      ['feat#D-1@1', 'settled', 'decision', 'settled-under'], ['feat#D-2@1', 'settled', 'decision', 'settled-under'],
    ]);
    expect(units[0]?.result).toEqual({ kind: 'task', reference: 'feat#left@1', batchId: 'batch-1', status: 'completed',
      evidence: [{ kind: 'test', ref: 'run-1' }], verification: [{ outcome: 'verified' }], choices: [] });
    const history = await s.read({ history: 'feat#left' });
    const [version] = history.versions as { changes: { state: string; trigger: Record<string, unknown> }[];
      related: { timestamp: string; trigger: Record<string, unknown> }[];
      results: { result: Record<string, unknown>; trigger: Record<string, unknown> }[] }[];
    expect(version?.changes.map(change => [change.state, change.trigger.eventType, change.trigger.actor])).toEqual([
      ['approved', 'workflow.prepared', undefined], ['settled', 'execution.settled', undefined],
    ]);
    expect(version?.related).toEqual([{ timestamp: decided.timestamp, trigger: { streamId: 'feat', sequence: decided.sequence,
      eventType: 'deviation.decided', actor: 'human:reviewer', decision: 'accepted', reason: 'It is sound.' } }]);
    expect(version?.results.map(entry => [entry.result.batchId, entry.trigger.eventType])).toEqual([['batch-1', 'execution.settled']]);
  });

  /** An export of the decisions is markdown from the decision units, with the reference, the digest and the state of each one. */
  it('ExportDecisions_IsMarkdownFromTheDecisionUnits', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const data = await s.read({ featureId: 'feat', export: 'decisions' });
    expect(data.read).toBe('export');
    expect(data.export).toBe('decisions');
    expect(data.exported).toEqual([
      { reference: 'feat#D-1@1', digest: digestOf('D-1: Which store?\nSQLite.') },
      { reference: 'feat#D-2@1', digest: digestOf('D-2: Which name?\nDesign units.') },
      { reference: 'feat#D-3@1', digest: digestOf('Which order?\nDefault: Source order.') },
    ]);
    const markdown = String(data.markdown);
    expect(markdown.startsWith('# Decisions of feat\n\n### D-1: Which store?\n\n- Decision: SQLite.\n- Status: approved\n' +
      `- Applies to: \`feat#DR-2@1\`\n- Round: 1\n- State: approved\n- Reference: \`feat#D-1@1\` (${digestOf('D-1: Which store?\nSQLite.')})\n`)).toBe(true);
    expect(markdown).toContain('### D-2: Which name?\n\n- Decision: Design units.\n- Status: answered\n');
    expect(markdown).toContain('### D-3: Which order?\n\n- Delegated, with the default: Source order.\n- Status: delegated\n');
    expect(markdown).not.toContain('Keep the ledger');
  });

  /** An export of the record holds each unit of the newest design version, and a small budget names each unit that it left out. */
  it('ExportRecord_HoldsEachUnit_AndABudgetNamesTheUnitsLeftOut', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const outline = referencesOf(await s.read({ featureId: 'feat' }));
    const data = await s.read({ featureId: 'feat', export: 'record' });
    expect((data.exported as { reference: string }[]).map(unit => unit.reference)).toEqual(outline);
    const markdown = String(data.markdown);
    expect(markdown).toContain('# Design record of feat\n\n### DR-1: Keep the ledger\n\nThe ledger keeps each operator grant.\n\n- Kind: requirement\n');
    expect(markdown).toContain('### left: Left task\n');
    expect(markdown).toContain('- Touches: `src/b.ts`\n');
    const small = await s.read({ featureId: 'feat', export: 'record', budget: 200 });
    const kept = (small.exported as { reference: string }[]).map(unit => unit.reference);
    const omitted = (small.omitted as { reference: string }[]).map(unit => unit.reference);
    expect(omitted.length).toBeGreaterThan(0);
    expect([...kept, ...omitted].sort()).toEqual([...outline].sort());
    const empty = await s.read({ featureId: 'none', export: 'decisions' });
    expect(empty.empty).toBe(true);
    expect(empty.markdown).toBe('# Decisions of none\n');
  });

  /** A current read needs a path, and a path needs a current read. A history takes no workflow, an export needs one, and two reads are refused. */
  it('CurrentHistoryAndExport_WithAWrongArgument_AreRefused', async () => {
    const s = await fixture();
    for (const args of [{ path: 'src/' }, { current: true }, { current: true, path: 'src/', query: 'x' }, { current: true, path: './' },
      { history: 'feat#a', featureId: 'feat' }, { history: 'bad' }, { export: 'decisions' }, { export: 'decisions', featureId: 'feat', taskId: 'a' }]) {
      const result = await handleDesign(args, s.ctx);
      expect(result.success, JSON.stringify(args)).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
    }
  });
});

/** Makes the custody read of the bundle of the first prepared row of a stream fail, as a missing blob does. */
async function loseFirstBundle(events: EventStore, stream: string): Promise<void> {
  const row = (await events.query(stream)).find(entry => entry.type === 'workflow.prepared');
  const digest = JSON.stringify(WorkflowPreparedData.parse(row?.data).bundleRefs[0]?.digest);
  const store = events.bundleStore;
  const resolve = store.resolve.bind(store);
  vi.spyOn(store, 'resolve').mockImplementation(async (wanted, signal) => {
    if (JSON.stringify(wanted) === digest) throw new Error('The blob is not in the store.');
    return resolve(wanted, signal);
  });
}

/** The incomplete streams of an answer. */
function incompleteOf(data: Record<string, unknown>): { streamId: string; capsuleVersion: number | null; reason: string }[] | undefined {
  return data.incomplete as { streamId: string; capsuleVersion: number | null; reason: string }[] | undefined;
}

describe('remit design over an incomplete unit store', () => {
  /**
   * The store of a stream lost its rows, and the custody of its first bundle is missing, so the fold marks the stream incomplete.
   * Each read that touches the stream names the stream, the capsule version and the reason, also an unchanged answer.
   */
  it('IncompleteStream_EachReadThatTouchesIt_NamesTheStreamTheCapsuleVersionAndTheReason', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('feat', recordOf('Feat again', TASKS, DECISIONS));
    s.events.replaceDesignUnits('feat', EMPTY_DESIGN_UNIT_ROWS);
    await loseFirstBundle(s.events, 'feat');

    const reads: Record<string, unknown>[] = [
      { featureId: 'feat' }, { id: ['feat#DR-1'] }, { featureId: 'feat', taskId: 'left' }, { files: ['src/b.ts'] },
      { current: true, path: 'src/' }, { history: 'feat#DR-1' }, { featureId: 'feat', export: 'decisions' }, { query: 'operator grant' },
    ];
    for (const args of reads) {
      const data = await s.read(args);
      const incomplete = incompleteOf(data);
      expect(incomplete, JSON.stringify(args)).toHaveLength(1);
      expect(incomplete?.[0]).toMatchObject({ streamId: 'feat', capsuleVersion: 1 });
      expect(incomplete?.[0]?.reason).toContain('The blob is not in the store.');
      expect(String(data.message)).toContain('not complete');
      const again = await s.read({ ...args, ifDigest: data.digest });
      expect(again).toEqual({ read: data.read, digest: data.digest, unchanged: true, incomplete });
    }
    expect(referencesOf(await s.read({ featureId: 'feat' })).length).toBeGreaterThan(0);
  });

  /** A read of a stream with a complete store answers as before, with the same digest, while another stream is incomplete. */
  it('CompleteStream_AnswersAsBefore_WhileAnotherStreamIsIncomplete', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('other', recordOf('Other', [task('solo', { title: 'Solo task', files: ['src/z.ts'], implements: ['DR-1', 'DR-2', 'DR-3'] })], []));
    const scoped: Record<string, unknown>[] = [
      { featureId: 'feat' }, { id: ['feat#DR-1'] }, { featureId: 'feat', taskId: 'left' }, { files: ['src/b.ts'], featureId: 'feat' },
      { current: true, path: 'src/', featureId: 'feat' }, { history: 'feat#DR-1' }, { featureId: 'feat', export: 'record' },
      { query: 'operator grant', featureId: 'feat' },
    ];
    const before = await Promise.all(scoped.map(args => s.read(args)));
    const last = (await s.events.query('other')).at(-1)?.sequence ?? 0;
    s.events.replaceDesignUnits('other', s.events.readDesignUnits('other'),
      { sequence: last, complete: false, reason: 'The blob is not in the store.', capsuleVersion: 1 });

    for (const [index, args] of scoped.entries()) {
      const data = await s.read(args);
      expect(data, JSON.stringify(args)).toEqual(before[index]);
      expect(data.incomplete).toBeUndefined();
    }
    const every = await s.read({ query: 'operator grant' });
    expect(incompleteOf(every)).toEqual([{ streamId: 'other', capsuleVersion: 1, reason: 'The blob is not in the store.' }]);
    expect(incompleteOf(await s.read({ id: ['other#DR-1'] }))).toEqual([{ streamId: 'other', capsuleVersion: 1, reason: 'The blob is not in the store.' }]);
  });

  /** A rebuild with the custody back marks the stream complete, and a read of it no longer names it. */
  it('RebuildWithCustodyBack_MarksTheStreamComplete_AndAReadNoLongerNamesIt', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    await s.prepare('feat', recordOf('Feat again', TASKS, DECISIONS));
    s.events.replaceDesignUnits('feat', EMPTY_DESIGN_UNIT_ROWS);
    await loseFirstBundle(s.events, 'feat');
    expect(incompleteOf(await s.read({ featureId: 'feat' }))).toHaveLength(1);

    vi.restoreAllMocks();
    await rebuildDesignUnits(s.events, 'feat');
    const data = await s.read({ featureId: 'feat' });
    expect(data.incomplete).toBeUndefined();
    expect(data.message).toBeUndefined();
  });
});
