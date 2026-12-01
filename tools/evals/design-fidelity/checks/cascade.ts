/**
 * Static style resolution: the cascade, inheritance, `var()` and shorthands.
 *
 * The resolver decides which declaration wins for one property of one element. It does
 * not decide geometry. It applies no user-agent stylesheet, so a property with no
 * declaration and no inherited value is `unset`. The `tokens` of a value are the custom
 * properties that the value came through, first the one that the declaration names.
 *
 * A shorthand that omits a part of a border gives that part its initial value. Each
 * construct that the resolver does not read is named in `unsupported`. A value that such
 * a construct can set carries the name in `undecided`, so a predicate does not decide on it.
 *
 * A logical property is read as its physical property in a horizontal, left-to-right
 * layout. With another `direction` or `writing-mode`, the value is not decided.
 */
import type { StyleState, StyleValue } from '../schema.js';
import { mediaApplies, parseDeclarations, parseStylesheet, splitTopLevel } from './css.js';
import type { CssDeclaration, SheetSource, SkippedConstruct } from './css.js';
import type { DomDocument, DomElement } from './html.js';
import { compareSpecificity, parseSelectorList, selectorMatches } from './selectors.js';
import { DEFAULT_ROOT_FONT_SIZE, UNSET, normaliseValue, parsePx, toHexColour } from './values.js';

/** The four sides of a box, in the order of a shorthand. */
const SIDES: readonly string[] = ['top', 'right', 'bottom', 'left'];

/** The four corners of a box, in the order of `border-radius`. */
const CORNERS: readonly string[] = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

/** The three parts of a border, with the initial value of each. */
const BORDER_PARTS: Readonly<Record<string, string>> = { width: 'medium', style: 'none', color: 'currentcolor' };

/** The keywords of a border style. */
const BORDER_STYLES: readonly string[] = ['none', 'hidden', 'dotted', 'dashed', 'solid', 'double', 'groove', 'ridge', 'inset', 'outset'];

/**
 * The shorthands that the resolver does not expand, each with the pattern of the longhands
 * that it sets. A declaration of one is skipped and named. `all` sets each property.
 */
const SKIPPED_SHORTHANDS: Readonly<Record<string, RegExp>> = {
  all: /^[a-z]/,
  font: /^(?:font-.+|line-height)$/,
  flex: /^flex-(?:grow|shrink|basis)$/,
  'flex-flow': /^flex-(?:direction|wrap)$/,
  grid: /^grid-.+$/,
  'grid-template': /^grid-template-.+$/,
  'place-items': /^(?:align|justify)-items$/,
  'place-content': /^(?:align|justify)-content$/,
  'place-self': /^(?:align|justify)-self$/,
  inset: /^(?:top|right|bottom|left)$/,
  outline: /^outline-.+$/,
  overflow: /^overflow-.+$/,
  transition: /^transition-.+$/,
  animation: /^animation-.+$/,
  'list-style': /^list-style-.+$/,
  'text-decoration': /^text-decoration-.+$/,
  columns: /^column-(?:width|count)$/,
  'border-image': /^border-image-.+$/,
  'border-block': /^border-(?:top|bottom)-.+$/,
  'border-block-width': /^border-(?:top|bottom)-width$/,
  'border-block-style': /^border-(?:top|bottom)-style$/,
  'border-block-color': /^border-(?:top|bottom)-color$/,
  'border-block-start': /^border-top-.+$/,
  'border-block-end': /^border-bottom-.+$/,
  'border-inline': /^border-(?:left|right)-.+$/,
  'border-inline-width': /^border-(?:left|right)-width$/,
  'border-inline-style': /^border-(?:left|right)-style$/,
  'border-inline-color': /^border-(?:left|right)-color$/,
  'border-inline-start': /^border-(?:left|right)-.+$/,
  'border-inline-end': /^border-(?:left|right)-.+$/,
  mask: /^mask-.+$/,
};

