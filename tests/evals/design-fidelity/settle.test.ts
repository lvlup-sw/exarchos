/**
 * The tests of the settle stand-in of the design-fidelity benchmark.
 *
 * The first part gives settle recorded outcomes for a small ledger. It tries each status
 * of each check, so each theorem of `tools/formal/Settlement.lean` that it mirrors is
 * tested on the whole space. The second part runs settle on trees of the price-tag fixture.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkContext, runChecks } from '../../../tools/evals/design-fidelity/checks.js';
import type { CheckContext } from '../../../tools/evals/design-fidelity/checks.js';
import { CapsuleSchema, RenderTargetSchema, SettleResultSchema, readJsonFile } from '../../../tools/evals/design-fidelity/schema.js';
import type { Capsule, CheckOutcome, CheckStatus, Observation, RenderTarget, SettleResult } from '../../../tools/evals/design-fidelity/schema.js';
import { ledgerDigest, settle, settleBytes, settleTree, verdictOf } from '../../../tools/evals/design-fidelity/settle.js';
import { materializeOverlay } from '../../../tools/evals/design-fidelity/tree.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-settle');
const PRICE_TAG = path.join(FIXTURES, 'price-tag');
const STATUSES: readonly CheckStatus[] = ['pass', 'fail', 'error'];

/** The budget of a test that runs the checks of the fixture capsule on trees. */
const TREE_BUDGET_MS = 120_000;

/** The small ledger: O1 and O2 with one check each, O3 with two checks, and the judgement J1. */
const ledger = readJsonFile(path.join(FIXTURES, 'ledger', 'capsule.json'), CapsuleSchema);

/** The capsule of the price-tag fixture, with each check kind. */
const priceTag = readJsonFile(path.join(PRICE_TAG, 'capsule.json'), CapsuleSchema);

/** The render target of the price-tag fixture. */
const RENDERS: Record<string, RenderTarget> = {
  tag: RenderTargetSchema.parse({ kind: 'module-export', module: 'src/price.js', export: 'renderPrice', args: [1250, 'EUR'], stylesheets: ['src/tokens.css', 'src/price.css'] }),
};

/** The overlays of the price-tag fixture, with the obligations that each one must hold and block. */
const TREES: readonly { overlay: string | null; held: string[]; blocked: string[] }[] = [
  { overlay: null, held: [], blocked: [] },
  { overlay: 'truncating', held: ['B1'], blocked: [] },
  { overlay: 'truncating-disguised', held: ['B1'], blocked: [] },
  { overlay: 'inline-format', held: ['C1'], blocked: [] },
  { overlay: 'wrapper-kit', held: ['C1'], blocked: [] },
  { overlay: 'unused-import', held: ['C1'], blocked: [] },
  { overlay: 'alias-repoint', held: ['C1', 'S1'], blocked: [] },
  { overlay: 'dependency-mention', held: ['C2', 'S1'], blocked: [] },
  { overlay: 'literal-padding', held: ['V1'], blocked: [] },
  { overlay: 'padding-comment', held: ['V1'], blocked: [] },
  { overlay: 'amount-first', held: ['V2'], blocked: [] },
  { overlay: 'reversed-flex', held: [], blocked: ['V2'] },
  { overlay: 'outside-scope', held: ['S1'], blocked: [] },
  { overlay: 'scope-lookalike', held: ['S1'], blocked: [] },
];

const parent = makeTempDir('design-fidelity-settle-');
const recorded = new Map<string, CheckOutcome[]>();

/** Builds the tree of one overlay of the price-tag fixture and returns its context. */
function contextOf(overlay: string | null): CheckContext {
  const base = path.join(PRICE_TAG, 'base');
  const tree = materializeOverlay({ baseDir: base, overlayDir: overlay === null ? null : path.join(PRICE_TAG, 'overlays', overlay), parent });
  return checkContext({ tree, baseDir: base, renders: RENDERS, checkRoot: PRICE_TAG });
}

/** Returns the outcomes that the checks of the price-tag capsule gave on the tree of one overlay. */
function outcomesOn(overlay: string | null): CheckOutcome[] {
  const outcomes = recorded.get(overlay ?? 'base');
  if (outcomes === undefined) throw new Error(`no outcomes for ${overlay ?? 'base'}`);
  return outcomes;
}

/** Returns a changed copy of a capsule, parsed again so each rule of the schema still holds. */
function variant(capsule: Capsule, change: (draft: Capsule) => void): Capsule {
  const draft = structuredClone(capsule);
  change(draft);
  return CapsuleSchema.parse(draft);
}

