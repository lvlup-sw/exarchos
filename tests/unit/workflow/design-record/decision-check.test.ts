/**
 * The check of a decision in a typed plan: its form, the rules over its table, the digest that covers it, and the testgen request.
 * The copy of the testgen domain grammar is compared with testgen on a corpus.
 * @oracle-sources: ../../../../src/workflow/design-record/decision-check.ts, ../../../../src/testgen/domains/schema.ts, literal tables in this file
 */
import { describe, expect, it } from 'vitest';
import { dispatch } from '../../../../src/testgen/contract/operations.js';
import { canonicalJson, domainProblem, domainSchema, inDomain, type Domain, type JsonValue } from '../../../../src/testgen/domains/schema.js';
import {
  canonicalCheckJson, checkDomainProblem, CheckDomainSchema, checkTestgenRequest, inCheckDomain, uncoveredCheckLimits,
  type CheckDomain, type CheckJsonValue, type TestgenDecisionCheck,
} from '../../../../src/workflow/design-record/decision-check.js';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import type { DesignRecordSnapshot } from '../../../../src/workflow/design-record/schema.js';
import { validateDesignRecord } from '../../../../src/workflow/design-record/validate.js';

const task = {
  id: 'T-01', title: 'Build the badge', implements: ['DR-1'], blockedBy: [], files: ['src/badge.ts'],
  testFiles: [], riskTier: 'low', boundaryTouching: false, testLayer: 'unit', acceptance: ['The badge shows the count.'],
  instructions: 'Build the badge.', parallelizable: false,
};

/** The table of the badge rule: a count over 99 shows `99+`. */
const table = [
  { input: '0', expected: '0' },
  { input: '99', expected: '99' },
  { input: '100', expected: '99+' },
  { input: '1000', expected: '99+' },
];

/** A `testgen` check of the badge rule. A test changes one field of it. */
function testgenCheck(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'testgen',
    domain: {
      input: { kind: 'integer', min: '0', max: '1000' },
      expected: { kind: 'string', alphabet: '0123456789+', minLength: 1, maxLength: 4 },
    },
    cases: table,
    ...patch,
  };
}

/** A complete decision entry with a check. */
function decision(id: string, check: unknown): Record<string, unknown> {
  return { id, question: 'Badge: which text for a large count?', default: 'Show 99+ over 99.', status: 'approved',
    appliesTo: ['DR-1'], round: 1, ...(check === undefined ? {} : { check }) };
}

function source(decisions: readonly unknown[]): string {
  const plan = { version: 1, requirements: ['DR-1'], tasks: [task], decisions };
  return `## Design & Rationale\n### DR-1: Badge\n## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan, null, 2)}\n\`\`\`\n`;
}

function read(decisions: readonly unknown[]): DesignRecordSnapshot {
  const result = readDesignRecord(Buffer.from(source(decisions)), 'plan.md');
  if (result.kind !== 'typed') throw new Error(JSON.stringify(result));
  return result.snapshot;
}

/** The codes and messages of the findings of a plan. */
function findings(decisions: readonly unknown[]): [string, readonly string[] | undefined, string][] {
  return validateDesignRecord(read(decisions)).findings.map(({ code, decisionIds, message }) => [code, decisionIds, message]);
}

