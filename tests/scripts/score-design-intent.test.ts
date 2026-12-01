/** The local efficacy report only counts complete, witnessed primary pairs. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { analyze, decodeReceipt, renderReport } from '../../tools/evals/design-intent/score.mjs';

const obligation = { id: 'sign', text: 'Zero is eligible.', represented: true };
const family = { alternative: '!(x < 0)', preexisting: '>= // retained', id: 'boundary', design: 'Eligibility', conforming: '>=', violating: '>', obligations: [obligation], hidden: [{ obligationId: 'sign', args: [0], expected: true }], risk: 'low' };
const digest = 'f'.repeat(64);
const receipt = {
  outcome: 'settled', acceptedTasks: ['t'], findings: [],
  verification: [{ taskId: 't', outcome: 'verified' }],
};

function row(variant: 'conforming' | 'violating') {
  const pass = variant === 'conforming';
  return {
    familyId: family.id, variant, cohort: 'primary', taskId: 't', receipt,
    capsule: { settlementContract: { taskVerification: { t: { riskTier: 'low', boundaryTouching: false } } } },
    gateEvents: [{ gateName: 'integration-suite', details: { skipped: true } }],
    obligations: [obligation], oracle: [{ ...family.hidden[0], actual: pass, pass }],
    failedObligations: pass ? [] : ['sign'], truth: variant, corpusDigest: digest,
    designDigest: createHash('sha256').update(family.design).digest('hex'),
    candidateDigest: createHash('sha256').update(family[variant]).digest('hex'),
    baseline: { exitCode: 0 }, elapsedMs: 200, baselineClear: true, syntaxCheckClear: true, tree: 'a'.repeat(40),
  };
}

describe('local efficacy score', () => {
  it('counts false clearance, clean yield, paired discordance and diagnostic holds separately', () => {
    const clean = row('conforming');
    const wrong = { ...row('violating'), baseline: { exitCode: 1 }, baselineClear: false };
    const diagnostic = {
      ...clean, cohort: 'diagnostic', variant: 'missing-evidence',
      receipt: { ...receipt, outcome: 'corrective-capsule', unresolved: [{ taskId: 't', cause: 'evidence' }] },
    };
    const analysis = analyze([family], [wrong, diagnostic, clean], digest);
    const report = renderReport(analysis, 'output/rows', 'output');
    expect(report).toContain('| Violating (false clearance) | 1/1 (100.0%) | 0/1 (0.0%) | 1 | 0 |');
    expect(report).toContain('| Violating | 1/1 (100.0%) | 0/1 (0.0%) | 1 | 0 |');
    expect(report).toContain('| Conforming (clean yield) | 1/1 (100.0%) | 1/1 (100.0%) | 0 | 0 |');
    expect(report).toContain('[boundary / missing-evidence](rows/boundary.missing-evidence.json) | settled | corrective-capsule / evidence');
  });

  it.each(['rejected', 'deviation-pending', 'recompile-required', 'corrective-capsule', 'accepted-with-rationale'])(
    'keeps %s outside first-pass automatic full clearance even with an accepted task',
    outcome => expect(decodeReceipt({ ...receipt, outcome }, 't').clear).toBe(false),
  );

  it('keeps revised, previously completed and mediated cases outside automatic clearance', () => {
    expect(decodeReceipt({ ...receipt, designRevision: {} }, 't').clear).toBe(false);
    expect(decodeReceipt({ ...receipt, decisions: [{ actor: 'reviewer' }] }, 't').clear).toBe(false);
    expect(decodeReceipt({ ...receipt, verification: [{ taskId: 't', outcome: 'already-complete' }] }, 't').clear).toBe(false);
  });

  it('refuses unsupported or contradictory settled receipts', () => {
    expect(() => decodeReceipt({ ...receipt, outcome: 'approved' }, 't')).toThrow(/Unknown settlement/);
    expect(() => decodeReceipt({ ...receipt, verification: [] }, 't')).toThrow(/one verification/);
    expect(() => decodeReceipt({ ...receipt, unresolved: [{ taskId: 't' }] }, 't')).toThrow(/unresolved/);
    expect(() => decodeReceipt({ ...receipt, acceptedTasks: [] }, 't')).toThrow(/measured task/);
  });

  it('refuses incomplete, duplicated, unknown and mixed-corpus cases', () => {
    const clean = row('conforming');
    const wrong = row('violating');
    expect(() => analyze([family], [clean], digest)).toThrow(/Missing boundary.violating/);
    expect(() => analyze([family], [clean, clean, wrong], digest)).toThrow(/Duplicate case/);
    expect(() => analyze([family], [clean, { ...wrong, familyId: 'foreign' }], digest)).toThrow(/Unknown design family/);
    expect(() => analyze([family], [clean, { ...wrong, corpusDigest: 'different' }], digest)).toThrow(/different corpus/);
  });

  it('requires observed responses to agree with the oracle and the frozen family', () => {
    const clean = row('conforming');
    const wrong = row('violating');
    expect(() => analyze([family], [clean, { ...wrong, failedObligations: [] }], digest)).toThrow(/Incorrect failed/);
    expect(() => analyze([family], [clean, { ...wrong, oracle: [{ ...wrong.oracle[0], pass: true }] }], digest)).toThrow(/Oracle pass flag/);
    expect(() => analyze([family], [clean, { ...wrong, oracle: [] }], digest)).toThrow(/number of held-back/);
    expect(() => analyze([family], [clean, { ...wrong, obligations: [] }], digest)).toThrow(/frozen design/);
  });

  it('requires the evidence intervention to preserve the primary control tree', () => {
    const clean = row('conforming');
    const diagnostic = { ...clean, cohort: 'diagnostic', variant: 'missing-evidence', tree: 'b'.repeat(40) };
    expect(() => analyze([family], [clean, row('violating'), diagnostic], digest)).toThrow(/changed the candidate tree/);
  });

  it('separates alternative and preexisting behavior controls and checks the original base', () => {
    const clean = row('conforming');
    const wrong = row('violating');
    const alternative = {
      ...clean, variant: 'alternative-implementation', cohort: 'diagnostic',
      candidateDigest: createHash('sha256').update(family.alternative).digest('hex'),
    };
    const preexisting = {
      ...alternative, variant: 'preexisting-behavior', baseCandidateDigest: clean.candidateDigest,
      candidateDigest: createHash('sha256').update(family.preexisting).digest('hex'),
      baseOracle: clean.oracle, baseTree: 'b'.repeat(40),
    };
    expect(analyze([family], [clean, wrong, alternative, preexisting], digest).diagnostic).toHaveLength(2);
    expect(() => analyze([family], [clean, wrong, { ...preexisting, baseOracle: wrong.oracle }], digest)).toThrow(/base violates/);
  });
});
