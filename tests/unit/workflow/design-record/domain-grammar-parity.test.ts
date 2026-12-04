/**
 * The copy of the testgen domain grammar in the workflow layer agrees with the grammar of testgen.
 * Generated domains, some valid and some not, get the same parse result and the same rule from both.
 * Generated values get the same membership result and the same canonical JSON from both.
 * The value limits that prepare names for a generated domain are in that domain.
 * The testgen generator imports the testgen grammar, so the two are one authority.
 * @oracle-sources: ../../../../src/testgen/domains/schema.ts, the candidate domains and values that fast-check generates in each case
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boundaries, sample, seededRandom } from '../../../../src/testgen/domains/generate.js';
import { canonicalJson, domainProblem, domainSchema, inDomain, type Domain, type JsonValue } from '../../../../src/testgen/domains/schema.js';
import {
  canonicalCheckJson, checkDomainProblem, CheckDomainSchema, inCheckDomain, uncoveredCheckLimits,
  type CheckDomain, type CheckJsonValue, type TestgenDecisionCheck,
} from '../../../../src/workflow/design-record/decision-check.js';

/** A decimal integer text, or a text that the integer rule refuses. */
const decimalText = fc.oneof(
  fc.bigInt({ min: -(10n ** 6n), max: 10n ** 6n }).map(String),
  fc.constantFrom('01', '-0', '', '1.5', ' 1', '+1', 'x', '9'.repeat(129)),
);

/** A length, or a value that the length rule refuses. */
const lengthValue = fc.oneof(fc.integer({ min: 0, max: 8 }), fc.constantFrom(-1, 64, 65, 1.5));

/** A text, with lone surrogates and repeated characters among the cases. */
const text = fc.oneof(fc.string({ maxLength: 4 }), fc.constantFrom('aa', 'ab', '\uD800', 'a\uDC00', ''));

/** A candidate domain: a valid domain of each kind, or a near miss of one. */
const candidateDomain: fc.Arbitrary<unknown> = fc.letrec<{ domain: unknown }>((tie) => ({
  domain: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant({ kind: 'boolean' }),
    fc.record({ kind: fc.constant('integer'), min: decimalText, max: decimalText }),
    fc.record({ kind: fc.constant('number'), min: fc.oneof(fc.double(), fc.integer()), max: fc.oneof(fc.double(), fc.integer()) }),
    fc.record({ kind: fc.constant('string'), alphabet: text, minLength: lengthValue, maxLength: lengthValue }),
    fc.record({ kind: fc.constant('enum'), values: fc.array(text, { maxLength: 4 }) }),
    fc.record({ kind: fc.constant('nullable'), value: tie('domain') }),
    fc.record({ kind: fc.constant('array'), element: tie('domain'), minLength: lengthValue, maxLength: lengthValue }),
    fc.record({ kind: fc.constant('record'), fields: fc.dictionary(text, tie('domain'), { maxKeys: 4 }) }),
    fc.record({ kind: fc.constantFrom('set', 'boolean'), extra: fc.boolean() }),
    fc.record({ kind: fc.constant('integer'), min: fc.integer(), max: fc.integer() }),
  ),
})).domain;

/** A value of any JSON shape, with values near the edges of the grammar among the cases. */
const anyValue: fc.Arbitrary<unknown> = fc.oneof(
  fc.jsonValue({ maxDepth: 3 }),
  fc.constantFrom(-0, Number.NaN, Number.POSITIVE_INFINITY, '01', '-0', 'a\uDC00', undefined),
);

/** The domain when the testgen grammar accepts it and finds no rule broken, or `undefined`. */
function validDomain(candidate: unknown): Domain | undefined {
  const parsed = domainSchema.safeParse(candidate);
  return parsed.success && domainProblem(parsed.data) === undefined ? parsed.data : undefined;
}

describe('the copy of the testgen domain grammar', () => {
  it('Parity_GeneratedDomains_AcceptRefuseAndBreakTheSameRules', () => {
    fc.assert(fc.property(candidateDomain, (candidate) => {
      const theirs = domainSchema.safeParse(candidate);
      const ours = CheckDomainSchema.safeParse(candidate);
      expect(ours.success).toBe(theirs.success);
      if (theirs.success && ours.success) expect(checkDomainProblem(ours.data)).toBe(domainProblem(theirs.data));
    }), { numRuns: 400 });
  });

  it('Parity_GeneratedValues_HaveTheSameMembership', () => {
    fc.assert(fc.property(candidateDomain, fc.array(anyValue, { maxLength: 6 }), fc.integer(), (candidate, values, seed) => {
      const domain = validDomain(candidate);
      if (domain === undefined) return;
      const ours = CheckDomainSchema.parse(candidate);
      const random = seededRandom(seed);
      const members = [...boundaries(domain)].slice(0, 32).concat(Array.from({ length: 4 }, () => sample(domain, random)));
      for (const value of [...members, ...values]) expect(inCheckDomain(ours, value)).toBe(inDomain(domain, value));
    }), { numRuns: 300 });
  });

  it('Limits_OfAGeneratedDomain_AreInTheDomainAndCoveredByThemselves', () => {
    fc.assert(fc.property(candidateDomain, (candidate) => {
      if (validDomain(candidate) === undefined) return;
      const input = CheckDomainSchema.parse(candidate);
      const check: TestgenDecisionCheck = { kind: 'testgen', domain: { input, expected: { kind: 'boolean' } }, cases: [] };
      const limits = uncoveredCheckLimits(check);
      const top = limits.flatMap((limit) => limit.path === 'input' && 'value' in limit ? [limit.value] : []);
      for (const value of top) expect(inCheckDomain(input, value)).toBe(true);
      const covered = { ...check, cases: top.map((value) => ({ input: value, expected: true })) };
      expect(uncoveredCheckLimits(covered).filter((limit) => limit.path === 'input' && 'value' in limit)).toEqual([]);
    }), { numRuns: 300 });
  });

  it('Parity_GeneratedValues_HaveTheSameCanonicalJson', () => {
    fc.assert(fc.property(fc.jsonValue({ maxDepth: 4 }), (value) => {
      expect(canonicalCheckJson(value as CheckJsonValue)).toBe(canonicalJson(value as JsonValue));
    }), { numRuns: 400 });
  });

  it('Parity_ValidDomainType_IsTheSameShape', () => {
    const domain: Domain = { kind: 'record', fields: { a: { kind: 'array', element: { kind: 'enum', values: ['x'] }, minLength: 0, maxLength: 1 } } };
    const copy: CheckDomain = domain;
    expect(CheckDomainSchema.parse(copy)).toEqual(domainSchema.parse(domain));
  });
});