describe('the check of a decision', () => {
  it('Check_TestgenAndTest_PassAndAreKept', () => {
    const record = read([
      decision('D-1', testgenCheck()),
      decision('D-2', { kind: 'test', path: 'tests/unit/badge-cap.test.ts' }),
      decision('D-3', undefined),
    ]);
    expect(validateDesignRecord(record)).toEqual({ passed: true, findings: [] });
    expect(record.decisions?.map((entry) => entry.check)).toEqual([
      testgenCheck(), { kind: 'test', path: 'tests/unit/badge-cap.test.ts' }, undefined,
    ]);
  });

  it('Check_BadForm_IsNotTyped', () => {
    const { cases: _cases, ...noCases } = testgenCheck();
    for (const check of [
      { kind: 'property' },
      noCases,
      testgenCheck({ seed: 1 }),
      testgenCheck({ generation: { seed: 1, count: 4, maxAttempts: 64 } }),
      testgenCheck({ domain: { kind: 'integer', min: '0', max: '1000' } }),
      testgenCheck({ cases: [{ input: '0' }, { input: '1' }] }),
      testgenCheck({ cases: [{ input: '0', expected: '0', note: 'x' }, { input: '1', expected: '1' }] }),
      testgenCheck({ domain: { input: { kind: 'integer', min: 0, max: 1000 }, expected: { kind: 'boolean' } } }),
      testgenCheck({ cases: Array.from({ length: 257 }, (_, index) => ({ input: String(index), expected: '0' })) }),
      { kind: 'test' },
      { kind: 'test', path: '/abs/badge.test.ts' },
      { kind: 'test', path: '../badge.test.ts' },
      { kind: 'test', path: 'tests/badge.test.ts', cases: [] },
    ]) {
      expect(readDesignRecord(Buffer.from(source([decision('D-1', check)])), 'plan.md').kind, JSON.stringify(check)).toBe('invalid');
    }
  });

  it('Check_OneCase_RefusesBecauseOneValueTakesATestOrNoCheck', () => {
    expect(findings([decision('D-1', testgenCheck({ cases: [{ input: '100', expected: '99+' }] }))])).toEqual([
      ['INVALID_DECISION_CHECK', ['D-1'],
        'Decision D-1 check: A testgen check needs at least two cases. A decision that fixes one value takes a test check or no check.'],
    ]);
    expect(findings([decision('D-1', { kind: 'test', path: 'tests/unit/badge-cap.test.ts' })])).toEqual([]);
  });

  it('Check_CaseOutsideTheDomainOrRepeated_RefusesAndNamesTheCase', () => {
    const cases = [
      { input: '0', expected: '0' },
      { input: '1001', expected: '99+' },
      { input: '5', expected: 'five' },
      { input: '0', expected: '1' },
    ];
    expect(findings([decision('D-1', testgenCheck({ cases }))])).toEqual([
      ['INVALID_DECISION_CHECK', ['D-1'], 'Decision D-1 check: Case 2: the input is outside the input domain.'],
      ['INVALID_DECISION_CHECK', ['D-1'], 'Decision D-1 check: Case 3: the expected value is outside the expected domain.'],
      ['INVALID_DECISION_CHECK', ['D-1'], 'Decision D-1 check: Case 4 repeats the input of case 1.'],
    ]);
  });

  it('Check_InvalidDomain_RefusesWithTheRuleOfTestgen', () => {
    const reversed = testgenCheck({ domain: { input: { kind: 'integer', min: '9', max: '0' }, expected: { kind: 'boolean' } } });
    const alphabet = testgenCheck({ domain: { input: { kind: 'integer', min: '0', max: '9' }, expected: { kind: 'string', alphabet: 'aa', minLength: 0, maxLength: 1 } } });
    expect(findings([decision('D-1', reversed), decision('D-2', alphabet)])).toEqual([
      ['INVALID_DECISION_CHECK', ['D-1'], 'Decision D-1 check: Integer bounds are reversed.'],
      ['INVALID_DECISION_CHECK', ['D-2'], 'Decision D-2 check: Alphabet characters must be unique.'],
    ]);
  });

  it('Check_ExpectedValueEdited_ChangesTheApprovalDigest', () => {
    const approved = read([decision('D-1', testgenCheck())]);
    const edited = read([decision('D-1', testgenCheck({ cases: table.map((row) => row.input === '100' ? { ...row, expected: '100' } : row) }))]);
    const reordered = read([decision('D-1', testgenCheck({ cases: [...table].reverse() }))]);
    expect(validateDesignRecord(edited).passed).toBe(true);
    expect(edited.digest).not.toBe(approved.digest);
    expect(reordered.digest).not.toBe(approved.digest);
    expect(read([decision('D-1', testgenCheck())]).digest).toBe(approved.digest);
  });

  it('Check_TestgenRequest_EmitsEachApprovedCaseUnderTheDecisionReference', () => {
    const record = read([decision('D-1', testgenCheck())]);
    const check = record.decisions?.[0]?.check;
    if (check?.kind !== 'testgen') throw new Error('Expected a testgen check.');
    const reference = 'badge#D-1@1';
    const request = checkTestgenRequest(reference, check);
    expect(request).not.toHaveProperty('generation');
    expect(request).not.toHaveProperty('reduction');
    const result = dispatch('generate_property_tests', {
      ...request, framework: 'vitest', frameworkVersion: '3.2.7',
      target: { path: 'tests/badge.test.ts', bindingModule: 'src/badge-binding.ts' },
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    expect(result.propertyRefs).toEqual([reference]);
    expect(result.fixture.cases).toEqual(table);
    expect(result.patch).toContain(`propertyRef: ${JSON.stringify(reference)}`);
    table.forEach((row, index) => {
      expect(result.patch).toContain(`it('Case_${index + 1}'`);
      expect(result.patch).toContain(JSON.stringify(canonicalJson(row)));
    });
    expect(result.patch.match(/it\('Case_\d+'/g)).toHaveLength(table.length);
  });
});

/** A `testgen` check over an input domain, with the given inputs and a boolean expected value. */
function limitCheck(input: CheckDomain, inputs: readonly CheckJsonValue[]): TestgenDecisionCheck {
  return { kind: 'testgen', domain: { input, expected: { kind: 'boolean' } }, cases: inputs.map((value) => ({ input: value, expected: true })) };
}

describe('the limits of a check domain that the table does not cover', () => {
  it('Limits_IntegerBound_NameTheLowestTheNextTheValueBeforeTheHighestAndTheHighest', () => {
    const domain: CheckDomain = { kind: 'integer', min: '0', max: '1000' };
    expect(uncoveredCheckLimits(limitCheck(domain, ['0', '99', '100']))).toEqual([
      { path: 'input', value: '1' }, { path: 'input', value: '999' }, { path: 'input', value: '1000' },
    ]);
    expect(uncoveredCheckLimits(limitCheck(domain, ['0', '1', '500', '999', '1000']))).toEqual([]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'integer', min: '5', max: '6' }, ['5', '9']))).toEqual([{ path: 'input', value: '6' }]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'integer', min: '-3', max: '-3' }, []))).toEqual([{ path: 'input', value: '-3' }]);
  });

  it('Limits_NumberBound_NameTheAdjacentFloats', () => {
    expect(uncoveredCheckLimits(limitCheck({ kind: 'number', min: 0, max: 1 }, [0.5]))).toEqual([
      { path: 'input', value: 0 }, { path: 'input', value: Number.MIN_VALUE },
      { path: 'input', value: 1 - Number.EPSILON / 2 }, { path: 'input', value: 1 },
    ]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'number', min: -2, max: 2 }, [-2, 2]))).toEqual([
      { path: 'input', value: -2 + Number.EPSILON }, { path: 'input', value: 2 - Number.EPSILON },
    ]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'number', min: 1.5, max: 1.5 }, [1.5]))).toEqual([]);
  });

  it('Limits_EnumAndBoolean_NameEachMemberThatNoCaseHolds', () => {
    expect(uncoveredCheckLimits(limitCheck({ kind: 'enum', values: ['low', 'mid', 'high'] }, ['mid']))).toEqual([
      { path: 'input', value: 'low' }, { path: 'input', value: 'high' },
    ]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'boolean' }, [true]))).toEqual([{ path: 'input', value: false }]);
  });

  it('Limits_LengthBound_NameTheShortestAndTheLongest', () => {
    const name: CheckDomain = { kind: 'string', alphabet: 'ab', minLength: 1, maxLength: 3 };
    expect(uncoveredCheckLimits(limitCheck(name, ['ab', 'ba']))).toEqual([{ path: 'input', length: 1 }, { path: 'input', length: 3 }]);
    expect(uncoveredCheckLimits(limitCheck(name, ['a', 'bab']))).toEqual([]);
    expect(uncoveredCheckLimits(limitCheck({ kind: 'array', element: { kind: 'boolean' }, minLength: 0, maxLength: 2 }, [[true], []]))).toEqual([
      { path: 'input', length: 2 }, { path: 'input[]', value: false },
    ]);
  });

  it('Limits_NestedDomains_NameThePathOfEachLimit', () => {
    const input: CheckDomain = { kind: 'record', fields: {
      count: { kind: 'integer', min: '0', max: '3' },
      'the mode': { kind: 'nullable', value: { kind: 'enum', values: ['a', 'b'] } },
    } };
    expect(uncoveredCheckLimits(limitCheck(input, [{ count: '0', 'the mode': 'a' }, { count: '1', 'the mode': 'b' }]))).toEqual([
      { path: 'input.count', value: '2' }, { path: 'input.count', value: '3' }, { path: 'input["the mode"]', value: null },
    ]);
  });

  it('Limits_NestedNullable_CountANullCaseForEachLevel', () => {
    const domain: CheckDomain = { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'boolean' } } };
    expect(uncoveredCheckLimits(limitCheck(domain, [null, true]))).toEqual([{ path: 'input', value: false }]);
    expect(uncoveredCheckLimits(limitCheck(domain, [true]))).toEqual([{ path: 'input', value: null }, { path: 'input', value: false }]);
  });

  it('Limits_BadgeTable_NameTheUncoveredLimitsOfTheBound', () => {
    expect(uncoveredCheckLimits(testgenCheck() as unknown as TestgenDecisionCheck)).toEqual([
      { path: 'input', value: '1' }, { path: 'input', value: '999' },
    ]);
  });
});

