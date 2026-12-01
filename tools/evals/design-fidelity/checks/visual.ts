/**
 * The predicates of the three visual check kinds.
 *
 * Each predicate reads a recorded render observation: the elements that a selector
 * matched, with their resolved styles and tokens. A record of another render target,
 * viewport width or state gives `error`. A record with no entry for a selector of the
 * check gives `error` too. A value that a skipped construct can set gives `error`:
 * the predicate decides only on a value that static resolution decided.
 */
import type { ElementSnapshot, StyleExpect, StyleGuard, StyleOperand, StyleValue } from '../schema.js';
import { fail, pass, undecided, worst } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { UNSET, isOpaqueValue, normaliseExpected, parsePx } from './values.js';

/** The visual check kinds. */
type VisualCheck = CheckOf<'dom-structure'> | CheckOf<'style-token'> | CheckOf<'style-relation'>;

/** The style of a property that a snapshot does not list. */
const NOT_LISTED: StyleValue = { value: UNSET, tokens: [], undecided: [] };

/** Returns an `error` decision when the record does not belong to the check, and null otherwise. */
function mismatch(check: VisualCheck, observed: ObservationOf<'render'>): Decision | null {
  if (observed.render !== check.render) return undecided(`the observation holds the render target ${observed.render}, not ${check.render}`);
  if (observed.viewportWidth !== check.viewportWidth) return undecided(`the observation is at ${observed.viewportWidth}px, not at ${check.viewportWidth}px`);
  if (observed.state !== check.state) return undecided(`the observation is in the state ${observed.state}, not ${check.state}`);
  return null;
}

/** Returns the style of one property of a snapshot. A property that is not listed is `unset`. */
function styleOf(snapshot: ElementSnapshot, property: string): StyleValue {
  return snapshot.styles[property] ?? NOT_LISTED;
}

/**
 * Compares two values: equal texts, or two `px` lengths inside a tolerance. `error` when
 * one side is a `px` length and the other side is set and is not a `px` length.
 */
function compareValues(left: string, right: string, tolerance: number): Decision {
  if (left === right) return pass();
  const leftPx = parsePx(left);
  const rightPx = parsePx(right);
  if (leftPx !== null && rightPx !== null) {
    return Math.abs(leftPx - rightPx) <= tolerance + 1e-9 ? pass() : fail(`${left} differs from ${right} by more than ${tolerance}px`);
  }
  if ((leftPx === null) === (rightPx === null) || left === UNSET || right === UNSET) return fail(`${left} is not ${right}`);
  return undecided(`cannot compare ${left} with ${right} as lengths`);
}

/** Decides a `dom-structure` check on one recorded render. */
export function decideDomStructure(check: CheckOf<'dom-structure'>, observed: ObservationOf<'render'>): Decision {
  const wrong = mismatch(check, observed);
  if (wrong !== null) return wrong;
  const matches = observed.selections[check.select];
  if (matches === undefined) return undecided(`the observation holds no selection for ${check.select}`);
  if (matches.length < check.count.min) return fail(`${check.select} matches ${matches.length} elements, expected ${check.count.min} or more`);
  if (check.count.max !== undefined && matches.length > check.count.max) {
    return fail(`${check.select} matches ${matches.length} elements, expected ${check.count.max} at most`);
  }
  for (const match of matches) {
    if (check.tag !== undefined && match.tag !== check.tag.toLowerCase()) return fail(`${check.select} is a ${match.tag} element, expected ${check.tag}`);
    for (const [name, expected] of Object.entries(check.attributes)) {
      const actual = match.attributes[name];
      if (actual === undefined) return fail(`${check.select} has no attribute ${name}`);
      if (expected !== true && actual !== expected) return fail(`the attribute ${name} of ${check.select} is "${actual}", expected "${expected}"`);
    }
    if (check.text?.equals !== undefined && match.text !== check.text.equals) return fail(`the text of ${check.select} is "${match.text}", expected "${check.text.equals}"`);
    if (check.text?.includes !== undefined && !match.text.includes(check.text.includes)) return fail(`the text of ${check.select} does not include "${check.text.includes}"`);
  }
  return pass();
}

/** Returns an `error` decision when a skipped construct can set the value, and null otherwise. */
function unread(style: StyleValue, where: string): Decision | null {
  if (style.undecided.length === 0) return null;
  return undecided(`${where} is not decided: ${style.undecided.join(', ')} can set it`);
}

