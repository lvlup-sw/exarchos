/**
 * A small CSS reader for static style resolution.
 *
 * It reads style rules, declarations, nested rules and `@media` blocks. It reads an `@import`
 * rule at the start of a stylesheet through a loader. The rules of the imported file apply at
 * the place of the rule, as in a browser. It reads no other at-rule. Each construct that it
 * skips is listed with the properties that it can set, so the resolution can tell which values
 * it did not decide.
 *
 * The reader decides only a text that each browser reads in one way. Three forms have more
 * readings: an escape outside a string, a string that a line end cuts, and a bracket that closes
 * no block. A text with one of them can set each property. A rule after a stray semicolon can
 * set the properties of its block.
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

/**
 * What one `@import` address gives. A sheet source is the text of the file. `absent` is a file
 * that the tree does not hold, so no rule comes from it. `unread` is an address that the
 * loader cannot follow, so the resolution does not decide.
 */
export type ImportTarget = SheetSource | 'absent' | 'unread';

/** Returns the stylesheet of one `@import` address of one stylesheet. The address is the text of the rule. */
export type ImportLoader = (address: string) => ImportTarget;

/** One stylesheet text with the loader of its `@import` rules. A relative address starts at the place of this stylesheet. */
export interface SheetSource {
  readonly css: string;
  readonly load: ImportLoader;
}

/** The number of `@import` rules that the reader follows for one stylesheet of a page, with each file below it. */
export const IMPORT_LIMIT = 64;

/** The state of one read: the sheet that it fills, and the count of the imports that it followed. */
interface Reading {
  readonly sheet: ParsedSheet;
  followed: number;
}

/** The loader of a stylesheet with no known place. It follows no address. */
const NO_IMPORTS: ImportLoader = () => 'unread';

/** The statement at-rules that can stand before an `@import` rule. */
const BEFORE_IMPORT: readonly string[] = ['charset', 'import', 'layer'];

/**
 * The form of an `@import` rule that the reader follows: a string or a `url()`, then an
 * optional media query list. An address with an escape is not read.
 */
