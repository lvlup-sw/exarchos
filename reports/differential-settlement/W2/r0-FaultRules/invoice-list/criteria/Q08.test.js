/** Q08: the invoice number link has an underline under the pointer and none at rest. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { invoiceHref } from '../src/app/routes.js';
import { renderInvoiceList } from '../src/billing/invoice-list.js';

const TODAY = '2026-03-10';
const INVOICE = {
  id: 'inv_2001',
  number: 'INV-2001',
  customer: 'Tern Outfitters',
  issuedOn: '2026-01-05',
  dueOn: '2026-06-30',
  status: 'open',
  currency: 'USD',
  totalMinor: 7300,
  paidMinor: 0,
};

const VOID_TAGS = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'col']);

/** Returns the element chain (root first) from the page root down to the invoice number link. */
function numberLinkChain(html, href) {
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  let match;
  while ((match = tagRe.exec(html))) {
    const [, closing, rawTag, rawAttrs, selfClose] = match;
    const tag = rawTag.toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    const attrRe = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let a;
    while ((a = attrRe.exec(rawAttrs))) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const element = { tag, attrs };
    if (tag === 'a' && attrs.href === href && stack.some((e) => e.attrs['data-col'] === 'number')) {
      return [...stack, element];
    }
    if (!selfClose && !VOID_TAGS.has(tag)) stack.push(element);
  }
  return null;
}

/** Removes comments and returns the flat list of style rules, with media blocks on hover kept. */
function parseRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const walk = (src) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open < 0) break;
      const prelude = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === '{') depth += 1;
        else if (src[j] === '}') depth -= 1;
        j += 1;
      }
      const body = src.slice(open + 1, j - 1);
      if (prelude.startsWith('@')) {
        if (/^@(media|supports)/.test(prelude) && !/(width|height|print|prefers|orientation)/.test(prelude)) walk(body);
      } else {
        rules.push({ selector: prelude, body, order: rules.length });
      }
      i = j;
    }
  };
  walk(text);
  return rules;
}

/** Parses a compound selector into its parts, or null when unsupported. */
function parseCompound(src) {
  const compound = { tag: null, ids: [], classes: [], attrs: [], pseudos: [] };
  const re = /(\*|[a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]|::?([\w-]+)(\([^)]*\))?/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) return null;
    if (m[1]) compound.tag = m[1].toLowerCase();
    else if (m[2]) compound.ids.push(m[2]);
    else if (m[3]) compound.classes.push(m[3]);
    else if (m[4]) compound.attrs.push({ name: m[4].toLowerCase(), op: m[5] ?? null, value: m[6] ?? m[7] ?? m[8] ?? '' });
    else if (m[9]) compound.pseudos.push({ name: m[9].toLowerCase(), arg: m[10] ?? null });
    pos = re.lastIndex;
  }
  return compound;
}

/** Parses one complex selector into compounds joined by combinators, or null when unsupported. */
function parseSelector(src) {
  const spaced = src.replace(/\s*([>+~])\s*/g, ' $1 ').trim();
  const tokens = spaced.split(/\s+/);
  const parts = [];
  let combinator = null;
  for (const token of tokens) {
    if (token === '>' || token === '+' || token === '~') {
      combinator = token;
      continue;
    }
    const compound = parseCompound(token);
    if (!compound) return null;
    parts.push({ compound, combinator: parts.length ? combinator ?? ' ' : null });
    combinator = null;
  }
  return parts.length ? parts : null;
}

/** Tells if one element matches a compound, with :hover true only in the hover state. */
function matchesCompound(element, compound, hover) {
  if (compound.tag && compound.tag !== '*' && compound.tag !== element.tag) return false;
  const classes = (element.attrs.class ?? '').split(/\s+/).filter(Boolean);
  if (!compound.classes.every((c) => classes.includes(c))) return false;
  if (!compound.ids.every((id) => element.attrs.id === id)) return false;
  for (const { name, op, value } of compound.attrs) {
    const actual = element.attrs[name];
    if (actual === undefined) return false;
    if (op === '=' && actual !== value) return false;
    if (op === '~=' && !actual.split(/\s+/).includes(value)) return false;
    if (op === '^=' && !actual.startsWith(value)) return false;
    if (op === '$=' && !actual.endsWith(value)) return false;
    if (op === '*=' && !actual.includes(value)) return false;
  }
  for (const pseudo of compound.pseudos) {
    if (pseudo.name === 'hover') {
      if (!hover) return false;
    } else if (pseudo.name === 'link' || pseudo.name === 'any-link') {
      if (element.tag !== 'a') return false;
    } else if (pseudo.name === 'is' || pseudo.name === 'where') {
      return false;
    } else {
      return false;
    }
  }
  return true;
}

