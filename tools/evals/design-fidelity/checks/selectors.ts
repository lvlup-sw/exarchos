/**
 * The selectors that static style resolution reads, in a stylesheet and in a check.
 *
 * It reads a type, `*`, a class, an id and an attribute test, alone or in a compound.
 * It reads the four combinators and a comma list. It reads the structural classes
 * `:root`, `:first-child`, `:last-child`, `:only-child`, `:nth-child()`, `:first-of-type`,
 * `:last-of-type` and `:empty`. It reads `:not()`, `:is()` and `:where()` with a selector
 * list, and the state classes of `STATE_CLASSES`.
 *
 * A selector with a pseudo-element styles no element, so it matches none. Each other
 * selector is not read, and the caller names it as skipped.
 */
import type { StyleState } from '../schema.js';
import { splitTopLevel } from './css.js';
import type { DomElement } from './html.js';

/** The state of each state class. A state class holds for each element when the check asks for that state. */
const STATE_CLASSES: Readonly<Record<string, StyleState>> = {
  hover: 'hover',
  focus: 'focus',
  'focus-visible': 'focus',
  'focus-within': 'focus',
  active: 'active',
};

/** The structural classes with no argument. */
const STRUCTURAL_CLASSES: readonly string[] = ['root', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'empty'];

/** The classes that take a selector list. */
const LIST_CLASSES: readonly string[] = ['not', 'is', 'where'];

/** The pseudo-elements that CSS also takes with one colon. */
const LEGACY_PSEUDO_ELEMENTS: readonly string[] = ['before', 'after', 'first-line', 'first-letter'];

/** A combinator between two compound selectors. */
type Combinator = 'descendant' | 'child' | 'next' | 'later';

/** The mark of each combinator that is not the descendant one. */
const COMBINATOR_MARKS: Readonly<Record<string, Combinator>> = { '>': 'child', '+': 'next', '~': 'later' };

/** One attribute test. `operator` is null for a test of presence. */
interface AttributeTest {
  readonly name: string;
  readonly operator: string | null;
  readonly value: string;
}

/** One pseudo-class of a compound. `list` holds the selectors of `:not()`, `:is()` and `:where()`. `nth` holds `an+b`. */
interface PseudoClass {
  readonly name: string;
  readonly list: readonly ComplexSelector[];
  readonly nth: readonly [number, number] | null;
}

/** One compound selector: the tests that one element must pass. */
interface Compound {
  readonly tag: string | null;
  readonly ids: readonly string[];
  readonly classes: readonly string[];
  readonly attributes: readonly AttributeTest[];
  readonly pseudos: readonly PseudoClass[];
}

/** One complex selector. `combinators[n]` joins `compounds[n]` and `compounds[n + 1]`. */
export interface ComplexSelector {
  readonly compounds: readonly Compound[];
  readonly combinators: readonly Combinator[];
  /** The specificity: ids, then classes with attributes and pseudo-classes, then types. */
  readonly specificity: readonly [number, number, number];
  /** True when the selector names a pseudo-element. It then matches no element. */
  readonly pseudoElement: boolean;
}

