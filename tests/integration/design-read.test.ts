/**
 * `remit design` reads the units that prepare wrote: by reference, as the context of a task or of files, by text, and as an outline.
 * Each read takes a budget, a list of parts and the digest of an earlier answer, and it appends no event.
 * @oracle-sources: ../../src/projections/views/design-units/read.ts, literal authored plans and their expected units
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { envelopeWrap } from '../../src/envelope-wrap.js';
import { EventStore } from '../../src/events/store.js';
import type { ToolResult } from '../../src/format.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import { DesignOutputSchema } from '../../src/projections/views/design-units/read-schema.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handleOrchestrate } from '../../src/verbs/composite.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';

const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** A record with a title, three requirements, the plan and its decisions. */
function recordOf(title: string, tasks: readonly DesignTask[], decisions: readonly Record<string, unknown>[]): string {
  const plan = { version: 1, requirements: ['DR-1', 'DR-2', 'DR-3'], decisions, tasks };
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

/** A store with each stream prepared from its own checkout, and a read through the handler. */
async function fixture() {
  const root = makeTempDir('design-read-');
  cleanup.push(() => rmrfAsync(root));
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  const ctx: DispatchContext = { stateDir, eventStore: events, enableTelemetry: false };
  const prepare = async (stream: string, text: string) => {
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
      now: () => '2026-12-03T00:00:00.000Z', catalogInvariants: () => [],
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

  /** A store that got its unit rows before the full-text table existed is indexed at the first find. */
  it('Find_AStoreWithNoTextRows_IndexesItFirst', async () => {
    const s = await fixture();
    await s.prepare('feat', recordOf('Feat', TASKS, DECISIONS));
    const rows = s.events.readDesignUnits('feat');
    s.events.replaceDesignUnits('feat', EMPTY_DESIGN_UNIT_ROWS);
    s.events.fillDesignUnitsIfEmpty('feat', rows);
    expect(referencesOf(await s.read({ query: 'reference' }))).toEqual(['feat#DR-2@1']);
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
});
