/**
 * The Remit evaluator for an ActionGuaranteeV1.
 * It reads a flat fact record. A missing fact does not admit the predicate.
 * A link, a relation or a custom predicate stays unresolved.
 */

import type { ActionGuaranteeV1, ActionLiteralV1, ActionPredicateV1 } from '@lvlup-sw/strategos-contracts';

/** The result of one predicate. `unresolved` admits nothing. */
export type GuaranteeOutcome = 'true' | 'false' | 'unresolved';

/** A fact value that a property comparison can read. */
export type FactValue = string | number | boolean | null;

/** A value that the evaluator only reads: each object member and each array is read-only. */
type ReadonlyDeep<T> = T extends readonly (infer E)[] ? readonly ReadonlyDeep<E>[] : T extends object ? { readonly [K in keyof T]: ReadonlyDeep<T[K]> } : T;

/** A predicate that the evaluator reads. A frozen table of the contract gives its guards in this form. */
export type ReadonlyActionPredicate = ReadonlyDeep<ActionPredicateV1>;

/** True when the outcome admits the next stage. */
export function guaranteeHolds(guarantee: ActionGuaranteeV1, facts: Readonly<Record<string, FactValue>>): boolean {
  return evaluatePredicate(guarantee.predicate, facts) === 'true';
}

/** Evaluates one predicate against the fact record. */
export function evaluatePredicate(
  predicate: ReadonlyActionPredicate,
  facts: Readonly<Record<string, FactValue>>,
): GuaranteeOutcome {
  switch (predicate.kind) {
    case 'true':
      return 'true';
    case 'false':
      return 'false';
    case 'not': {
      const inner = evaluatePredicate(predicate.predicate, facts);
      if (inner === 'unresolved') return 'unresolved';
      return inner === 'true' ? 'false' : 'true';
    }
    case 'all':
      return conjoin(predicate.predicates.map((item) => evaluatePredicate(item, facts)));
    case 'any':
      return disjoin(predicate.predicates.map((item) => evaluatePredicate(item, facts)));
    case 'property-comparison':
      return compareProperty(predicate.property.name, predicate.operator, predicate.value, facts);
    case 'link-exists':
    case 'relation-holds':
    case 'custom':
      return 'unresolved';
    default:
      return 'unresolved';
  }
}

/** The conjunction of outcomes. One false result wins. */
function conjoin(outcomes: readonly GuaranteeOutcome[]): GuaranteeOutcome {
  if (outcomes.some((outcome) => outcome === 'false')) return 'false';
  if (outcomes.some((outcome) => outcome === 'unresolved')) return 'unresolved';
  return 'true';
}

/** The disjunction of outcomes. One true result wins. */
function disjoin(outcomes: readonly GuaranteeOutcome[]): GuaranteeOutcome {
  if (outcomes.some((outcome) => outcome === 'true')) return 'true';
  if (outcomes.some((outcome) => outcome === 'unresolved')) return 'unresolved';
  return 'false';
}

/** Compares one fact with a literal. A missing fact does not admit. */
function compareProperty(
  name: string,
  operator: string,
  literal: ActionLiteralV1,
  facts: Readonly<Record<string, FactValue>>,
): GuaranteeOutcome {
  const raw = Object.hasOwn(facts, name) ? facts[name] : undefined;
  if (raw === undefined) return 'unresolved';
  if (literal.kind === 'null') {
    const isNull = raw === null;
    return operator === 'equal' ? (isNull ? 'true' : 'false') : operator === 'not-equal' ? (isNull ? 'false' : 'true') : 'unresolved';
  }
  const expected = literalValue(literal);
  if (expected === undefined || raw === null || typeof raw !== typeof expected) return 'unresolved';
  return compare(raw, operator, expected) ? 'true' : 'false';
}

/** The scalar of a non-null literal, or `undefined` when the literal has no comparable value. */
function literalValue(literal: Exclude<ActionLiteralV1, { kind: 'null' }>): string | number | boolean | undefined {
  switch (literal.kind) {
    case 'boolean':
      return literal.value;
    case 'string':
    case 'symbol':
      return literal.value;
    case 'integer':
    case 'decimal': {
      const parsed = Number(literal.value);
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    case 'enum':
      return literal.memberName;
    default:
      return undefined;
  }
}

/** Applies one comparison operator. */
function compare(left: string | number | boolean, operator: string, right: string | number | boolean): boolean {
  switch (operator) {
    case 'equal':
      return left === right;
    case 'not-equal':
      return left !== right;
    case 'less-than':
      return typeof left === 'number' && typeof right === 'number' && left < right;
    case 'less-than-or-equal':
      return typeof left === 'number' && typeof right === 'number' && left <= right;
    case 'greater-than':
      return typeof left === 'number' && typeof right === 'number' && left > right;
    case 'greater-than-or-equal':
      return typeof left === 'number' && typeof right === 'number' && left >= right;
    default:
      return false;
  }
}