/** The pattern of a class, an id or an attribute test at the start of a text. */
const SIMPLE_PATTERN =
  /^(?:\.(-?[_a-zA-Z][\w-]*)|#(-?[_a-zA-Z][\w-]*)|\[\s*([_a-zA-Z][\w-]*)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]"']+))\s*(?:[iIsS]\s*)?)?\])/;

/** The pattern of a pseudo-class name or a pseudo-element name at the start of a text. */
const PSEUDO_PATTERN = /^(::?)([a-zA-Z-]+)/;

/** Returns the index of the bracket that closes the round bracket at `open`, or -1. */
function closingBracket(text: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < text.length; index += 1) {
    const character = text[index] ?? '';
    if (quote !== null) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** Reads `an+b`, `odd`, `even` or a number. A text of another form gives null. */
function parseNth(text: string): [number, number] | null {
  const value = text.replace(/\s+/g, '').toLowerCase();
  if (value === 'odd') return [2, 1];
  if (value === 'even') return [2, 0];
  if (/^[-+]?\d+$/.test(value)) return [0, Number(value)];
  const match = /^([-+]?\d*)n([-+]\d+)?$/.exec(value);
  if (match === null) return null;
  const step = match[1] === '' || match[1] === '+' ? 1 : match[1] === '-' ? -1 : Number(match[1]);
  return [step, match[2] === undefined ? 0 : Number(match[2])];
}

/** The result of one pseudo at the start of a text: the class, a pseudo-element mark, and the text after it. */
type PseudoRead = { readonly pseudo: PseudoClass | null; readonly element: boolean; readonly rest: string };

/** Reads one pseudo-class or pseudo-element at the start of a text. A form that the reader does not know gives null. */
function readPseudo(text: string): PseudoRead | null {
  const match = PSEUDO_PATTERN.exec(text);
  if (match === null) return null;
  const name = (match[2] ?? '').toLowerCase();
  let rest = text.slice(match[0].length);
  let argument: string | null = null;
  if (rest.startsWith('(')) {
    const close = closingBracket(rest, 0);
    if (close === -1) return null;
    argument = rest.slice(1, close);
    rest = rest.slice(close + 1);
  }
  if (match[1] === '::' || LEGACY_PSEUDO_ELEMENTS.includes(name)) return { pseudo: null, element: true, rest };
  if (argument === null) {
    const known = STRUCTURAL_CLASSES.includes(name) || STATE_CLASSES[name] !== undefined;
    return known ? { pseudo: { name, list: [], nth: null }, element: false, rest } : null;
  }
  if (name === 'nth-child') {
    const nth = parseNth(argument);
    return nth === null ? null : { pseudo: { name, list: [], nth }, element: false, rest };
  }
  if (!LIST_CLASSES.includes(name)) return null;
  const list = parseSelectorList(argument);
  if (list === null || list.some((selector) => selector.pseudoElement)) return null;
  return { pseudo: { name, list, nth: null }, element: false, rest };
}

/** Reads one compound selector. A text that the reader does not know gives null. */
function parseCompound(text: string): { compound: Compound; pseudoElement: boolean } | null {
  let rest = text;
  let tag: string | null = null;
  const type = /^(?:\*|[a-zA-Z][\w-]*)/.exec(rest);
  if (type !== null) {
    tag = type[0] === '*' ? null : type[0].toLowerCase();
    rest = rest.slice(type[0].length);
  }
  const ids: string[] = [];
  const classes: string[] = [];
  const attributes: AttributeTest[] = [];
  const pseudos: PseudoClass[] = [];
  let pseudoElement = false;
  while (rest !== '') {
    const match = SIMPLE_PATTERN.exec(rest);
    if (match !== null) {
      if (match[1] !== undefined) classes.push(match[1]);
      else if (match[2] !== undefined) ids.push(match[2]);
      else if (match[3] !== undefined) {
        attributes.push({ name: match[3].toLowerCase(), operator: match[4] ?? null, value: match[5] ?? match[6] ?? match[7] ?? '' });
      }
      rest = rest.slice(match[0].length);
      continue;
    }
    const read = readPseudo(rest);
    if (read === null) return null;
    if (read.pseudo !== null) pseudos.push(read.pseudo);
    pseudoElement ||= read.element;
    rest = read.rest;
  }
  if (type === null && ids.length + classes.length + attributes.length + pseudos.length === 0 && !pseudoElement) return null;
  return { compound: { tag, ids, classes, attributes, pseudos }, pseudoElement };
}

/** Splits a complex selector into compound texts and combinator marks. A mark inside a bracket or a string stays. */
function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;
  for (const character of text) {
    const mark = quote === null && depth === 0 && (COMBINATOR_MARKS[character] !== undefined || /\s/.test(character));
    if (quote !== null) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '[' || character === '(') {
      depth += 1;
    } else if (character === ']' || character === ')') {
      depth = Math.max(0, depth - 1);
    }
    if (!mark) {
      current += character;
      continue;
    }
    if (current !== '') tokens.push(current);
    if (COMBINATOR_MARKS[character] !== undefined) tokens.push(character);
    current = '';
  }
  if (current !== '') tokens.push(current);
  return tokens;
}

/** Returns the compound texts of a complex selector and the combinator between each two. A broken text gives null. */
function splitComplex(text: string): { parts: string[]; combinators: Combinator[] } | null {
  const parts: string[] = [];
  const combinators: Combinator[] = [];
  let pending: Combinator | null = null;
  for (const token of tokenize(text)) {
    const mark = COMBINATOR_MARKS[token];
    if (mark !== undefined) {
      if (parts.length === 0 || pending !== null) return null;
      pending = mark;
      continue;
    }
    if (parts.length > 0) combinators.push(pending ?? 'descendant');
    parts.push(token);
    pending = null;
  }
  return pending === null && parts.length > 0 ? { parts, combinators } : null;
}

/** Returns the highest specificity of a selector list, or zero for an empty list. */
function highest(list: readonly ComplexSelector[]): readonly [number, number, number] {
  return list.map((selector) => selector.specificity).reduce((best, next) => (compareSpecificity(next, best) > 0 ? next : best), [0, 0, 0]);
}

/** Reads one complex selector. A text that the reader does not know gives null. */
function parseComplex(text: string): ComplexSelector | null {
  const split = splitComplex(text);
  if (split === null) return null;
  const compounds: Compound[] = [];
  let pseudoElement = false;
  for (const [index, part] of split.parts.entries()) {
    const read = parseCompound(part);
    if (read === null || (read.pseudoElement && index < split.parts.length - 1)) return null;
    compounds.push(read.compound);
    pseudoElement ||= read.pseudoElement;
  }
  const specificity: [number, number, number] = [0, 0, 0];
  for (const compound of compounds) {
    specificity[0] += compound.ids.length;
    specificity[1] += compound.classes.length + compound.attributes.length;
    specificity[2] += compound.tag === null ? 0 : 1;
    for (const pseudo of compound.pseudos) {
      if (pseudo.name === 'where') continue;
      if (pseudo.name !== 'not' && pseudo.name !== 'is') specificity[1] += 1;
      const inner = highest(pseudo.list);
      specificity[0] += inner[0];
      specificity[1] += inner[1];
      specificity[2] += inner[2];
    }
  }
  return { compounds, combinators: split.combinators, specificity, pseudoElement };
}

