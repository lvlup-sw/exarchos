/**
 * The check of a decision in a typed plan.
 * A `testgen` check holds an input domain, an expected domain and a table of cases. A `test` check holds the path of a test file.
 *
 * The domain grammar is the grammar of the testgen domains. The workflow layer does not import testgen, so this file holds a copy.
 * A test compares the copy with testgen on a corpus of domains and values.
 * The limits of the input domain that the table does not cover are named, and prepare reports them.
 * The testgen request of a check holds the table only. It holds no generation and no reduction, because these change the expected values.
 */
import { z } from 'zod';

/** A JSON value, as a case of a table holds it. */
export type CheckJsonValue = null | boolean | number | string | readonly CheckJsonValue[] | { readonly [key: string]: CheckJsonValue };

/** One domain of the testgen grammar. */
export type CheckDomain =
  | { readonly kind: 'boolean' }
  | { readonly kind: 'integer'; readonly min: string; readonly max: string }
  | { readonly kind: 'number'; readonly min: number; readonly max: number }
  | { readonly kind: 'string'; readonly alphabet: string; readonly minLength: number; readonly maxLength: number }
  | { readonly kind: 'enum'; readonly values: readonly string[] }
  | { readonly kind: 'nullable'; readonly value: CheckDomain }
  | { readonly kind: 'array'; readonly element: CheckDomain; readonly minLength: number; readonly maxLength: number }
  | { readonly kind: 'record'; readonly fields: Readonly<Record<string, CheckDomain>> };

const decimalInteger = z.string().max(128).regex(/^(?:0|-?[1-9][0-9]*)(?![\s\S])/);
const length = z.number().int().min(0).max(64);

/** The form of one domain. The bounds and the uniqueness rules are in {@link checkDomainProblem}. */
export const CheckDomainSchema: z.ZodType<CheckDomain> = z.lazy(() => z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('boolean') }),
  z.strictObject({ kind: z.literal('integer'), min: decimalInteger, max: decimalInteger }),
  z.strictObject({ kind: z.literal('number'), min: z.number(), max: z.number() }),
  z.strictObject({ kind: z.literal('string'), alphabet: z.string().min(1).max(256), minLength: length, maxLength: length }),
  z.strictObject({ kind: z.literal('enum'), values: z.array(z.string().max(256)).min(1).max(64) }),
  z.strictObject({ kind: z.literal('nullable'), value: CheckDomainSchema }),
  z.strictObject({ kind: z.literal('array'), element: CheckDomainSchema, minLength: length, maxLength: length }),
  z.strictObject({ kind: z.literal('record'), fields: z.record(z.string().min(1).max(100), CheckDomainSchema) }),
]));

/** The JSON value of one cell of a table. */
export const CheckJsonValueSchema: z.ZodType<CheckJsonValue> = z.json();

/** One row of the table of a `testgen` check: an input and its expected value. */
export const CheckCaseSchema = z.strictObject({ input: CheckJsonValueSchema, expected: CheckJsonValueSchema });

/** The most rows of one table. It is the case limit of a testgen request. */
export const CHECK_CASES_MAX = 256;

/** The domains of a `testgen` check: one for the input and one for the expected value. */
export const CheckDomainPairSchema = z.strictObject({ input: CheckDomainSchema, expected: CheckDomainSchema });

/** The form of a `testgen` check. {@link decisionCheckProblems} holds the rules over its values. */
export interface TestgenDecisionCheck {
  readonly kind: 'testgen';
  readonly domain: { readonly input: CheckDomain; readonly expected: CheckDomain };
  readonly cases: readonly { readonly input: CheckJsonValue; readonly expected: CheckJsonValue }[];
}

/** The form of a `test` check. */
export interface TestDecisionCheck {
  readonly kind: 'test';
  readonly path: string;
}

/** The check of one decision. */
export type DecisionCheck = TestgenDecisionCheck | TestDecisionCheck;

/** True when the text holds no lone surrogate. */
function isScalarText(value: string): boolean {
  return !/\p{Surrogate}/u.test(value);
}

/** The count of value nodes that the largest value of a domain holds. */
function valueSize(domain: CheckDomain): number {
  switch (domain.kind) {
    case 'array': return 1 + domain.maxLength * valueSize(domain.element);
    case 'record': return 1 + Object.values(domain.fields).reduce((sum, field) => sum + valueSize(field), 0);
    case 'nullable': return valueSize(domain.value);
    default: return 1;
  }
}