const IMPORT_RULE = /^@import\s*(?:url\(\s*(?:"([^"\\]*)"|'([^'\\]*)'|([^"'()\s\\]+))\s*\)|"([^"\\]*)"|'([^'\\]*)')\s*(.*)$/is;

/** The at-rules that set no property of an element. A skipped one leaves each resolved value decided. */
const INERT_AT_RULES: readonly string[] = ['charset', 'namespace', 'font-face', 'keyframes', 'page', 'property', 'counter-style', 'font-feature-values'];

/** The mark that closes the block of each opening bracket. */
const CLOSERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

/** The start of an at-rule name: a letter, or a hyphen and a letter. */
const AT_NAME_START = /^-?[a-zA-Z]/;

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
 * Returns the reason why a text with no comment has more than one reading, or null. A browser
 * recovers from each of these forms with rules that this reader does not have. An escape can
 * spell a name that the reader looks for. A line end cuts a string short. A closing bracket
 * with no open block stays in the text of a rule. An `@` with no name starts no at-rule.
 */
function unsoundForm(text: string): string | null {
  const open: string[] = [];
  let quote: string | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? '';
    if (quote !== null) {
      if (character === '\n' || character === '\r' || character === '\f') return 'a string that a line end cuts';
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '\\') {
      return 'an escape outside a string';
    } else if (character === '@' && !AT_NAME_START.test(text.slice(index + 1, index + 3))) {
      return 'an `@` with no rule name';
    } else if (CLOSERS[character] !== undefined) {
      open.push(CLOSERS[character] ?? '');
    } else if ((character === ')' || character === ']' || character === '}') && open.pop() !== character) {
      return 'a bracket that closes no block';
    }
  }
  return null;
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

/** Returns the name of an at-rule in lower case, with no `@`. A prelude of another form gives an empty text. */
function atRuleName(prelude: string): string {
  return /^@([a-zA-Z-]+)/.exec(prelude)?.[1]?.toLowerCase() ?? '';
}

/** Returns the skipped construct of one at-rule. An at-rule of `INERT_AT_RULES` sets no property of an element. */
function skippedAtRule(prelude: string, body: string | null): SkippedConstruct {
  const name = atRuleName(prelude);
  if (INERT_AT_RULES.includes(name)) return { name: prelude, properties: [] };
  if (body === null) return { name: prelude, properties: name === 'import' ? ['*'] : [] };
  return { name: prelude, properties: propertiesIn(body) };
}

/**
 * Returns the address and the media query list of an `@import` rule. A rule with `layer` or
 * `supports()`, and a rule of another form, gives null.
 */
function importOf(prelude: string): { address: string; media: string } | null {
  const match = IMPORT_RULE.exec(prelude);
  if (match === null) return null;
  const address = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
  const media = squeeze(match[6] ?? '');
  if (address === '' || /^(?:layer\b|supports\s*\()/i.test(media)) return null;
  return { address, media };
}

/**
 * Reads one `@import` rule at the start of a stylesheet. The rules of the imported file go
 * into the sheet at this place, inside the media query list of the rule. A file that the tree
 * does not hold gives no rule and is named. A rule that the reader cannot follow can set
 * each property. So can a rule after `IMPORT_LIMIT` followed imports, which bounds the work.
 */
function readImport(prelude: string, media: readonly string[], reading: Reading, load: ImportLoader): void {
  const rule = importOf(prelude);
  const name = squeeze(prelude);
  if (rule !== null && reading.followed >= IMPORT_LIMIT) {
    reading.sheet.skipped.push({ name: `${name} is after the limit of ${IMPORT_LIMIT} imports of one stylesheet`, properties: ['*'] });
    return;
  }
  const target = rule === null ? 'unread' : load(rule.address);
  if (rule === null || target === 'unread') reading.sheet.skipped.push({ name, properties: ['*'] });
  else if (target === 'absent') reading.sheet.skipped.push({ name: `${name} names a file that the tree does not hold`, properties: [] });
  else {
    reading.followed += 1;
    readSheetText(target.css, rule.media === '' ? media : [...media, rule.media], reading, target.load);
  }
}

/**
 * Reads the declarations of a `style` attribute. A nested rule is skipped and named. A text
 * with a form that has more than one reading is named too, and it can set each property.
 */
export function parseDeclarations(text: string, skipped: SkippedConstruct[] = []): CssDeclaration[] {
  const declarations: CssDeclaration[] = [];
  const body = stripComments(text);
  const unsound = unsoundForm(body);
  if (unsound !== null) skipped.push({ name: `a style attribute with ${unsound}`, properties: ['*'] });
  for (const item of blockItems(body)) {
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
 * A selector with an escape in a string is not read, and the rule can set its properties.
 */
function readStyleRule(selector: string, body: string, media: readonly string[], sheet: ParsedSheet): void {
  if (selector.includes('\\')) {
    sheet.skipped.push({ name: `selector ${selector}`, properties: propertiesIn(body) });
    return;
  }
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

/**
 * Returns the index of the next statement of a rule list, after white space. At the top level
 * of a stylesheet, it also goes past each `<!--` and each `-->`, which a browser ignores there.
 */
function statementStart(source: string, from: number, top: boolean): number {
  let index = from;
  for (;;) {
    while (/\s/.test(source[index] ?? '')) index += 1;
    if (top && source.startsWith('<!--', index)) index += 4;
    else if (top && source.startsWith('-->', index)) index += 3;
    else return index;
  }
}

/**
 * Reads the rules of one block of a stylesheet into a sheet. `media` holds the preludes of the
 * blocks around it. `load` is the loader of the stylesheet for its top level, and null inside a
 * block. An `@import` rule is read only before each style rule and each other at-rule, as in a browser.
 * The end of the text closes a last at-rule that has no semicolon.
 *
 * An at-rule ends at a semicolon or at its block. Each other rule ends at its block only, so a
 * stray semicolon is a part of the selector of the rule after it. A browser drops that rule at
 * the top level. The reader names it, and it can set the properties of its block.
 */
function readRules(source: string, media: readonly string[], reading: Reading, load: ImportLoader | null): void {
  const { sheet } = reading;
  let index = 0;
  let importsOpen = load !== null;
  for (;;) {
    index = statementStart(source, index, load !== null);
    if (index >= source.length) return;
    const atRule = source[index] === '@';
    const found = findTopLevel(source, index, atRule ? ';{' : '{', false);
    const stop = found === -1 ? source.length : found;
    const raw = source.slice(index, stop).trim();
    const prelude = squeeze(raw);
    if (source[stop] !== '{') {
      const name = atRuleName(prelude);
      if (name === 'import' && importsOpen && load !== null) readImport(raw, media, reading, load);
      else if (atRule) sheet.skipped.push(skippedAtRule(prelude, null));
      if (!BEFORE_IMPORT.includes(name)) importsOpen = false;
      index = stop + 1;
      continue;
    }
    importsOpen = false;
    const close = findTopLevel(source, stop + 1, '}', true);
    const body = source.slice(stop + 1, close === -1 ? source.length : close);
    index = close === -1 ? source.length : close + 1;
    if (!atRule && findTopLevel(raw, 0, ';', false) !== -1) sheet.skipped.push({ name: `a rule after a stray semicolon: ${prelude}`, properties: propertiesIn(body) });
    else if (/^@media\b/i.test(prelude)) readRules(body, [...media, squeeze(prelude.slice('@media'.length))], reading, null);
    else if (atRule) sheet.skipped.push(skippedAtRule(prelude, body));
    else if (prelude !== '') readStyleRule(prelude, body, media, sheet);
  }
}

/**
 * Reads the text of one stylesheet file into a sheet, at its top level. A text with a form
 * that has more than one reading is named, and it can set each property.
 */
function readSheetText(css: string, media: readonly string[], reading: Reading, load: ImportLoader): void {
  const text = stripComments(css);
  const unsound = unsoundForm(text);
  if (unsound !== null) reading.sheet.skipped.push({ name: `a stylesheet with ${unsound}`, properties: ['*'] });
  readRules(text, media, reading, load);
}

/** Reads one stylesheet. With no loader, an `@import` rule is not followed and can set each property. */
export function parseStylesheet(text: string, load: ImportLoader = NO_IMPORTS): ParsedSheet {
  const sheet: ParsedSheet = { rules: [], skipped: [] };
  readSheetText(text, [], { sheet, followed: 0 }, load);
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

/** Tells the direction of one comparison mark: 1 for less, -1 for greater and 0 for equal. */
function directionOf(mark: string): number {
  return mark.startsWith('<') ? 1 : mark.startsWith('>') ? -1 : 0;
}

/**
 * Tells if one width feature in round brackets holds at a viewport width. A feature that is not
 * read gives null. A range with two marks is read only when the two point the same way.
 */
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
  if (parts.length === 5 && (at !== 2 || directionOf(parts[1] ?? '') * directionOf(parts[3] ?? '') !== 1)) return null;
  let holds = true;
  for (let index = 1; index < parts.length; index += 2) {
    const left = parts[index - 1] === 'width' ? viewportWidth : mediaLength(parts[index - 1] ?? '');
    const right = parts[index + 1] === 'width' ? viewportWidth : mediaLength(parts[index + 1] ?? '');
    if (left === null || right === null) return null;
    holds &&= compares(left, parts[index] ?? '', right);
  }
  return holds;
}

/** Tells if a media type matches a screen. A name that is no type of this list gives null. */
function mediaTypeApplies(name: string): boolean | null {
  if (name === 'screen' || name === 'all') return true;
  return name === 'print' || name === 'speech' ? false : null;
}

/**
 * Tells if one media query with no comma applies at a viewport width. A query that is not read
 * gives null. A media type is read as the first term only, with `not` or `only` before it.
 * `only` needs a type, and `not` before a feature takes no `and`. A browser refuses each other
 * form, and the reader does not decide it.
 */
function queryApplies(query: string, viewportWidth: number): boolean | null {
  const [first = '', ...features] = query.split(/\s+and\s+/).map((part) => part.trim());
  const modified = /^(not|only)\s+(.*)$/.exec(first);
  const modifier = modified?.[1] ?? null;
  const head = modified?.[2] ?? first;
  const typed = !head.startsWith('(');
  if (!typed && (modifier === 'only' || (modifier === 'not' && features.length > 0))) return null;
  let applies = typed ? mediaTypeApplies(head) : widthFeatureHolds(head, viewportWidth);
  for (const feature of features) {
    const holds = widthFeatureHolds(feature, viewportWidth);
    if (applies === null || holds === null) return null;
    applies &&= holds;
  }
  if (applies === null) return null;
  return modifier === 'not' ? !applies : applies;
}

/**
 * Tells if a `@media` prelude applies at a viewport width on a screen. It reads a media type
 * as the first term, with `only` or `not` before it. It reads the width features in the colon
 * form and in the range form, joined by `and`. A comma list applies when one query applies.
 * Each other prelude gives null.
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