/** Domains that each rule of the grammar accepts or refuses. */
const domainCorpus: unknown[] = [
  { kind: 'boolean' },
  { kind: 'integer', min: '0', max: '1000' },
  { kind: 'integer', min: '9', max: '0' },
  { kind: 'integer', min: '01', max: '2' },
  { kind: 'integer', min: 0, max: 2 },
  { kind: 'number', min: -1.5, max: 2 },
  { kind: 'number', min: 3, max: 2 },
  { kind: 'string', alphabet: 'ab', minLength: 0, maxLength: 3 },
  { kind: 'string', alphabet: 'aa', minLength: 0, maxLength: 3 },
  { kind: 'string', alphabet: '', minLength: 0, maxLength: 3 },
  { kind: 'string', alphabet: 'ab', minLength: 4, maxLength: 3 },
  { kind: 'string', alphabet: 'ab', minLength: 0, maxLength: 65 },
  { kind: 'string', alphabet: '\uD800', minLength: 0, maxLength: 1 },
  { kind: 'enum', values: ['a', 'b'] },
  { kind: 'enum', values: ['a', 'a'] },
  { kind: 'enum', values: [] },
  { kind: 'nullable', value: { kind: 'boolean' } },
  { kind: 'array', element: { kind: 'boolean' }, minLength: 0, maxLength: 4 },
  { kind: 'array', element: { kind: 'array', element: { kind: 'array', element: { kind: 'boolean' }, minLength: 0, maxLength: 64 }, minLength: 0, maxLength: 64 }, minLength: 0, maxLength: 2 },
  { kind: 'record', fields: { a: { kind: 'boolean' }, b: { kind: 'integer', min: '0', max: '1' } } },
  { kind: 'record', fields: Object.fromEntries(Array.from({ length: 33 }, (_, index) => [`f${index}`, { kind: 'boolean' }])) },
  { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'nullable', value: { kind: 'boolean' } } } } } } } },
  { kind: 'boolean', extra: true },
  { kind: 'set' },
];