/** The first rule that a domain breaks, as testgen states it, or `undefined`. */
export function checkDomainProblem(domain: CheckDomain, depth = 0): string | undefined {
  if (valueSize(domain) > 4096) return 'A domain value exceeds the 4096-node budget.';
  if (depth > 6) return 'Domain nesting exceeds six levels.';
  switch (domain.kind) {
    case 'integer':
      return BigInt(domain.min) > BigInt(domain.max) ? 'Integer bounds are reversed.' : undefined;
    case 'number':
      return domain.min > domain.max ? 'Number bounds are reversed.' : undefined;
    case 'string':
      if (domain.minLength > domain.maxLength) return 'String length bounds are reversed.';
      if (!isScalarText(domain.alphabet)) return 'String alphabets require Unicode scalar values.';
      if (new Set(domain.alphabet).size !== [...domain.alphabet].length) return 'Alphabet characters must be unique.';
      return undefined;
    case 'enum':
      if (domain.values.some((value) => !isScalarText(value))) return 'Enum values require Unicode scalar values.';
      return new Set(domain.values).size !== domain.values.length ? 'Enum values must be unique.' : undefined;
    case 'nullable':
      return checkDomainProblem(domain.value, depth + 1);
    case 'array':
      if (domain.minLength > domain.maxLength) return 'Array length bounds are reversed.';
      return checkDomainProblem(domain.element, depth + 1);
    case 'record': {
      if (Object.keys(domain.fields).some((key) => !isScalarText(key))) return 'Record keys require Unicode scalar values.';
      const fields = Object.values(domain.fields);
      if (fields.length > 32) return 'Records support at most 32 fields.';
      return fields.map((field) => checkDomainProblem(field, depth + 1)).find(Boolean);
    }
    case 'boolean':
      return undefined;
  }
}

/** True when the value is an object that is not null and not an array. */
function isJsonRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** True when the value is in the domain, by the rule of testgen. */
export function inCheckDomain(domain: CheckDomain, value: unknown): boolean {
  switch (domain.kind) {
    case 'boolean': return typeof value === 'boolean';
    case 'integer': return typeof value === 'string' && decimalInteger.safeParse(value).success
      && BigInt(value) >= BigInt(domain.min) && BigInt(value) <= BigInt(domain.max);
    case 'number': return typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
      && value >= domain.min && value <= domain.max;
    case 'string': return typeof value === 'string' && [...value].length >= domain.minLength
      && [...value].length <= domain.maxLength && [...value].every((character) => [...domain.alphabet].includes(character));
    case 'enum': return typeof value === 'string' && domain.values.includes(value);
    case 'nullable': return value === null || inCheckDomain(domain.value, value);
    case 'array': return Array.isArray(value) && value.length >= domain.minLength && value.length <= domain.maxLength
      && Array.from(value).every((element) => inCheckDomain(domain.element, element));
    case 'record': return isJsonRecord(value)
      && Object.keys(value).length === Object.keys(domain.fields).length
      && Object.entries(domain.fields).every(([key, field]) => Object.hasOwn(value, key)
        && inCheckDomain(field, value[key]));
  }
}