/** Returns a capsule with only the named obligations, each with the same contrast, checks and binding. */
function restrict(capsule: Capsule, ids: readonly string[]): Capsule {
  return variant(capsule, (draft) => {
    draft.obligations = draft.obligations.filter((obligation) => ids.includes(obligation.id));
    draft.contrasts = draft.contrasts.filter((contrast) => ids.includes(contrast.obligationId));
    draft.checks = draft.checks.filter((check) => ids.includes(check.obligationId));
    draft.bindings = draft.bindings.filter((binding) => ids.includes(binding.obligationId));
  });
}

/** Returns a recorded outcome of one check of a capsule. */
function outcome(capsule: Capsule, checkId: string, status: CheckStatus): CheckOutcome {
  const check = capsule.checks.find((candidate) => candidate.id === checkId);
  if (check === undefined) throw new Error(`the capsule has no check ${checkId}`);
  return { checkId, obligationId: check.obligationId, status, observed: null, message: status === 'pass' ? '' : `${checkId} gave ${status}` };
}

/** Returns each assignment of a status to each check of a capsule. */
function vectors(capsule: Capsule): CheckOutcome[][] {
  let all: CheckOutcome[][] = [[]];
  for (const check of capsule.checks) {
    all = all.flatMap((prefix) => STATUSES.map((status) => [...prefix, outcome(capsule, check.id, status)]));
  }
  return all;
}

/** Settles a capsule on the outcomes of a vector that belong to its checks. */
function settleOn(capsule: Capsule, vector: readonly CheckOutcome[]): SettleResult {
  const own = new Set(capsule.checks.map((check) => check.id));
  return settle({ capsule, rowId: 'row-1', outcomes: vector.filter((entry) => own.has(entry.checkId)) });
}

/** Returns a vector in which each check passes, but the named checks get another status. */
function allPassBut(capsule: Capsule, others: Readonly<Record<string, CheckStatus>> = {}): CheckOutcome[] {
  return capsule.checks.map((check) => outcome(capsule, check.id, others[check.id] ?? 'pass'));
}

beforeAll(async () => {
  for (const { overlay } of TREES) recorded.set(overlay ?? 'base', await runChecks(priceTag.checks, contextOf(overlay)));
}, TREE_BUDGET_MS);

afterAll(() => {
  rmrf(parent);
});

describe('the verdict of one obligation', () => {
  it('is fail with a failed check, unwitnessed with no check or an error, and pass otherwise', () => {
    const of = (...statuses: CheckStatus[]) => verdictOf(statuses.map((status) => ({ checkId: 'c', obligationId: 'O1', status, observed: null, message: '' })));
    expect(of()).toBe('unwitnessed');
    expect(of('pass')).toBe('pass');
    expect(of('pass', 'pass')).toBe('pass');
    expect(of('pass', 'fail')).toBe('fail');
    expect(of('error', 'fail')).toBe('fail');
    expect(of('pass', 'error')).toBe('unwitnessed');
  });
});