/** Compares a resolved value with an expected value. A value with a function that was not computed gives `error`. */
function matchesExpected(property: string, actual: string, expected: string, tolerance: number, where: string): Decision {
  const wanted = normaliseExpected(property, expected);
  if (actual === wanted) return pass();
  if (isOpaqueValue(actual)) return undecided(`${where} is ${actual}, which static resolution does not compute`);
  if (parsePx(wanted) === null) return fail(`${where} is ${actual}, expected ${wanted}`);
  const compared = compareValues(actual, wanted, tolerance);
  return compared.status === 'pass' ? compared : { status: compared.status, message: `${where}: ${compared.message}` };
}

/** Decides one expectation on one resolved style. */
function decideExpect(expect: StyleExpect, property: string, style: StyleValue, where: string): Decision {
  const open = unread(style, where);
  if (open !== null) return open;
  if (expect.is === 'token') {
    if (!style.tokens.includes(expect.token)) {
      const through = style.tokens.length === 0 ? 'no token' : style.tokens.join(', ');
      return fail(`${where} is ${style.value} and came through ${through}, expected ${expect.token}`);
    }
    return expect.value === undefined ? pass() : matchesExpected(property, style.value, expect.value, 0, where);
  }
  if (expect.is === 'value') return matchesExpected(property, style.value, expect.value, expect.tolerance, where);
  if (expect.is === 'one-of') {
    const wanted = expect.values.map((value) => normaliseExpected(property, value));
    if (wanted.includes(style.value)) return pass();
    if (isOpaqueValue(style.value)) return undecided(`${where} is ${style.value}, which static resolution does not compute`);
    return fail(`${where} is ${style.value}, expected one of ${wanted.join(', ')}`);
  }
  const banned = normaliseExpected(property, expect.value);
  if (isOpaqueValue(style.value)) return undecided(`${where} is ${style.value}, which static resolution does not compute`);
  return style.value === banned ? fail(`${where} is ${banned}`) : pass();
}

/** One construct that a `style-token` check can read: the check itself or one of its alternatives. */
interface Candidate {
  readonly select: string;
  readonly property: string;
  readonly expect: StyleExpect;
  readonly when: StyleGuard | undefined;
}

/** Tells if a candidate applies: its guard holds on each match, or with no guard one match sets the property. */
function applies(candidate: Candidate, matches: readonly ElementSnapshot[]): boolean {
  if (matches.length === 0) return false;
  const { when } = candidate;
  if (when === undefined) {
    return matches.some((match) => {
      const style = styleOf(match, candidate.property);
      return style.value !== UNSET || style.undecided.length > 0;
    });
  }
  const wanted = when.oneOf.map((value) => normaliseExpected(when.property, value));
  return matches.every((match) => wanted.includes(styleOf(match, when.property).value));
}

/**
 * Decides a `style-token` check on one recorded render. The check reads the first construct
 * that applies: itself, then each alternative in order. One element or more matches, and each
 * match passes. When the check has a guard and no construct applies, the result is `error`.
 */
export function decideStyleToken(check: CheckOf<'style-token'>, observed: ObservationOf<'render'>): Decision {
  const wrong = mismatch(check, observed);
  if (wrong !== null) return wrong;
  const primary: Candidate = { select: check.select, property: check.property, expect: check.expect, when: check.when };
  const candidates: Candidate[] = [primary, ...check.alternatives.map((entry) => ({ ...entry, expect: entry.expect ?? check.expect, when: entry.when }))];
  for (const candidate of candidates) {
    if (observed.selections[candidate.select] === undefined) return undecided(`the observation holds no selection for ${candidate.select}`);
  }
  const chosen = candidates.find((candidate) => applies(candidate, observed.selections[candidate.select] ?? []));
  if (chosen === undefined && check.when !== undefined) {
    return undecided(`no construct of the check applies: ${check.when.property} of ${check.select} is not ${check.when.oneOf.join(' or ')}`);
  }
  const used = chosen ?? primary;
  const matches = observed.selections[used.select] ?? [];
  if (matches.length === 0) return fail(`${used.select} matches no element`);
  const where = `${used.property} of ${used.select}`;
  const guards = used.when === undefined ? [] : matches.map((match) => unread(styleOf(match, used.when?.property ?? ''), `${used.when?.property ?? ''} of ${used.select}`));
  const open = guards.find((decision) => decision !== null);
  if (open !== undefined && open !== null) return open;
  return worst(matches.map((match) => decideExpect(used.expect, used.property, styleOf(match, used.property), where)));
}

/** Returns the first match of a selector, or the decision that its absence gives. */
function firstMatch(observed: ObservationOf<'render'>, selector: string): ElementSnapshot | Decision {
  const matches = observed.selections[selector];
  if (matches === undefined) return undecided(`the observation holds no selection for ${selector}`);
  return matches[0] ?? fail(`${selector} matches no element`);
}

/** Tells if a value is a decision and not a snapshot. */
function isDecision(value: ElementSnapshot | Decision): value is Decision {
  return 'status' in value;
}

