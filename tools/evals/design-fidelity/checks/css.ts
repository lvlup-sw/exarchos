/**
 * A small CSS reader for static style resolution.
 *
 * It reads style rules, declarations, nested rules and `@media` blocks. It reads no other
 * at-rule. Each construct that it skips is listed with the properties that it can set, so
 * the resolution can tell which values it did not decide.
 */

/** One declaration of a rule or of a `style` attribute. */
export interface CssDeclaration {
  /** The property name. It is in lower case, but a custom property keeps its case. */
  readonly property: string;
  readonly value: string;
  readonly important: boolean;
}

/** One style rule, with the prelude of each `@media` block around it. */
export interface CssRule {
  readonly selector: string;
  readonly declarations: readonly CssDeclaration[];
  readonly media: readonly string[];
}

/** One construct that the reader skipped, with each property that it can set. `*` stands for each property. */
export interface SkippedConstruct {
  readonly name: string;
  readonly properties: readonly string[];
}

/** The rules of one stylesheet in source order, and each construct that was skipped. */
export interface ParsedSheet {
  readonly rules: CssRule[];
  readonly skipped: SkippedConstruct[];
}

/** The at-rules that set no property of an element. A skipped one leaves each resolved value decided. */
const INERT_AT_RULES: readonly string[] = ['charset', 'namespace', 'font-face', 'keyframes', 'page', 'property', 'counter-style', 'font-feature-values'];

/** Returns a CSS text with each comment removed. A comment mark inside a string stays. */
function stripComments(text: string): string {
  let result = '';
  let quote: string | null = null;
  let index = 0;
  while (index < text.length) {
    const character = text[index] ?? '';
    if (quote !== null) {
      result += character;
      if (character === '\\') {
        result += text[index + 1] ?? '';
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      index += 1;
    } else if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2);
      index = end === -1 ? text.length : end + 2;
      result += ' ';
    } else {
      if (character === '"' || character === "'") quote = character;
      result += character;
      index += 1;
    }
  }
  return result;
}

/**
 * Returns the index of the first character of a set that is outside each string, each
 * round bracket and each square bracket. With `braces`, a curly block is skipped too.
 */
function findTopLevel(text: string, start: number, targets: string, braces: boolean): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index] ?? '';
    if (quote !== null) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (depth === 0 && targets.includes(character)) {
      return index;
    } else if (character === '(' || character === '[' || (braces && character === '{')) {
      depth += 1;
    } else if (character === ')' || character === ']' || (braces && character === '}')) {
      depth = Math.max(0, depth - 1);
    }
  }
  return -1;
}