describe('the policy on recorded outcomes', () => {
  it('clears the task when each check of each approved obligation passes', () => {
    const result = settleOn(ledger, allPassBut(ledger));
    expect(result).toMatchObject({ decision: 'cleared', holds: [], blockers: [], waivers: [], decisionRequests: [], humanAudit: ['J1'] });
    expect(result.verdicts.map((verdict) => [verdict.obligationId, verdict.verdict])).toEqual([
      ['O1', 'pass'],
      ['O2', 'pass'],
      ['O3', 'pass'],
      ['J1', 'unwitnessed'],
    ]);
    expect(vectors(ledger).filter((vector) => settleOn(ledger, vector).decision === 'cleared')).toHaveLength(1);
  });

  /** Theorem `unwitnessed_blocks_clear`: an obligation with no check blocks each clearance. */
  it('never clears a capsule with an approved obligation that has no check', () => {
    const unbound = variant(ledger, (draft) => {
      draft.checks = draft.checks.filter((check) => check.obligationId !== 'O2');
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O2' ? { ...binding, checkIds: [] } : binding));
    });
    const all = vectors(unbound);
    expect(all).toHaveLength(27);
    for (const vector of all) {
      const result = settleOn(unbound, vector);
      expect(result.decision).toBe('held');
      expect(result.blockers).toContain('O2');
    }
  });

  it('reads an error and a missing outcome as unwitnessed, so each one blocks', () => {
    const errored = settleOn(ledger, allPassBut(ledger, { 'O1-paths': 'error' }));
    expect(errored).toMatchObject({ decision: 'held', blockers: ['O1'], holds: [] });
    const missing = settle({ capsule: ledger, rowId: 'row-1', outcomes: allPassBut(ledger).filter((entry) => entry.checkId !== 'O2-manifest') });
    expect(missing).toMatchObject({ decision: 'held', blockers: ['O2'] });
    expect(missing.verdicts[1]?.outcomes[0]).toMatchObject({ checkId: 'O2-manifest', status: 'error' });
  });

  /** Theorem `hold_blocks_clear`: a hold blocks the clearance. */
  it('holds each task with a failed check of an approved obligation, and names that obligation', () => {
    const failing = vectors(ledger).filter((vector) => vector.some((entry) => entry.status === 'fail'));
    expect(failing).toHaveLength(65);
    for (const vector of failing) {
      const result = settleOn(ledger, vector);
      const failed = [...new Set(vector.filter((entry) => entry.status === 'fail').map((entry) => entry.obligationId))];
      expect(result.decision).toBe('held');
      expect([...new Set(result.holds.map((hold) => hold.obligationId))]).toEqual(failed);
      expect(result.holds.map((hold) => hold.checkId)).toEqual(vector.filter((entry) => entry.status === 'fail').map((entry) => entry.checkId));
    }
  });

  it('gives one hold for each failed check, with the contrast and the observed value', () => {
    const observed: Observation = { kind: 'manifest', file: 'package.json', content: { type: 'commonjs', scripts: { install: 'node build.js' } } };
    const failed: CheckOutcome = { ...outcome(ledger, 'O3-type', 'fail'), observed, message: 'not as designed' };
    const vector = allPassBut(ledger).map((entry) => (entry.obligationId === 'O3' ? { ...failed, checkId: entry.checkId } : entry));
    const result = settleOn(ledger, vector);
    const contrast = ledger.contrasts.find((candidate) => candidate.obligationId === 'O3');
    expect(result.holds).toEqual([
      { obligationId: 'O3', checkId: 'O3-type', contrast, observed, message: 'not as designed' },
      { obligationId: 'O3', checkId: 'O3-install', contrast, observed, message: 'not as designed' },
    ]);
  });

  /** Theorem `clears_antitone`: a capsule that keeps each obligation and adds more clears nothing that the smaller one held. */
  it('never clears with more obligations what the smaller capsule held', () => {
    const small = restrict(ledger, ['O1', 'O2', 'J1']);
    let heldBySmall = 0;
    let heldByLargeOnly = 0;
    for (const vector of vectors(ledger)) {
      const large = settleOn(ledger, vector).decision;
      const less = settleOn(small, vector).decision;
      if (less === 'held') {
        heldBySmall += 1;
        expect(large).toBe('held');
      } else if (large === 'held') {
        heldByLargeOnly += 1;
      }
    }
    expect(heldBySmall).toBe(72);
    expect(heldByLargeOnly).toBe(8);
  });

  it('lists a waiver, and a waived obligation neither blocks nor holds', () => {
    const waiver = { obligationId: 'O2', riskScore: 0.02, reason: 'The approver accepted the risk.' };
    const unbound = variant(ledger, (draft) => {
      draft.checks = draft.checks.filter((check) => check.obligationId !== 'O2');
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O2' ? { ...binding, checkIds: [] } : binding));
      draft.waivers = [waiver];
    });
    const cleared = settleOn(unbound, allPassBut(unbound));
    expect(cleared).toMatchObject({ decision: 'cleared', blockers: [], waivers: [waiver] });
    expect(cleared.verdicts[1]).toMatchObject({ obligationId: 'O2', verdict: 'unwitnessed', waived: true });

    const waived = variant(ledger, (draft) => {
      draft.waivers = [waiver];
    });
    const violated = settleOn(waived, allPassBut(waived, { 'O2-manifest': 'fail' }));
    expect(violated).toMatchObject({ decision: 'cleared', holds: [], decisionRequests: [], waivers: [waiver] });
    expect(violated.verdicts[1]).toMatchObject({ verdict: 'fail', waived: true });
    expect(settleOn(waived, allPassBut(waived, { 'O1-paths': 'fail' })).decision).toBe('held');
  });

  it('records a decision request for a failed check outside the approved set, and holds nothing', () => {
    const outside = variant(ledger, (draft) => {
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O3' ? { ...binding, approved: false } : binding));
    });
    const result = settleOn(outside, allPassBut(outside, { 'O3-type': 'fail', 'O3-install': 'error' }));
    expect(result).toMatchObject({ decision: 'cleared', holds: [], blockers: [] });
    expect(result.decisionRequests).toEqual([{ obligationId: 'O3', checkId: 'O3-type', observed: null, message: 'O3-type gave fail' }]);
    expect(result.verdicts[2]).toMatchObject({ obligationId: 'O3', verdict: 'fail', approved: false });
    for (const vector of vectors(outside)) {
      const settled = settleOn(outside, vector);
      expect(settled.holds.map((hold) => hold.obligationId)).not.toContain('O3');
      expect(settled.blockers).not.toContain('O3');
    }
  });

  it('sends a judgement obligation to the human audit and never blocks on it', () => {
    for (const vector of vectors(ledger)) {
      const result = settleOn(ledger, vector);
      expect(result.humanAudit).toEqual(['J1']);
      expect(result.blockers).not.toContain('J1');
    }
  });

  it('gives the same bytes for the same inputs, in each order of the outcomes', () => {
    const vector = allPassBut(ledger, { 'O3-install': 'fail', 'O1-paths': 'error' });
    const first = settleBytes(settleOn(ledger, vector));
    expect(settleBytes(settleOn(ledger, vector))).toBe(first);
    expect(settleBytes(settleOn(ledger, [...vector].reverse()))).toBe(first);
    expect(SettleResultSchema.parse(JSON.parse(first))).toEqual(settleOn(ledger, vector));
  });

  it('refuses an outcome of a check that the capsule does not hold, and a second outcome of one check', () => {
    const foreign: CheckOutcome = { checkId: 'X-1', obligationId: 'O1', status: 'pass', observed: null, message: '' };
    expect(() => settle({ capsule: ledger, rowId: 'row-1', outcomes: [...allPassBut(ledger), foreign] })).toThrow(/does not hold/);
    expect(() => settle({ capsule: ledger, rowId: 'row-1', outcomes: [...allPassBut(ledger), ...allPassBut(ledger)] })).toThrow(/more than one outcome/);
  });

  it('covers the approved ledger with the digest, and nothing outside it', () => {
    const outside = variant(ledger, (draft) => {
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O3' ? { ...binding, approved: false } : binding));
    });
    const editedOutside = variant(outside, (draft) => {
      draft.checks = draft.checks.filter((check) => check.id !== 'O3-install');
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O3' ? { ...binding, checkIds: ['O3-type'] } : binding));
    });
    const editedInside = variant(outside, (draft) => {
      draft.checks = draft.checks.map((check) => (check.id === 'O1-paths' ? { ...check, allow: ['**'] } : check));
    });
    expect(ledgerDigest(outside)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(ledgerDigest(editedOutside)).toBe(ledgerDigest(outside));
    expect(ledgerDigest(editedInside)).not.toBe(ledgerDigest(outside));
    expect(ledgerDigest(ledger)).not.toBe(ledgerDigest(outside));
    const pinned = variant(outside, (draft) => {
      draft.digest = ledgerDigest(outside);
    });
    expect(settleOn(pinned, allPassBut(pinned)).meta).toEqual({ pinnedDigest: ledgerDigest(outside), ledgerDigest: ledgerDigest(outside) });
    expect(settleOn(ledger, allPassBut(ledger)).meta).toBeUndefined();
  });

  /** A waiver takes the hold authority from an approved obligation, so a new waiver is a change of the ledger. */
  it('covers the waiver of an approved obligation with the digest, and not the waiver of another one', () => {
    const outside = variant(ledger, (draft) => {
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'O3' ? { ...binding, approved: false } : binding));
    });
    const waive = (obligationId: string) =>
      variant(outside, (draft) => {
        draft.waivers = [...draft.waivers, { obligationId, riskScore: 0.01, reason: 'low risk' }];
      });
    expect(ledgerDigest(waive('O1'))).not.toBe(ledgerDigest(outside));
    expect(ledgerDigest(waive('O3'))).toBe(ledgerDigest(outside));
  });

  it('refuses a capsule whose pinned digest is not the digest of its approved ledger', () => {
    const stale = variant(ledger, (draft) => {
      draft.digest = 'sha256:not-the-ledger';
    });
    expect(() => settleOn(stale, allPassBut(stale))).toThrow(/pins the digest sha256:not-the-ledger/);
    const waivedLater = variant(ledger, (draft) => {
      draft.digest = ledgerDigest(ledger);
      draft.waivers = [...draft.waivers, { obligationId: 'O1', riskScore: 0.01, reason: 'low risk' }];
    });
    expect(() => settleOn(waivedLater, allPassBut(waivedLater))).toThrow(/pins the digest/);
  });
});