/**
 * Reads the style of each operand. An operand whose value is `unset` reads the first
 * alternative whose value is set. The second part holds the decision of each operand that has no element.
 */
function readOperands(observed: ObservationOf<'render'>, operands: readonly StyleOperand[]): [StyleValue[], Decision[]] {
  const styles: StyleValue[] = [];
  const problems: Decision[] = [];
  for (const operand of operands) {
    const match = firstMatch(observed, operand.select);
    if (isDecision(match)) {
      problems.push(match);
      continue;
    }
    let style = styleOf(match, operand.property);
    for (const alternative of style.value === UNSET && style.undecided.length === 0 ? operand.alternatives : []) {
      const other = observed.selections[alternative.select]?.[0];
      const otherStyle = other === undefined ? NOT_LISTED : styleOf(other, alternative.property);
      if (otherStyle.value === UNSET && otherStyle.undecided.length === 0) continue;
      style = otherStyle;
      break;
    }
    const open = unread(style, `${operand.property} of ${operand.select}`);
    if (open !== null) problems.push(open);
    styles.push(style);
  }
  return [styles, problems];
}

/**
 * Decides an `order` relation. It reads the matches that are shown. Each selector needs the
 * same number of them. The first matches rise in the listed sequence, then the second ones,
 * and one group ends before the next one starts. `error` when CSS can move a match.
 */
function decideOrder(selectors: readonly string[], observed: ObservationOf<'render'>): Decision {
  const groups: ElementSnapshot[][] = [];
  for (const selector of selectors) {
    const matches = observed.selections[selector];
    if (matches === undefined) return undecided(`the observation holds no selection for ${selector}`);
    const shown = matches.filter((match) => !match.hidden);
    if (shown.length === 0) return fail(`${selector} matches no element that is shown`);
    groups.push(shown);
  }
  const moved = selectors.filter((_, index) => (groups[index] ?? []).some((match) => match.reordered));
  if (moved.length > 0) return undecided(`CSS can move ${moved.join(', ')} out of document order`);
  const size = groups[0]?.length ?? 0;
  const uneven = selectors.filter((_, index) => groups[index]?.length !== size);
  if (uneven.length > 0) return undecided(`the selectors match different numbers of elements: ${selectors.map((selector, index) => `${selector} ${String(groups[index]?.length ?? 0)}`).join(', ')}`);
  let last = -1;
  for (let row = 0; row < size; row += 1) {
    for (const [index, selector] of selectors.entries()) {
      const order = groups[index]?.[row]?.order ?? 0;
      if (order <= last) return fail(`${selector} does not come after ${selectors[index - 1] ?? selectors.at(-1) ?? ''}`);
      last = order;
    }
  }
  return pass();
}

/** Decides a `style-relation` check on one recorded render. */
export function decideStyleRelation(check: CheckOf<'style-relation'>, observed: ObservationOf<'render'>): Decision {
  const wrong = mismatch(check, observed);
  if (wrong !== null) return wrong;
  const { relation } = check;
  if (relation.type === 'order') return decideOrder(relation.selectors, observed);
  if (relation.type === 'equal') {
    const [styles, problems] = readOperands(observed, relation.operands);
    if (problems.length > 0) return worst(problems);
    const pairs: Decision[] = [];
    for (let left = 0; left < styles.length; left += 1) {
      for (let right = left + 1; right < styles.length; right += 1) {
        pairs.push(compareValues(styles[left]?.value ?? UNSET, styles[right]?.value ?? UNSET, relation.tolerance));
      }
    }
    if (relation.compare === 'value') return worst(pairs);
    const shared = (styles[0]?.tokens ?? []).filter((token) => styles.every((style) => style.tokens.includes(token)));
    return shared.length > 0 ? worst(pairs) : fail('the operands share no token');
  }
  const [styles, problems] = readOperands(observed, [relation.numerator, relation.denominator]);
  if (problems.length > 0) return worst(problems);
  const [numerator = NOT_LISTED, denominator = NOT_LISTED] = styles;
  if (numerator.value === UNSET || denominator.value === UNSET) return fail('an operand of the ratio is unset');
  const top = parsePx(numerator.value);
  const bottom = parsePx(denominator.value);
  if (top === null || bottom === null) return undecided(`cannot read ${numerator.value} and ${denominator.value} as lengths`);
  if (bottom === 0) return fail('the denominator of the ratio is 0px');
  const ratio = top / bottom;
  return Math.abs(ratio - relation.expect) <= relation.tolerance + 1e-9
    ? pass()
    : fail(`the ratio is ${Math.round(ratio * 10_000) / 10_000}, expected ${relation.expect} inside ${relation.tolerance}`);
}