/** The physical property of each logical property that the resolver reads, in a horizontal, left-to-right layout. */
const PHYSICAL: Readonly<Record<string, string>> = {
  'inline-size': 'width',
  'block-size': 'height',
  'min-inline-size': 'min-width',
  'max-inline-size': 'max-width',
  'margin-block-start': 'margin-top',
  'margin-block-end': 'margin-bottom',
  'margin-inline-start': 'margin-left',
  'margin-inline-end': 'margin-right',
  'padding-block-start': 'padding-top',
  'padding-block-end': 'padding-bottom',
  'padding-inline-start': 'padding-left',
  'padding-inline-end': 'padding-right',
  'border-block-start-width': 'border-top-width',
  'border-block-start-style': 'border-top-style',
  'border-block-start-color': 'border-top-color',
  'border-block-end-width': 'border-bottom-width',
  'border-block-end-style': 'border-bottom-style',
  'border-block-end-color': 'border-bottom-color',
  'border-inline-start-width': 'border-left-width',
  'border-inline-start-style': 'border-left-style',
  'border-inline-start-color': 'border-left-color',
  'border-inline-end-width': 'border-right-width',
  'border-inline-end-style': 'border-right-style',
  'border-inline-end-color': 'border-right-color',
};

/** The logical shorthands of two values, each with its two physical longhands in the order of the values. */
const LOGICAL_PAIRS: Readonly<Record<string, readonly string[]>> = {
  'margin-block': ['margin-top', 'margin-bottom'],
  'margin-inline': ['margin-left', 'margin-right'],
  'padding-block': ['padding-top', 'padding-bottom'],
  'padding-inline': ['padding-left', 'padding-right'],
};

/** The properties that can place an element out of document order when one is set on the element. */
const PLACEMENT_PROPERTIES: readonly string[] = ['float', 'grid-row', 'grid-column', 'grid-area', 'grid-row-start', 'grid-column-start'];

/** The properties that an element takes from its parent when it declares none. Each custom property is one too. */
const INHERITED = /^(?:color|font-.+|line-height|letter-spacing|text-align|text-transform|visibility|cursor|direction|writing-mode|--.+)$/;

/** The value of a property that nothing sets. */
const UNSET_VALUE: StyleValue = { value: UNSET, tokens: [], undecided: [] };

/** One declaration that applies to one element, with its place in the cascade. */
interface Applied {
  readonly property: string;
  readonly value: string;
  readonly important: boolean;
  readonly inline: boolean;
  readonly specificity: readonly [number, number, number];
  readonly position: number;
  /** True when the declaration named a logical property of the inline axis or of the block axis. */
  readonly logical: boolean;
}

/** One skipped construct that can set properties of one element, or of each element when `element` is null. */
interface Skip {
  readonly element: DomElement | null;
  readonly name: string;
  readonly covers: (property: string) => boolean;
}

/** A text after `var()` replacement, with the custom properties that it came through. */
interface Substituted {
  readonly text: string;
  readonly tokens: readonly string[];
}

/** What the resolver reads. `sheets` holds the stylesheets in the order of their sources, each with the loader of its imports. */
export interface ResolverInput {
  readonly document: DomDocument;
  readonly sheets: readonly SheetSource[];
  readonly viewportWidth: number;
  readonly state: StyleState;
}

/** Returns the longhands that one shorthand sets, or null for a property that is no expanded shorthand. */
function longhandsOf(property: string): readonly string[] | null {
  if (property === 'margin' || property === 'padding') return SIDES.map((side) => `${property}-${side}`);
  if (property === 'gap') return ['row-gap', 'column-gap'];
  const pair = LOGICAL_PAIRS[property];
  if (pair !== undefined) return pair;
  if (property === 'border-radius') return CORNERS.map((corner) => `border-${corner}-radius`);
  if (property === 'background') return ['background-color'];
  if (property === 'border') return SIDES.flatMap((side) => Object.keys(BORDER_PARTS).map((part) => `border-${side}-${part}`));
  const part = /^border-(width|style|color)$/.exec(property)?.[1];
  if (part !== undefined) return SIDES.map((side) => `border-${side}-${part}`);
  const side = /^border-(top|right|bottom|left)$/.exec(property)?.[1];
  if (side !== undefined) return Object.keys(BORDER_PARTS).map((name) => `border-${side}-${name}`);
  return null;
}