/** Values that each domain of the corpus holds or does not hold. */
const valueCorpus: unknown[] = [
  null, true, false, 0, -0, 1.5, 3, '0', '01', '-1', '1000', '1001', '', 'a', 'ab', 'abc', 'abcd', 'b',
  [], [true], [true, false, true, false, true], { a: true, b: '1' }, { a: true }, { a: true, b: '1', c: 1 },
];

describe('the copy of the testgen domain grammar', () => {
  it('Grammar_DomainCorpus_AgreesWithTestgen', () => {
    for (const candidate of domainCorpus) {
      const theirs = domainSchema.safeParse(candidate);
      const ours = CheckDomainSchema.safeParse(candidate);
      expect(ours.success, JSON.stringify(candidate)).toBe(theirs.success);
      if (!theirs.success || !ours.success) continue;
      expect(checkDomainProblem(ours.data), JSON.stringify(candidate)).toBe(domainProblem(theirs.data));
    }
  });

  it('Grammar_ValueCorpus_AgreesWithTestgen', () => {
    for (const candidate of domainCorpus) {
      const theirs = domainSchema.safeParse(candidate);
      if (!theirs.success || domainProblem(theirs.data) !== undefined) continue;
      const domain: Domain = theirs.data;
      const ours = domain as CheckDomain;
      for (const value of valueCorpus) {
        expect(inCheckDomain(ours, value), `${JSON.stringify(candidate)} ${JSON.stringify(value)}`).toBe(inDomain(domain, value));
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
          expect(canonicalCheckJson(value as JsonValue)).toBe(canonicalJson(value as JsonValue));
        }
      }
    }
    const nested: JsonValue = { b: [{ d: 1, c: '2' }], a: null };
    expect(canonicalCheckJson(nested)).toBe(canonicalJson(nested));
  });

  it('Grammar_TableCheck_MatchesTheTestgenRecordDomain', () => {
    const check = testgenCheck() as unknown as TestgenDecisionCheck;
    const request = checkTestgenRequest('badge#D-1', check);
    const theirs = domainSchema.parse(request.domain);
    expect(domainProblem(theirs)).toBeUndefined();
    for (const row of request.cases) expect(inDomain(theirs, row)).toBe(true);
  });
});