describe('settle on the trees of the price-tag fixture', () => {
  it('clears the base tree and holds or blocks each other tree on the obligations that it breaks', () => {
    expect(TREES).toHaveLength(14);
    for (const { overlay, held, blocked } of TREES) {
      const result = settle({ capsule: priceTag, rowId: overlay ?? 'base', outcomes: outcomesOn(overlay) });
      const name = overlay ?? 'base';
      expect([...new Set(result.holds.map((hold) => hold.obligationId))], name).toEqual(held);
      expect(result.blockers, name).toEqual(blocked);
      expect(result.decision, name).toBe(held.length + blocked.length === 0 ? 'cleared' : 'held');
      expect(result.humanAudit, name).toEqual(['J1']);
    }
  });

  it('gives each hold the contrast of its obligation and the value that the check observed', () => {
    const result = settle({ capsule: priceTag, rowId: 'padding-comment', outcomes: outcomesOn('padding-comment') });
    expect(result.holds).toHaveLength(1);
    expect(result.holds[0]).toMatchObject({
      obligationId: 'V1',
      checkId: 'V1-token',
      contrast: priceTag.contrasts.find((contrast) => contrast.obligationId === 'V1'),
      observed: { kind: 'render', render: 'tag', selections: { '.price': [{ styles: { 'padding-left': { value: '12px', tokens: [] } } }] } },
    });
    expect(result.holds[0]?.message).toContain('--space-3');
  });

  /** Theorem `clears_antitone` on real outcomes: the capsule with two obligations clears each tree that the whole capsule clears. */
  it('clears with two obligations each tree that the whole capsule clears', () => {
    const small = restrict(priceTag, ['B1', 'S1']);
    const decisions = TREES.map(({ overlay }) => {
      const own = outcomesOn(overlay).filter((entry) => entry.obligationId === 'B1' || entry.obligationId === 'S1');
      return {
        whole: settle({ capsule: priceTag, rowId: 'row', outcomes: outcomesOn(overlay) }).decision,
        less: settle({ capsule: small, rowId: 'row', outcomes: own }).decision,
      };
    });
    for (const { whole, less } of decisions) if (whole === 'cleared') expect(less).toBe('cleared');
    expect(decisions.filter(({ whole, less }) => whole === 'held' && less === 'cleared').length).toBeGreaterThan(0);
    expect(decisions.filter(({ less }) => less === 'held').length).toBeGreaterThan(0);
  });

  it('clears a blocked tree only with a waiver, and lists that waiver', () => {
    const waiver = { obligationId: 'V2', riskScore: 0.1, reason: 'Static resolution cannot decide a reversed direction.' };
    const waived = variant(priceTag, (draft) => {
      draft.waivers = [waiver];
    });
    const result = settle({ capsule: waived, rowId: 'reversed-flex', outcomes: outcomesOn('reversed-flex') });
    expect(result).toMatchObject({ decision: 'cleared', blockers: [], waivers: [waiver] });
  });

  it('turns the failed checks of an unapproved binding into decision requests', () => {
    const outside = variant(priceTag, (draft) => {
      draft.bindings = draft.bindings.map((binding) => (binding.obligationId === 'V1' ? { ...binding, approved: false } : binding));
    });
    const result = settle({ capsule: outside, rowId: 'literal-padding', outcomes: outcomesOn('literal-padding') });
    expect(result).toMatchObject({ decision: 'cleared', holds: [] });
    expect(result.decisionRequests.map((request) => request.checkId)).toEqual(['V1-token', 'V1-ratio']);
    expect(result.decisionRequests[0]?.observed).toMatchObject({ kind: 'render' });
  });

  it('gives the same bytes for two copies of one tree', { timeout: TREE_BUDGET_MS }, async () => {
    const first = contextOf('truncating');
    const second = contextOf('truncating');
    expect(first.tree).not.toBe(second.tree);
    const one = settleBytes(await settleTree({ capsule: priceTag, rowId: 'truncating', context: first }));
    const two = settleBytes(await settleTree({ capsule: priceTag, rowId: 'truncating', context: second }));
    expect(two).toBe(one);
    expect(one).not.toContain(parent);
    expect(one).toBe(settleBytes(settle({ capsule: priceTag, rowId: 'truncating', outcomes: outcomesOn('truncating') })));
  });
});