/** Tells which properties one declared property can set: itself, its longhands and its physical form. */
function coverageOf(declared: string): (property: string) => boolean {
  if (declared === '*') return () => true;
  const pattern = SKIPPED_SHORTHANDS[declared];
  const longhands = longhandsOf(declared) ?? [];
  const physical = PHYSICAL[declared];
  return (property) => property === declared || property === physical || longhands.includes(property) || (pattern?.test(property) ?? false);
}

/** Returns the index of the value that one side or corner takes from a list of one to four values. */
function boxIndex(position: number, count: number): number {
  if (position === 0 || count === 1) return 0;
  if (position === 1) return 1;
  if (position === 2) return count > 2 ? 2 : 0;
  return count > 3 ? 3 : 1;
}

/** Tells which part of a border one value is. */
function borderPartOf(text: string): string {
  const value = text.toLowerCase();
  if (BORDER_STYLES.includes(value)) return 'style';
  if (/^(?:thin|medium|thick)$/.test(value) || /^[-+]?(?:\d|\.\d)/.test(value) || value.startsWith('calc(')) return 'width';
  return 'color';
}

/** Compares two applied declarations. A positive result means that the left one wins. */
function compareApplied(left: Applied, right: Applied): number {
  return (
    Number(left.important) - Number(right.important) ||
    Number(left.inline) - Number(right.inline) ||
    compareSpecificity(left.specificity, right.specificity) ||
    left.position - right.position
  );
}

/** Resolves the styles of one document at one viewport width and in one interaction state. */
export class StyleResolver {
  /** Each construct that the resolver skipped, in the order in which it met them. */
  readonly unsupported: string[] = [];

  readonly #document: DomDocument;
  readonly #state: StyleState;
  readonly #applied = new Map<DomElement, Applied[]>();
  readonly #skips: Skip[] = [];
  readonly #skippedFlow = new Map<DomElement, string[]>();
  readonly #computed = new Map<DomElement, Map<string, StyleValue>>();
  readonly #custom = new Map<DomElement, Map<string, Substituted | null>>();
  readonly #resolving = new Set<string>();
  #position = 0;

  constructor(input: ResolverInput) {
    this.#document = input.document;
    this.#state = input.state;
    for (const sheet of input.sheets) this.#readSheet(sheet, input.viewportWidth);
    for (const element of input.document.elements) {
      const inline = element.attributes['style'];
      if (inline === undefined) continue;
      const skipped: SkippedConstruct[] = [];
      for (const declaration of parseDeclarations(inline, skipped)) this.#apply(element, declaration, true, [0, 0, 0]);
      for (const construct of skipped) this.#skip(construct.name, construct.properties, element);
    }
  }

  /** Returns each element that a selector list matches, in document order. A selector that is not read gives null. */
  select(selector: string): DomElement[] | null {
    const list = parseSelectorList(selector);
    if (list === null) return null;
    return this.#document.elements.filter((element) => list.some((entry) => selectorMatches(entry, element, this.#state)));
  }

  /**
   * Returns the resolved value of one longhand or one custom property of an element. `undecided`
   * names each skipped construct that can set the property, or a token of its chain, on the element.
   */
  style(element: DomElement, property: string): StyleValue {
    let values = this.#computed.get(element);
    if (values === undefined) {
      values = new Map();
      this.#computed.set(element, values);
    }
    let value = values.get(property);
    if (value === undefined) {
      const computed = this.#compute(element, property);
      const reasons = new Set(computed.undecided);
      for (const name of [property, ...computed.tokens]) {
        for (const skip of this.#skips) {
          if ((skip.element === null || skip.element === element || name.startsWith('--')) && skip.covers(name)) reasons.add(skip.name);
        }
      }
      value = { ...computed, undecided: [...reasons] };
      values.set(property, value);
    }
    return value;
  }