/** Reads a comma list of selectors. A list with one selector that the reader does not know gives null. */
export function parseSelectorList(text: string): ComplexSelector[] | null {
  const selectors: ComplexSelector[] = [];
  const parts = splitTopLevel(text, 'comma');
  if (parts.length === 0) return null;
  for (const part of parts) {
    const selector = parseComplex(part);
    if (selector === null) return null;
    selectors.push(selector);
  }
  return selectors;
}

/** Tells if one attribute test holds for a value of the attribute. */
function attributeHolds(test: AttributeTest, actual: string): boolean {
  if (test.operator === null) return true;
  if (test.operator === '=') return actual === test.value;
  if (test.value === '') return false;
  if (test.operator === '~=') return actual.split(/\s+/).includes(test.value);
  if (test.operator === '|=') return actual === test.value || actual.startsWith(`${test.value}-`);
  if (test.operator === '^=') return actual.startsWith(test.value);
  if (test.operator === '$=') return actual.endsWith(test.value);
  return actual.includes(test.value);
}

/** Tells if one pseudo-class holds for an element. A state class holds for each element in that state only. */
function pseudoHolds(pseudo: PseudoClass, element: DomElement, state: StyleState): boolean {
  const siblings = element.parent?.children ?? [element];
  const sameType = siblings.filter((sibling) => sibling.tag === element.tag);
  if (pseudo.name === 'root') return element.parent === null;
  if (pseudo.name === 'first-child') return element.parent !== null && siblings[0] === element;
  if (pseudo.name === 'last-child') return element.parent !== null && siblings.at(-1) === element;
  if (pseudo.name === 'only-child') return element.parent !== null && siblings.length === 1;
  if (pseudo.name === 'first-of-type') return element.parent !== null && sameType[0] === element;
  if (pseudo.name === 'last-of-type') return element.parent !== null && sameType.at(-1) === element;
  if (pseudo.name === 'empty') return element.children.length === 0 && element.text === '';
  if (pseudo.name === 'nth-child' && pseudo.nth !== null) {
    const [step, offset] = pseudo.nth;
    const position = siblings.indexOf(element) + 1 - offset;
    return element.parent !== null && (step === 0 ? position === 0 : position % step === 0 && position / step >= 0);
  }
  if (pseudo.name === 'not') return !pseudo.list.some((selector) => selectorMatches(selector, element, state));
  if (pseudo.name === 'is' || pseudo.name === 'where') return pseudo.list.some((selector) => selectorMatches(selector, element, state));
  return STATE_CLASSES[pseudo.name] === state;
}

/** Tells if an element passes each test of one compound selector. */
function compoundMatches(compound: Compound, element: DomElement, state: StyleState): boolean {
  if (compound.tag !== null && compound.tag !== element.tag) return false;
  if (!compound.ids.every((id) => element.attributes['id'] === id)) return false;
  const classes = (element.attributes['class'] ?? '').split(/\s+/);
  if (!compound.classes.every((name) => classes.includes(name))) return false;
  for (const attribute of compound.attributes) {
    const actual = element.attributes[attribute.name];
    if (actual === undefined || !attributeHolds(attribute, actual)) return false;
  }
  return compound.pseudos.every((pseudo) => pseudoHolds(pseudo, element, state));
}

/** Returns the elements that one combinator can join to an element, nearest first. */
function candidatesOf(combinator: Combinator | undefined, element: DomElement): DomElement[] {
  if (combinator === 'child') return element.parent === null ? [] : [element.parent];
  if (combinator === 'next' || combinator === 'later') {
    const siblings = element.parent?.children ?? [];
    const before = siblings.slice(0, Math.max(0, siblings.indexOf(element))).reverse();
    return combinator === 'next' ? before.slice(0, 1) : before;
  }
  const ancestors: DomElement[] = [];
  for (let ancestor = element.parent; ancestor !== null; ancestor = ancestor.parent) ancestors.push(ancestor);
  return ancestors;
}

/** Tells if an element matches the compounds of a selector up to one index, from right to left. */
function matchesUpTo(selector: ComplexSelector, index: number, element: DomElement, state: StyleState): boolean {
  const compound = selector.compounds[index];
  if (compound === undefined || !compoundMatches(compound, element, state)) return false;
  if (index === 0) return true;
  return candidatesOf(selector.combinators[index - 1], element).some((candidate) => matchesUpTo(selector, index - 1, candidate, state));
}

/** Tells if an element matches one complex selector in one interaction state. A selector with a pseudo-element matches none. */
export function selectorMatches(selector: ComplexSelector, element: DomElement, state: StyleState): boolean {
  return !selector.pseudoElement && matchesUpTo(selector, selector.compounds.length - 1, element, state);
}

/** Compares two specificities. A positive result means that the left one is higher. */
export function compareSpecificity(left: readonly [number, number, number], right: readonly [number, number, number]): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}