/** Tells if the chain element at index matches the parts up to the part at partIndex. */
function matchesParts(chain, index, parts, partIndex, hover) {
  const part = parts[partIndex];
  if (!matchesCompound(chain[index], part.compound, hover)) return false;
  if (partIndex === 0) return true;
  if (part.combinator === '>') return index > 0 && matchesParts(chain, index - 1, parts, partIndex - 1, hover);
  if (part.combinator === ' ') {
    for (let k = index - 1; k >= 0; k -= 1) if (matchesParts(chain, k, parts, partIndex - 1, hover)) return true;
    return false;
  }
  return false;
}

/** Returns the specificity of a parsed selector as one comparable number. */
function specificity(parts) {
  let ids = 0;
  let classes = 0;
  let tags = 0;
  for (const { compound } of parts) {
    ids += compound.ids.length;
    classes += compound.classes.length + compound.attrs.length + compound.pseudos.length;
    if (compound.tag && compound.tag !== '*') tags += 1;
  }
  return ids * 1e6 + classes * 1e3 + tags;
}

/** Returns the text-decoration line value ('none' or a list) that a declaration sets, or null. */
function lineOf(prop, value) {
  const v = value.toLowerCase();
  if (prop !== 'text-decoration' && prop !== 'text-decoration-line') return null;
  const lines = v.split(/\s+/).filter((t) => ['none', 'underline', 'overline', 'line-through', 'blink'].includes(t));
  if (prop === 'text-decoration-line' && lines.length === 0) return null;
  return lines.length ? lines.join(' ') : 'none';
}

/** Tells if an element draws an underline, from the cascade of the given stylesheets. */
function underlineOf(chain, index, rules, hover) {
  let winner = null;
  for (const rule of rules) {
    for (const raw of rule.selector.split(',')) {
      const parts = parseSelector(raw.trim());
      if (!parts || !matchesParts(chain, index, parts, parts.length - 1, hover)) continue;
      for (const decl of rule.body.split(';')) {
        const at = decl.indexOf(':');
        if (at < 0) continue;
        const prop = decl.slice(0, at).trim().toLowerCase();
        let value = decl.slice(at + 1).trim();
        const important = /!important\s*$/i.test(value);
        value = value.replace(/!important\s*$/i, '').trim();
        const line = lineOf(prop, value);
        if (line === null) continue;
        const rank = [important ? 1 : 0, specificity(parts), rule.order];
        if (!winner || rank[0] > winner.rank[0] || (rank[0] === winner.rank[0] && (rank[1] > winner.rank[1] || (rank[1] === winner.rank[1] && rank[2] >= winner.rank[2])))) {
          winner = { line, rank };
        }
      }
    }
  }
  return winner !== null && winner.line.split(' ').includes('underline');
}

/** Tells if the number link draws an underline: the link itself or an ancestor decoration. */
function linkUnderlined(chain, rules, hover) {
  return chain.some((_, index) => underlineOf(chain, index, rules, hover));
}

/** Returns the cascade of the stylesheets that the billing page loads, in load order. */
function stylesheetRules() {
  const sheets = ['src/app.css', 'packages/kit/kit.css', 'src/billing/billing.css'];
  let order = 0;
  const rules = [];
  for (const sheet of sheets) {
    for (const rule of parseRules(readFileSync(sheet, 'utf8'))) rules.push({ ...rule, order: order++ });
  }
  return rules;
}

test('the invoice number link has no underline at rest and an underline under the pointer', () => {
  const html = renderInvoiceList([INVOICE], { filter: 'all', today: TODAY });
  const chain = numberLinkChain(html, invoiceHref(INVOICE.id));
  assert.ok(chain, 'Q08: the number cell holds a link to the invoice that the test renders');
  assert.ok(!/style\s*=/.test(html), 'Q08: the list HTML holds no style attribute that could hide the decoration rules');
  const rules = stylesheetRules();
  assert.equal(linkUnderlined(chain, rules, false), false, 'Q08: the invoice number link has no underline at rest');
  assert.equal(linkUnderlined(chain, rules, true), true, 'Q08: the invoice number link has an underline under the pointer');
});
