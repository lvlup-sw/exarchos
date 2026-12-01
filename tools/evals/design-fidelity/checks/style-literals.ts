/**
 * The `style-literals` check: literal lengths and colours in the stylesheets of a change.
 *
 * The observer reads each stylesheet that the change added or modified. It lists each
 * declaration whose value holds a length with a unit or a colour that is no `var()`
 * reference. A zero, a percentage, a number with no unit and a keyword are no literal.
 * It reads each block of the file, also one that static style resolution skips.
 */
import fs from 'node:fs';
import path from 'node:path';

import type { ChangedPath, StyleLiteral } from '../schema.js';
import { allDeclarations } from './css.js';
import { fail, pass } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { matchesAny, matchesGlob } from './glob.js';
import { toHexColour } from './values.js';

/** The pattern of a length with a unit that is no percentage. The first group is the number. */
const LENGTH_PATTERN = /(?<![\w.#-])[-+]?((?:\d*\.)?\d+)(?:px|rem|em|pt|pc|cm|mm|in|q|ch|ex|lh|vw|vh|vmin|vmax|svh|lvh|dvh)\b/gi;

/** The pattern of a colour function. */
const COLOUR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;

/** The keywords that the colour reader takes and that are no literal colour. */
const COLOUR_KEYWORDS: readonly string[] = ['transparent', 'currentcolor'];

/** The properties whose words are names and never colours. */
const NAME_PROPERTIES = /^(?:font-family|font|animation(?:-name)?|grid-(?:area|template-areas)|content|transition(?:-property)?)$/;

/** Tells if a value holds a literal length or a literal colour. */
export function hasStyleLiteral(property: string, value: string): boolean {
  for (const match of value.matchAll(LENGTH_PATTERN)) if (Number(match[1]) !== 0) return true;
  if (COLOUR_FUNCTION.test(value) || /(?<![\w-])#[0-9a-f]{3,8}\b/i.test(value)) return true;
  if (NAME_PROPERTIES.test(property)) return false;
  return value
    .split(/[\s,/()]+/)
    .filter((word) => /^[a-z]+$/i.test(word) && !COLOUR_KEYWORDS.includes(word.toLowerCase()))
    .some((word) => toHexColour(word, true) !== null);
}

/** Lists each literal of each stylesheet that the change added or modified and that matches a glob of the check. */
export function observeStyleLiterals(tree: string, check: CheckOf<'style-literals'>, changed: readonly ChangedPath[]): ObservationOf<'style-literals'> {
  const files = changed.filter((entry) => entry.change !== 'deleted' && matchesAny(entry.path, check.files)).map((entry) => entry.path);
  const literals: StyleLiteral[] = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(tree, ...file.split('/')), 'utf8');
    for (const { selector, declaration } of allDeclarations(text)) {
      if (hasStyleLiteral(declaration.property, declaration.value)) literals.push({ file, selector, property: declaration.property, value: declaration.value });
    }
  }
  return { kind: 'style-literals', files, literals };
}

/** Decides a `style-literals` check: no listed literal is of a property that the check reads, apart from the allowed values. */
export function decideStyleLiterals(check: CheckOf<'style-literals'>, observed: ObservationOf<'style-literals'>): Decision {
  const reads = (property: string): boolean => check.properties.some((glob) => matchesGlob(property, glob)) && !check.except.some((glob) => matchesGlob(property, glob));
  const allowed = new Set(check.allow.map((value) => value.toLowerCase()));
  const rest = (value: string): string =>
    value
      .split(/(\s+|,)/)
      .filter((word) => !allowed.has(word.toLowerCase()))
      .join('');
  const found = observed.literals.filter((literal) => reads(literal.property) && hasStyleLiteral(literal.property, rest(literal.value)));
  if (found.length === 0) return pass();
  const shown = found.slice(0, 3).map((literal) => `${literal.property}: ${literal.value} in ${literal.selector || 'a block'} of ${literal.file}`);
  return fail(`${String(found.length)} declarations hold a literal: ${shown.join('; ')}`);
}
