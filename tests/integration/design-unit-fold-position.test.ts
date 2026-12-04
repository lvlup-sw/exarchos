/**
 * The unit store keeps a fold position for each stream, so a prepare folds only the ledger rows after it.
 * Missing custody of an older bundle marks its own stream incomplete and fails no prepare. A rebuild names each such record.
 * @oracle-sources: ../../src/projections/views/design-units/store.ts, literal authored plans and their expected positions
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../src/events/store.js';
import {
  backfillDesignUnits,
  DesignUnitFoldError,
  readDesignUnit,
  readDesignUnitFold,
  readDesignUnitStore,
  rebuildDesignUnits,
} from '../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';

const FLOW = 'fold-flow';
const LATER = 'later-flow';
const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** A record with two requirements, one task and a first requirement text of `first`. */
function recordOf(first: string, requirements: readonly unknown[] = ['DR-1', 'DR-2']): string {
  const plan = { version: 1, requirements, tasks: [task('root', { implements: ['DR-1', 'DR-2'] })] };
  return `# Flow\n## Design & Rationale\n### DR-1: First\n${first}\n### DR-2: Second\nKeep the rest.\n` +
    `## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/**
 * One event store with a checkout per stream.
 * `attempt` writes the record of the stream, prepares it and returns the result. `prepare` also asserts success and returns the receipt.
 */
async function fixture() {
  const root = makeTempDir('design-unit-fold-position-');
  cleanup.push(() => rmrfAsync(root));
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  const attempt = async (stream: string, text: string) => {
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
    } }, stateDir, { stateDir, eventStore: events, enableTelemetry: false }, deps));
    return result;
  };
  const prepare = async (stream: string, text: string) => {
    const result = await attempt(stream, text);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    return PreparedCapsuleReceiptData.parse(result.data);
  };
  return { events, prepare, attempt };
}

/** A record whose plan holds the requirements `ids`, each with a section, and one task that implements them. */
function recordWith(ids: readonly string[], requirements: readonly unknown[] = ids): string {
  const plan = { version: 1, requirements, tasks: [task('root', { implements: [...ids] })] };
  const sections = ids.map(id => `### ${id}: Unit ${id}\nKeep ${id}.\n`).join('');
  return `# Flow\n## Design & Rationale\n${sections}## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/** The text of a bundle digest, for a comparison of the digests that a custody read names. */
const digestText = (digest: unknown) => JSON.stringify(digest);

/** The bundle digest of a receipt. */
function bundleDigestOf(receipt: { readonly bundleRefs: readonly { readonly digest: unknown }[] }): string {
  const ref = receipt.bundleRefs[0];
  if (ref === undefined) throw new Error('No bundle reference');
  return digestText(ref.digest);
}

/** Makes the custody read of the bundle `missing` fail, as a missing blob does, and records each digest that a read names. */
function loseCustodyOf(events: EventStore, missing: string): string[] {
  const store = events.bundleStore;
  const resolve = store.resolve.bind(store);
  const reads: string[] = [];
  vi.spyOn(store, 'resolve').mockImplementation(async (digest, signal) => {
    reads.push(digestText(digest));
    if (digestText(digest) === missing) throw new Error('The blob is not in the store.');
    return resolve(digest, signal);
  });
  return reads;
}

describe('design unit fold position', () => {
  /**
   * A stream whose prepared rows hold no units, here rows of another compiler, gets a fold position and reads no custody.
   * A later fold reads only the new prepared row from custody.
   */
  it('StreamWithoutUnits_GetsAPosition_AndALaterFoldReadsOnlyTheNewRow', async () => {
    const s = await fixture();
    await s.prepare(FLOW, recordOf('Keep all work.'));
    await s.prepare(FLOW, recordOf('Keep all the work.'));
    const ledger = await s.events.query(FLOW);
    const older = ledger.map(row => row.type !== 'workflow.prepared' ? row
      : { ...row, data: { ...row.data, compilerVersion: 'remit-prepare-9' } });
    const newest = ledger.filter(row => row.type === 'workflow.prepared').at(-1);
    const last = ledger.at(-1)?.sequence;
    if (newest === undefined || last === undefined) throw new Error('No prepared row');
    const real = s.events.bundleStore;
    const reads: string[] = [];
    const custody = { resolve: async (digest: Parameters<typeof real.resolve>[0]) => {
      reads.push(digestText(digest));
      return real.resolve(digest);
    } };

    await backfillDesignUnits(s.events, 'untyped-flow', custody, older);
    expect(s.events.readDesignUnits('untyped-flow')).toEqual(EMPTY_DESIGN_UNIT_ROWS);
    expect(readDesignUnitFold(s.events, 'untyped-flow')).toEqual({ sequence: last, complete: true });
    expect(reads).toEqual([]);

    await backfillDesignUnits(s.events, 'untyped-flow', custody, [...older, { ...newest, sequence: last + 1 }]);
    expect(reads).toHaveLength(1);
    expect(readDesignUnitFold(s.events, 'untyped-flow')).toEqual({ sequence: last + 1, complete: true });
    expect(s.events.readDesignUnits('untyped-flow').units.length).toBeGreaterThan(0);

    reads.length = 0;
    await backfillDesignUnits(s.events, 'untyped-flow', custody, [...older, { ...newest, sequence: last + 1 }]);
    expect(reads).toEqual([]);
  });

  /** A prepare after earlier capsule versions reads no custody of an older version, so its work does not grow with the versions. */
  it('PreparedAgain_ReadsNoCustodyOfAnOlderCapsuleVersion', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordOf('Keep all work.'));
    await s.prepare(FLOW, recordOf('Keep all the work.'));
    const reads = loseCustodyOf(s.events, bundleDigestOf(first));
    const third = await s.prepare(FLOW, recordOf('Keep every bit of the work.'));
    expect(third.capsuleVersion).toBe(3);
    expect(third['designUnits']).toBeUndefined();
    expect(reads).not.toContain(bundleDigestOf(first));
    const tail = (await s.events.query(FLOW)).at(-1)?.sequence;
    expect(readDesignUnitFold(s.events, FLOW)).toEqual({ sequence: tail, complete: true });
  });

  /**
   * A stream with no fold position and an older bundle whose custody is missing is prepared again.
   * The prepare succeeds, the store holds each unit that the fold can read, and the stream is marked incomplete with the reason.
   */
  it('MissingCustodyOfAnOlderBundle_FailsNoPrepare_AndMarksTheStreamIncomplete', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordOf('Keep all work.'));
    await s.prepare(FLOW, recordOf('Keep all the work.'));
    s.events.replaceDesignUnits(FLOW, EMPTY_DESIGN_UNIT_ROWS);
    expect(readDesignUnitFold(s.events, FLOW)).toBeUndefined();
    loseCustodyOf(s.events, bundleDigestOf(first));

    const third = await s.prepare(FLOW, recordOf('Keep every bit of the work.'));
    expect(third.capsuleVersion).toBe(3);
    expect(third['designUnits']).toMatchObject({ incomplete: [{ streamId: FLOW, capsuleVersion: 1 }] });
    const fold = readDesignUnitFold(s.events, FLOW);
    expect(fold).toMatchObject({ complete: false, capsuleVersion: 1, sequence: (await s.events.query(FLOW)).at(-1)?.sequence });
    expect(fold?.reason).toContain('The blob is not in the store.');
    const store = readDesignUnitStore(s.events, FLOW);
    expect(store.fold).toEqual(fold);
    expect(store.units.find(unit => unit.reference === `${FLOW}#DR-1@1`)?.text).toBe('Keep every bit of the work.');
    const second = (await s.events.query(FLOW)).filter(row => row.type === 'workflow.prepared')[1];
    expect(store.states.map(state => state.trigger.sequence)).toEqual(store.units.map(() => second?.sequence));

    await s.prepare(FLOW, recordOf('Keep each bit of the work.'));
    expect(readDesignUnitFold(s.events, FLOW)).toMatchObject({ complete: false, capsuleVersion: 1 });
  });

  /** An explicit rebuild names each record whose custody is missing, and it writes nothing, so no pinned unit is dropped. */
  it('Rebuild_WithMissingCustody_NamesEachRecord_AndDropsNoUnit', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordOf('Keep all work.'));
    await s.prepare(FLOW, recordOf('Keep all the work.'));
    const stored = s.events.readDesignUnits(FLOW);
    const position = readDesignUnitFold(s.events, FLOW);
    loseCustodyOf(s.events, bundleDigestOf(first));

    const error = await rebuildDesignUnits(s.events, FLOW).then(() => undefined, (caught: unknown) => caught);
    if (!(error instanceof DesignUnitFoldError)) throw new Error('The rebuild did not throw a fold error.');
    expect(error.issues.map(issue => issue.capsuleVersion)).toEqual([1]);
    expect(error.message).toContain('capsule v1');
    expect(s.events.readDesignUnits(FLOW)).toEqual(stored);
    expect(readDesignUnitFold(s.events, FLOW)).toEqual(position);
  });

  /**
   * A backfill of a later workflow with no fold position reads the stored rows of the earlier workflow that it supersedes.
   * It reads no custody of an earlier capsule version, and it gives the rows that the prepare commit wrote.
   */
  it('BackfillOfALaterWorkflow_ReadsNoCustodyOfTheEarlierWorkflow', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordOf('Keep all work.'));
    const second = await s.prepare(FLOW, recordOf('Keep all the work.'));
    await s.prepare(LATER, recordOf('Keep the new work.', [{ id: 'DR-1', supersedes: [`${FLOW}#DR-1`] }, 'DR-2']));
    const written = s.events.readDesignUnits(LATER);
    s.events.replaceDesignUnits(LATER, EMPTY_DESIGN_UNIT_ROWS);
    const reads = loseCustodyOf(s.events, bundleDigestOf(first));

    await backfillDesignUnits(s.events, LATER);
    expect(reads).not.toContain(bundleDigestOf(first));
    expect(reads).not.toContain(bundleDigestOf(second));
    expect(s.events.readDesignUnits(LATER)).toEqual(written);
    expect(readDesignUnitFold(s.events, LATER)).toMatchObject({ complete: true });
    expect(readDesignUnitFold(s.events, FLOW)).toMatchObject({ complete: true });
  });

  /**
   * A missing bundle of one stream marks only that stream.
   * A later workflow supersedes a unit of it that the fold can read, its prepare succeeds, and its own fold is complete.
   */
  it('MissingBundleOfOneStream_MarksOnlyThatStream', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordOf('Keep all work.'));
    await s.prepare(FLOW, recordOf('Keep all the work.'));
    s.events.replaceDesignUnits(FLOW, EMPTY_DESIGN_UNIT_ROWS);
    loseCustodyOf(s.events, bundleDigestOf(first));

    const later = await s.prepare(LATER, recordOf('Keep the new work.', [{ id: 'DR-1', supersedes: [`${FLOW}#DR-1`] }, 'DR-2']));
    expect(later['designUnits']).toMatchObject({ incomplete: [{ streamId: FLOW, capsuleVersion: 1 }] });
    expect(readDesignUnitFold(s.events, FLOW)).toMatchObject({ complete: false, capsuleVersion: 1 });
    expect(readDesignUnitFold(s.events, LATER)).toMatchObject({ complete: true });
    expect(readDesignUnitStore(s.events, FLOW).units.map(unit => unit.reference)).toContain(`${FLOW}#DR-2@1`);
    expect(readDesignUnitStore(s.events, LATER).links.filter(link => link.kind === 'supersedes'))
      .toEqual([{ kind: 'supersedes', from: `${LATER}#DR-1@1`, to: `${FLOW}#DR-1@1` }]);
  });

  /**
   * A later plan supersedes a unit that only an older capsule of an earlier workflow holds, and the custody of that capsule is missing.
   * The refusal names the incomplete store of the earlier workflow, its capsule version and the reason, so the author can act on it.
   */
  it('SupersedesAUnitOfAnIncompleteStream_RefusesAndNamesTheIncompleteStore', async () => {
    const s = await fixture();
    const first = await s.prepare(FLOW, recordWith(['DR-1', 'DR-2', 'DR-3']));
    await s.prepare(FLOW, recordWith(['DR-1', 'DR-2']));
    s.events.replaceDesignUnits(FLOW, EMPTY_DESIGN_UNIT_ROWS);
    loseCustodyOf(s.events, bundleDigestOf(first));

    const result = await s.attempt(LATER, recordOf('Keep the new work.', [{ id: 'DR-1', supersedes: [`${FLOW}#DR-3`] }, 'DR-2']));
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('PLAN_UNSOUND');
    const text = JSON.stringify(result.error);
    expect(text).toContain('SUPERSEDES_STORE_INCOMPLETE');
    expect(text).not.toContain('UNKNOWN_SUPERSEDES');
    expect(text).toContain(`'${FLOW}' is not complete`);
    expect(text).toContain('capsule v1');
    expect(text).toContain('The blob is not in the store.');
    expect(readDesignUnitFold(s.events, FLOW)).toMatchObject({ complete: false, capsuleVersion: 1 });
    expect(readDesignUnit(s.events, `${FLOW}#DR-3`)).toBeUndefined();
    expect(readDesignUnit(s.events, `${FLOW}#DR-1`)?.fold).toMatchObject({ complete: false, capsuleVersion: 1 });
  });

  /**
   * A prepared row of the current compiler whose data does not parse gives an issue, so the stream is marked incomplete.
   * A prepared row that names another compiler still holds no units and leaves the fold complete.
   */
  it('PreparedRowThatDoesNotParse_MarksTheStreamIncomplete', async () => {
    const s = await fixture();
    await s.prepare(FLOW, recordOf('Keep all work.'));
    const ledger = await s.events.query(FLOW);
    const prepared = ledger.find(row => row.type === 'workflow.prepared');
    const last = ledger.at(-1)?.sequence;
    if (prepared === undefined || last === undefined) throw new Error('No prepared row');
    const { capsuleDigest: _digest, ...broken } = prepared.data ?? {};
    const corrupt = ledger.map(row => row === prepared ? { ...row, data: broken } : row);

    await backfillDesignUnits(s.events, 'corrupt-flow', s.events.bundleStore, corrupt);
    const fold = readDesignUnitFold(s.events, 'corrupt-flow');
    expect(fold).toMatchObject({ sequence: last, complete: false, capsuleVersion: 1 });
    expect(fold?.reason).toContain('does not parse');

    const other = ledger.map(row => row === prepared ? { ...row, data: { ...broken, compilerVersion: 'remit-prepare-9' } } : row);
    await backfillDesignUnits(s.events, 'other-flow', s.events.bundleStore, other);
    expect(readDesignUnitFold(s.events, 'other-flow')).toEqual({ sequence: last, complete: true });
  });
});