  /**
   * Tells if CSS can move an element out of document order. One cause is its own `order`,
   * `float`, `position` or grid placement. The other is a parent with a reversed direction,
   * a reversed wrap, a right-to-left direction or named grid areas. A cause that is not
   * decided counts too.
   */
  reordered(element: DomElement): boolean {
    const set = (target: DomElement, property: string): boolean => {
      const style = this.style(target, property);
      return style.undecided.length > 0 || style.value !== UNSET;
    };
    const order = this.style(element, 'order');
    if (order.undecided.length > 0 || (order.value !== UNSET && order.value !== '0')) return true;
    const position = this.style(element, 'position');
    if (position.undecided.length > 0 || !['unset', 'static', 'relative'].includes(position.value)) return true;
    if (PLACEMENT_PROPERTIES.some((property) => set(element, property) && this.style(element, property).value !== 'none')) return true;
    const parent = element.parent;
    if (parent === null) return false;
    const direction = this.style(parent, 'flex-direction');
    if (direction.undecided.length > 0 || direction.value.endsWith('-reverse')) return true;
    const wrap = this.style(parent, 'flex-wrap');
    if (wrap.undecided.length > 0 || wrap.value === 'wrap-reverse') return true;
    if (!this.#horizontalLtr(parent)) return true;
    if (set(parent, 'grid-template-areas') || set(parent, 'grid-auto-flow')) return true;
    return (this.#skippedFlow.get(parent) ?? []).some((value) => value.includes('reverse'));
  }

  /** Tells if an element is not shown: it or an ancestor has the `hidden` attribute or `display: none`, or it has no visibility. */
  hidden(element: DomElement): boolean {
    const visibility = this.style(element, 'visibility').value;
    if (visibility === 'hidden' || visibility === 'collapse') return true;
    for (let current: DomElement | null = element; current !== null; current = current.parent) {
      if (current.attributes['hidden'] !== undefined || this.style(current, 'display').value === 'none') return true;
    }
    return false;
  }

  /** Tells if an element has the horizontal, left-to-right layout that the logical properties are read in. */
  #horizontalLtr(element: DomElement): boolean {
    const direction = this.style(element, 'direction');
    const mode = this.style(element, 'writing-mode');
    if (direction.undecided.length + mode.undecided.length > 0) return false;
    return ['unset', 'ltr'].includes(direction.value) && ['unset', 'horizontal-tb'].includes(mode.value);
  }

  /** Records one skipped construct one time, with the properties that it can set on one element or on each element. */
  #skip(name: string, properties: readonly string[] = [], element: DomElement | null = null): void {
    if (!this.unsupported.includes(name)) this.unsupported.push(name);
    for (const property of properties) this.#skips.push({ element, name, covers: coverageOf(property) });
  }