/** The JSON text of a value with the keys of each object in code-unit order. It is the canonical form of testgen. */
export function canonicalCheckJson(value: CheckJsonValue): string {
  if (Array.isArray(value)) return `[${value.map(canonicalCheckJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalCheckJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The record domain of the testgen request: an `input` field and an `expected` field. */
export function checkRecordDomain(check: TestgenDecisionCheck): CheckDomain {
  return { kind: 'record', fields: { input: check.domain.input, expected: check.domain.expected } };
}

/**
 * Each rule that the values of a check break. A `test` check has no rule here.
 * A `testgen` check has valid domains and at least two rows. Each row is in the domains, and no two rows have the same input.
 * A decision that fixes one value has no rule over inputs, so it takes a `test` check or none.
 */
export function decisionCheckProblems(check: DecisionCheck): string[] {
  if (check.kind === 'test') return [];
  const domainProblem = checkDomainProblem(checkRecordDomain(check));
  if (domainProblem !== undefined) return [domainProblem];
  const problems: string[] = [];
  if (check.cases.length < 2) {
    problems.push('A testgen check needs at least two cases. A decision that fixes one value takes a test check or no check.');
  }
  const inputs = new Map<string, number>();
  check.cases.forEach((row, index) => {
    if (!inCheckDomain(check.domain.input, row.input)) problems.push(`Case ${index + 1}: the input is outside the input domain.`);
    if (!inCheckDomain(check.domain.expected, row.expected)) problems.push(`Case ${index + 1}: the expected value is outside the expected domain.`);
    const key = canonicalCheckJson(row.input);
    const first = inputs.get(key);
    if (first === undefined) inputs.set(key, index + 1);
    else problems.push(`Case ${index + 1} repeats the input of case ${first}.`);
  });
  return problems;
}

/**
 * One limit of the input domain of a check. A value limit holds the value, and a length limit holds the length.
 * The path names the place in the input: `input`, then `.key` or `["key"]` for a field, and `[]` for each element of an array.
 */
export type CheckLimit =
  | { readonly path: string; readonly value: CheckJsonValue }
  | { readonly path: string; readonly length: number };

/** The path of a field of a record. A key that is not a plain name is written as a JSON string in brackets. */
function fieldPath(path: string, key: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

/** The float next to a finite value, in the given direction. */
function adjacentNumber(value: number, up: boolean): number {
  if (value === 0) return up ? Number.MIN_VALUE : -Number.MIN_VALUE;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  const bits = view.getBigUint64(0);
  view.setBigUint64(0, (value > 0) === up ? bits + 1n : bits - 1n);
  return view.getFloat64(0);
}

/**
 * The value limits of a bound, by the rule of testgen for a bound.
 * They are the lowest value, the next, the value before the highest, and the highest. Each limit occurs once, in that order.
 */
function boundLimits(domain: Extract<CheckDomain, { kind: 'integer' | 'number' }>): CheckJsonValue[] {
  if (domain.kind === 'integer') {
    const min = BigInt(domain.min);
    const max = BigInt(domain.max);
    return [...new Set([min, min + 1n, max - 1n, max].filter((value) => value >= min && value <= max).map(String))];
  }
  const candidates = domain.min === domain.max ? [domain.min]
    : [domain.min, adjacentNumber(domain.min, true), adjacentNumber(domain.max, false), domain.max];
  return [...new Set(candidates.filter((value) => Number.isFinite(value) && value >= domain.min && value <= domain.max)
    .map((value) => value || 0))];
}

/** The value limits that no value at the path holds. */
function missingValues(limits: readonly CheckJsonValue[], path: string, values: readonly unknown[]): CheckLimit[] {
  const held = new Set(values.map((value) => JSON.stringify(value)));
  return limits.filter((limit) => !held.has(JSON.stringify(limit))).map((value) => ({ path, value }));
}

/** The length limits that no value at the path has. */
function missingLengths(minLength: number, maxLength: number, path: string, lengths: readonly number[]): CheckLimit[] {
  return [...new Set([minLength, maxLength])].filter((length) => !lengths.includes(length)).map((length) => ({ path, length }));
}

/**
 * The limits of a domain that no value at the path covers. An integer or a number bound has four value limits.
 * An enum, a boolean and the null of a nullable domain have a value limit for each member. A string or an array has its shortest and its longest length.
 */
function uncoveredLimits(domain: CheckDomain, path: string, values: readonly unknown[]): CheckLimit[] {
  switch (domain.kind) {
    case 'boolean': return missingValues([false, true], path, values);
    case 'integer':
    case 'number': return missingValues(boundLimits(domain), path, values);
    case 'enum': return missingValues(domain.values, path, values);
    case 'string': return missingLengths(domain.minLength, domain.maxLength, path,
      values.filter((value) => typeof value === 'string').map((value) => [...value].length));
    case 'nullable': return [
      ...missingValues([null], path, values),
      ...uncoveredLimits(domain.value, path, values),
    ].filter((limit, index, all) => all.findIndex((other) => JSON.stringify(other) === JSON.stringify(limit)) === index);
    case 'array': {
      const arrays: unknown[][] = values.filter((value): value is unknown[] => Array.isArray(value));
      const lengths = missingLengths(domain.minLength, domain.maxLength, path, arrays.map((value) => value.length));
      return domain.maxLength === 0 ? lengths : [...lengths, ...uncoveredLimits(domain.element, `${path}[]`, arrays.flat(1))];
    }
    case 'record': {
      const records = values.filter(isJsonRecord);
      return Object.entries(domain.fields).flatMap(([key, field]) => uncoveredLimits(field, fieldPath(path, key),
        records.filter((value) => Object.hasOwn(value, key)).map((value) => value[key])));
    }
  }
}

/**
 * Each limit of the input domain of a `testgen` check that no case of the table covers, in the order of the domain.
 * Prepare names these limits in its receipt. It does not refuse a table for them.
 */
export function uncoveredCheckLimits(check: TestgenDecisionCheck): CheckLimit[] {
  return uncoveredLimits(check.domain.input, 'input', check.cases.map((row) => row.input));
}

/**
 * The fields of the testgen request of a `testgen` check that the plan fixes.
 * The `propertyRef` is the reference of the decision. The worker adds the framework and the target.
 */
export function checkTestgenRequest(reference: string, check: TestgenDecisionCheck) {
  const assumptions: string[] = [];
  return {
    contractVersion: 2 as const,
    propertyRef: reference,
    assumptions,
    domain: checkRecordDomain(check),
    cases: check.cases.map((row): CheckJsonValue => ({ input: row.input, expected: row.expected })),
  };
}