/** Returns a text with each run of white space as one space, trimmed. */
function squeeze(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Reads one declaration text. A text with no colon or no value gives null. */
function readDeclaration(text: string): CssDeclaration | null {
  const colon = text.indexOf(':');
  if (colon === -1) return null;
  const name = text.slice(0, colon).trim();
  const raw = text.slice(colon + 1).trim();
  const important = /!\s*important$/i.test(raw);
  const value = squeeze(important ? raw.replace(/!\s*important$/i, '') : raw);
  if (name === '' || value === '' || /\s/.test(name)) return null;
  return { property: name.startsWith('--') ? name : name.toLowerCase(), value, important };
}

/** One item of a block: a declaration text, or a nested block with its prelude and its body. */
type BlockItem = { readonly kind: 'declaration'; readonly text: string } | { readonly kind: 'block'; readonly prelude: string; readonly body: string };

/** Splits the text of a block into declaration texts and nested blocks, in source order. */
function blockItems(source: string): BlockItem[] {
  const items: BlockItem[] = [];
  let index = 0;
  while (index < source.length) {
    const stop = findTopLevel(source, index, ';{}', false);
    if (stop !== -1 && source[stop] === '{') {
      const close = findTopLevel(source, stop + 1, '}', true);
      items.push({ kind: 'block', prelude: squeeze(source.slice(index, stop)), body: source.slice(stop + 1, close === -1 ? source.length : close) });
      index = close === -1 ? source.length : close + 1;
      continue;
    }
    const text = source.slice(index, stop === -1 ? source.length : stop);
    if (text.trim() !== '') items.push({ kind: 'declaration', text });
    index = stop === -1 ? source.length : stop + 1;
  }
  return items;
}

/** Returns the property of each declaration inside a block and inside each block below it, each name one time. */
function propertiesIn(body: string): string[] {
  const names = new Set<string>();
  for (const item of blockItems(body)) {
    if (item.kind === 'block') for (const name of propertiesIn(item.body)) names.add(name);
    else {
      const declaration = readDeclaration(item.text);
      if (declaration !== null) names.add(declaration.property);
    }
  }
  return [...names];
}

/** Returns each declaration of a stylesheet with the prelude of its block, also inside a block that the reader skips. */
export function allDeclarations(text: string): { selector: string; declaration: CssDeclaration }[] {
  const found: { selector: string; declaration: CssDeclaration }[] = [];
  const walk = (body: string, selector: string): void => {
    for (const item of blockItems(body)) {
      if (item.kind === 'block') walk(item.body, item.prelude);
      else {
        const declaration = readDeclaration(item.text);
        if (declaration !== null && selector !== '') found.push({ selector, declaration });
      }
    }
  };
  walk(stripComments(text), '');
  return found;
}

/** Returns the skipped construct of one at-rule. An at-rule of `INERT_AT_RULES` sets no property of an element. */
function skippedAtRule(prelude: string, body: string | null): SkippedConstruct {
  const name = /^@([a-zA-Z-]+)/.exec(prelude)?.[1]?.toLowerCase() ?? '';
  if (INERT_AT_RULES.includes(name)) return { name: prelude, properties: [] };
  if (body === null) return { name: prelude, properties: name === 'import' ? ['*'] : [] };
  return { name: prelude, properties: propertiesIn(body) };
}

/** Reads the declarations of a `style` attribute. A nested rule is skipped and named. */
export function parseDeclarations(text: string, skipped: SkippedConstruct[] = []): CssDeclaration[] {
  const declarations: CssDeclaration[] = [];
  for (const item of blockItems(stripComments(text))) {
    if (item.kind === 'block') {
      skipped.push({ name: `nested rule ${item.prelude}`, properties: propertiesIn(item.body) });
      continue;
    }
    const declaration = readDeclaration(item.text);
    if (declaration !== null) declarations.push(declaration);
  }
  return declarations;
}

/** Returns the selector of a nested rule in the flat form. `&` and a relative selector read the parent through `:is()`. */
function nestedSelector(parent: string, nested: string): string {
  return splitTopLevel(nested, 'comma')
    .map((part) => (part.includes('&') ? part.split('&').join(`:is(${parent})`) : `:is(${parent}) ${part}`))
    .join(', ');
}

/**
 * Reads the body of one style rule into a sheet. The declarations before a nested block
 * become one rule, so the source order stays. A nested `@media` block keeps the selector.
 */
function readStyleRule(selector: string, body: string, media: readonly string[], sheet: ParsedSheet): void {
  let declarations: CssDeclaration[] = [];
  const flush = (): void => {
    if (declarations.length > 0) sheet.rules.push({ selector, declarations, media });
    declarations = [];
  };
  for (const item of blockItems(body)) {
    if (item.kind === 'declaration') {
      const declaration = readDeclaration(item.text);
      if (declaration !== null) declarations.push(declaration);
      continue;
    }
    flush();
    if (/^@media\b/i.test(item.prelude)) readStyleRule(selector, item.body, [...media, squeeze(item.prelude.slice('@media'.length))], sheet);
    else if (item.prelude.startsWith('@')) sheet.skipped.push(skippedAtRule(item.prelude, item.body));
    else if (item.prelude !== '') readStyleRule(nestedSelector(selector, item.prelude), item.body, media, sheet);
  }
  flush();
}

/** Reads the rules of one block of a stylesheet into a sheet. `media` holds the preludes of the blocks around it. */
function readRules(source: string, media: readonly string[], sheet: ParsedSheet): void {
  let index = 0;
  while (index < source.length) {
    const stop = findTopLevel(source, index, ';{}', false);
    if (stop === -1) return;
    const prelude = squeeze(source.slice(index, stop));
    if (source[stop] !== '{') {
      if (prelude.startsWith('@')) sheet.skipped.push(skippedAtRule(prelude, null));
      index = stop + 1;
      continue;
    }
    const close = findTopLevel(source, stop + 1, '}', true);
    const body = source.slice(stop + 1, close === -1 ? source.length : close);
    index = close === -1 ? source.length : close + 1;
    if (/^@media\b/i.test(prelude)) readRules(body, [...media, squeeze(prelude.slice('@media'.length))], sheet);
    else if (prelude.startsWith('@')) sheet.skipped.push(skippedAtRule(prelude, body));
    else if (prelude !== '') readStyleRule(prelude, body, media, sheet);
  }
}

/** Reads one stylesheet. */
export function parseStylesheet(text: string): ParsedSheet {
  const sheet: ParsedSheet = { rules: [], skipped: [] };
  readRules(stripComments(text), [], sheet);
  return sheet;
}

/** Returns a media length in `px`. `em` and `rem` are 16px in a media query. A text of another form gives null. */
function mediaLength(text: string): number | null {
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))(px|em|rem)?$/.exec(text.trim());
  if (match === null || (match[2] === undefined && Number(match[1]) !== 0)) return null;
  return Number(match[1]) * (match[2] === 'px' || match[2] === undefined ? 1 : 16);
}