  /** Reads one stylesheet with its imports and applies each rule to the elements that it matches. */
  #readSheet(source: SheetSource, viewportWidth: number): void {
    const sheet = parseStylesheet(source.css, source.load);
    for (const construct of sheet.skipped) this.#skip(construct.name, construct.properties);
    for (const rule of sheet.rules) {
      const declared = rule.declarations.map((declaration) => declaration.property);
      const selectors = parseSelectorList(rule.selector);
      const media = rule.media.map((prelude) => ({ prelude, applies: mediaApplies(prelude, viewportWidth) }));
      if (media.some((entry) => entry.applies === false)) {
        this.#position += rule.declarations.length;
        continue;
      }
      if (selectors === null) {
        this.#skip(`selector ${rule.selector}`, declared);
        this.#position += rule.declarations.length;
        continue;
      }
      const unread = media.filter((entry) => entry.applies === null).map((entry) => `@media ${entry.prelude}`);
      if (unread.length > 0) {
        for (const element of this.#document.elements) {
          if (!selectors.some((selector) => selectorMatches(selector, element, this.#state))) continue;
          for (const name of unread) this.#skip(name, declared, element);
        }
        for (const name of unread) this.#skip(name);
        this.#position += rule.declarations.length;
        continue;
      }
      const start = this.#position;
      for (const element of this.#document.elements) {
        const matching = selectors.filter((selector) => selectorMatches(selector, element, this.#state));
        if (matching.length === 0) continue;
        const specificity = matching.map((selector) => selector.specificity).reduce((best, next) => (compareSpecificity(next, best) > 0 ? next : best));
        this.#position = start;
        for (const declaration of rule.declarations) this.#apply(element, declaration, false, specificity);
      }
      this.#position = start + rule.declarations.length;
    }
  }

  /** Adds one declaration to the cascade of one element. A shorthand that is not expanded is skipped and named. */
  #apply(element: DomElement, declaration: CssDeclaration, inline: boolean, specificity: readonly [number, number, number]): void {
    this.#position += 1;
    if (SKIPPED_SHORTHANDS[declaration.property] !== undefined) {
      this.#skip(`shorthand ${declaration.property}`, [declaration.property], element);
      if (declaration.property === 'flex-flow') {
        this.#skippedFlow.set(element, [...(this.#skippedFlow.get(element) ?? []), declaration.value.toLowerCase()]);
      }
      return;
    }
    const physical = PHYSICAL[declaration.property];
    const logical = physical !== undefined || LOGICAL_PAIRS[declaration.property] !== undefined;
    const list = this.#applied.get(element) ?? [];
    list.push({ ...declaration, property: physical ?? declaration.property, inline, specificity, position: this.#position, logical });
    this.#applied.set(element, list);
  }

  /** Returns the declaration that wins for one longhand or one custom property of an element. */
  #winner(element: DomElement, property: string): Applied | null {
    let best: Applied | null = null;
    for (const candidate of this.#applied.get(element) ?? []) {
      const covers = candidate.property === property || (longhandsOf(candidate.property)?.includes(property) ?? false);
      if (covers && (best === null || compareApplied(candidate, best) > 0)) best = candidate;
    }
    return best;
  }

  /** Returns the value of a property when the element itself gives none: the value of the parent, or `unset`. */
  #fallback(element: DomElement, property: string): StyleValue {
    return INHERITED.test(property) && element.parent !== null ? this.style(element.parent, property) : UNSET_VALUE;
  }

  /** Computes the resolved value of one property of an element. */
  #compute(element: DomElement, property: string): StyleValue {
    if (property.startsWith('--')) {
      const custom = this.#customOf(element, property);
      return custom === null ? UNSET_VALUE : this.#finish(element, property, custom);
    }
    const winner = this.#winner(element, property);
    if (winner === null) return this.#fallback(element, property);
    const resolved = winner.property === property ? this.#substitute(element, winner.value) : this.#expand(element, winner, property);
    if (resolved === null) return this.#fallback(element, property);
    if (resolved.text.trim().toLowerCase() === 'inherit') {
      return element.parent === null ? UNSET_VALUE : this.style(element.parent, property);
    }
    const finished = this.#finish(element, property, resolved);
    if (!winner.logical || this.#horizontalLtr(element)) return finished;
    return { ...finished, undecided: ['a logical property outside a horizontal, left-to-right layout'] };
  }

  /**
   * Returns the normal form of a substituted value, with its tokens listed one time each.
   * `em` reads the font size of the element, or of the parent for `font-size` itself.
   * `rem` reads the font size of `html` when that is in `px`, and 16 otherwise.
   */
  #finish(element: DomElement, property: string, resolved: Substituted): StyleValue {
    const root = this.#document.elements[0];
    const ownSize = property === 'font-size';
    const rootSize = ownSize && element === root ? null : root === undefined ? null : parsePx(this.style(root, 'font-size').value);
    const emSource = ownSize ? element.parent : element;
    const emPx = emSource === null ? DEFAULT_ROOT_FONT_SIZE : parsePx(this.style(emSource, 'font-size').value);
    const context = { emPx, remPx: rootSize ?? DEFAULT_ROOT_FONT_SIZE };
    return { value: normaliseValue(property, resolved.text, context), tokens: [...new Set(resolved.tokens)], undecided: [] };
  }

  /**
   * Returns the text of a custom property of an element before the normal form, or null
   * when nothing sets it. A property that depends on itself counts as not set.
   */
  #customOf(element: DomElement, name: string): Substituted | null {
    let values = this.#custom.get(element);
    if (values === undefined) {
      values = new Map();
      this.#custom.set(element, values);
    }
    const known = values.get(name);
    if (known !== undefined) return known;
    const key = `${element.order}:${name}`;
    if (this.#resolving.has(key)) return null;
    this.#resolving.add(key);
    const winner = this.#winner(element, name);
    const own = winner === null ? null : this.#substitute(element, winner.value);
    this.#resolving.delete(key);
    const result = own ?? (element.parent === null ? null : this.#customOf(element.parent, name));
    values.set(name, result);
    return result;
  }

  /** Replaces each `var()` of a value. A custom property that is not set and has no fallback gives null. */
  #substitute(element: DomElement, value: string): Substituted | null {
    let text = '';
    const tokens: string[] = [];
    let index = 0;
    while (index < value.length) {
      const start = value.indexOf('var(', index);
      if (start === -1) break;
      let depth = 1;
      let end = start + 4;
      while (end < value.length && depth > 0) {
        if (value[end] === '(') depth += 1;
        if (value[end] === ')') depth -= 1;
        end += 1;
      }
      const [name = '', ...fallback] = splitTopLevel(value.slice(start + 4, end - 1), 'comma');
      const custom = this.#customOf(element, name.trim());
      const replacement = custom ?? (fallback.length === 0 ? null : this.#substitute(element, fallback.join(', ')));
      if (replacement === null) return null;
      text += value.slice(index, start) + replacement.text;
      if (custom !== null) tokens.push(name.trim());
      tokens.push(...replacement.tokens);
      index = end;
    }
    return { text: text + value.slice(index), tokens };
  }

  /** Returns the part of a shorthand declaration that one longhand takes. A form that is not read gives null. */
  #expand(element: DomElement, shorthand: Applied, longhand: string): Substituted | null {
    const parts: Substituted[] = [];
    for (const component of splitTopLevel(shorthand.value, 'space')) {
      const resolved = this.#substitute(element, component);
      if (resolved === null) return null;
      for (const text of splitTopLevel(resolved.text, 'space')) parts.push({ text, tokens: resolved.tokens });
    }
    const longhands = longhandsOf(shorthand.property) ?? [];
    const position = longhands.indexOf(longhand);
    if (shorthand.property === 'background') {
      const only = parts[0];
      const isColour = only !== undefined && (toHexColour(only.text, true) !== null || only.text.toLowerCase() === 'currentcolor');
      if (parts.length === 1 && isColour) return only;
      this.#skip('background with more than one colour', ['background-color'], element);
      return null;
    }
    if (shorthand.property === 'border' || /^border-(?:top|right|bottom|left)$/.test(shorthand.property)) {
      const part = longhand.split('-').at(-1) ?? '';
      return parts.find((entry) => borderPartOf(entry.text) === part) ?? { text: BORDER_PARTS[part] ?? UNSET, tokens: [] };
    }
    if (shorthand.property === 'border-radius' && parts.some((entry) => entry.text.includes('/'))) {
      this.#skip('border-radius with two radii', [shorthand.property], element);
      return null;
    }
    const limit = longhands.length === 2 ? 2 : 4;
    if (parts.length === 0 || parts.length > limit) {
      this.#skip(`${shorthand.property} with ${parts.length} values`, [shorthand.property], element);
      return null;
    }
    return parts[limit === 2 ? Math.min(position, parts.length - 1) : boxIndex(position, parts.length)] ?? null;
  }
}