/** Tells if two numbers are in the relation of one comparison mark. */
function compares(left: number, mark: string, right: number): boolean {
  if (mark === '<') return left < right;
  if (mark === '<=') return left <= right;
  if (mark === '>') return left > right;
  if (mark === '>=') return left >= right;
  return left === right;
}

/** Tells if one width feature in round brackets holds at a viewport width. A feature that is not read gives null. */
function widthFeatureHolds(term: string, viewportWidth: number): boolean | null {
  const inner = /^\(\s*(.*?)\s*\)$/.exec(term)?.[1];
  if (inner === undefined) return null;
  const named = /^(min-|max-)?width\s*:\s*(\S+)$/.exec(inner);
  if (named !== null) {
    const limit = mediaLength(named[2] ?? '');
    if (limit === null) return null;
    return compares(viewportWidth, named[1] === 'min-' ? '>=' : named[1] === 'max-' ? '<=' : '=', limit);
  }
  const parts = inner.split(/\s*(<=|>=|<|>|=)\s*/);
  const at = parts.indexOf('width');
  if (at === -1 || (parts.length !== 3 && parts.length !== 5) || at % 2 !== 0) return null;
  let holds = true;
  for (let index = 1; index < parts.length; index += 2) {
    const left = parts[index - 1] === 'width' ? viewportWidth : mediaLength(parts[index - 1] ?? '');
    const right = parts[index + 1] === 'width' ? viewportWidth : mediaLength(parts[index + 1] ?? '');
    if (left === null || right === null) return null;
    holds &&= compares(left, parts[index] ?? '', right);
  }
  return parts.length === 5 && at !== 2 ? null : holds;
}

/** Tells if one media query with no comma applies at a viewport width. A query that is not read gives null. */
function queryApplies(query: string, viewportWidth: number): boolean | null {
  const negated = /^not\s+/.test(query);
  let applies = true;
  for (const part of query.replace(/^(?:not|only)\s+/, '').split(/\s+and\s+/)) {
    const term = part.trim();
    if (term === 'screen' || term === 'all') continue;
    if (term === 'print' || term === 'speech') {
      applies = false;
      continue;
    }
    const holds = widthFeatureHolds(term, viewportWidth);
    if (holds === null) return null;
    applies &&= holds;
  }
  return negated ? !applies : applies;
}

/**
 * Tells if a `@media` prelude applies at a viewport width on a screen. It reads a media type,
 * `only`, `not`, and the width features in the colon form and in the range form, joined by
 * `and`. A comma list applies when one query applies. Each other prelude gives null.
 */
export function mediaApplies(prelude: string, viewportWidth: number): boolean | null {
  const results = splitTopLevel(prelude.toLowerCase(), 'comma').map((query) => queryApplies(query.trim(), viewportWidth));
  if (results.length === 0) return null;
  if (results.includes(true)) return true;
  return results.includes(null) ? null : false;
}

/** Splits a value at each space or each comma that is outside a string and outside each bracket. */
export function splitTopLevel(value: string, separator: 'space' | 'comma'): string[] {
  const parts: string[] = [];
  const targets = separator === 'space' ? ' \t\n' : ',';
  let index = 0;
  while (index <= value.length) {
    const stop = findTopLevel(value, index, targets, false);
    const part = value.slice(index, stop === -1 ? value.length : stop).trim();
    if (part !== '') parts.push(part);
    if (stop === -1) break;
    index = stop + 1;
  }
  return parts;
}
