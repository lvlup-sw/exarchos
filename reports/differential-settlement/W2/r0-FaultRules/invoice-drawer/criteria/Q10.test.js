import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderInvoiceDrawer } from '../src/billing/invoice-drawer.js';

const TOKENS = readFileSync('src/tokens.css', 'utf8');
const BILLING = readFileSync('src/billing/billing.css', 'utf8');

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function tokenMap() {
  const map = new Map();
  for (const m of stripComments(TOKENS).matchAll(/(--[\w-]+)\s*:\s*([^;}]+);/g)) map.set(m[1], m[2].trim());
  return map;
}

const TOKEN_MAP = tokenMap();

function resolveVars(value, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, name, fallback) => {
    const v = TOKEN_MAP.get(name);
    if (v === undefined) return fallback === undefined ? '' : resolveVars(fallback.trim(), depth + 1);
    return resolveVars(v, depth + 1);
  });
}

function toPx(value) {
  const v = resolveVars(value).trim().toLowerCase();
  if (v === '0' || v === '') return 0;
  const m = v.match(/^(-?[\d.]+)(px|rem|em)$/);
  if (!m) return Number.NaN;
  return m[2] === 'px' ? Number(m[1]) : Number(m[1]) * 16;
}

function parseRules(css) {
  const rules = [];
  const text = stripComments(css);
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const selector = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}') depth -= 1;
      j += 1;
    }
    const body = text.slice(open + 1, j - 1);
    i = j;
    if (selector.startsWith('@')) continue;
    const decls = {};
    for (const d of body.split(';')) {
      const k = d.indexOf(':');
      if (k > 0) decls[d.slice(0, k).trim().toLowerCase()] = d.slice(k + 1).trim();
    }
    rules.push({ selector, decls });
  }
  return rules;
}

const RULES = parseRules(BILLING);

function parseTag(tag) {
  const name = tag.match(/^<([a-zA-Z][\w-]*)/)[1].toLowerCase();
  const attrs = {};
  for (const m of tag.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) attrs[m[1]] = m[2];
  return { name, attrs, classes: (attrs.class ?? '').split(/\s+/).filter(Boolean) };
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);

function findDetailChildren(html) {
  const tokens = [...html.matchAll(/<\/?[a-zA-Z][^>]*>/g)];
  let start = -1;
  for (let t = 0; t < tokens.length; t += 1) {
    if (!tokens[t][0].startsWith('</') && /data-region="invoice-detail"/.test(tokens[t][0])) {
      start = t;
      break;
    }
  }
  assert.ok(start >= 0, 'Q10: the drawer has an element with data-region="invoice-detail"');
  const container = parseTag(tokens[start][0]);
  const children = [];
  let depth = 0;
  for (let t = start; t < tokens.length; t += 1) {
    const raw = tokens[t][0];
    if (raw.startsWith('</')) {
      depth -= 1;
      if (depth === 0) break;
      continue;
    }
    const el = parseTag(raw);
    if (depth === 1) children.push(el);
    if (!VOID.has(el.name) && !raw.endsWith('/>')) depth += 1;
  }
  return { container, children };
}

function compoundMatches(compound, el) {
  let rest = compound;
  if (rest.includes(':')) return false;
  const tag = rest.match(/^[a-zA-Z][\w-]*/);
  if (tag) {
    if (tag[0].toLowerCase() !== el.name) return false;
    rest = rest.slice(tag[0].length);
  }
  for (const m of rest.matchAll(/\.([\w-]+)/g)) if (!el.classes.includes(m[1])) return false;
  for (const m of rest.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g)) {
    if (!(m[1] in el.attrs)) return false;
    if (m[2] !== undefined && el.attrs[m[1]] !== m[2]) return false;
  }
  if (/^[*]?$/.test(rest) || /^(?:\.[\w-]+|\[[^\]]*\])+$/.test(rest) || rest === '') return true;
  return false;
}

function declsFor(el) {
  const out = {};
  for (const rule of RULES) {
    for (const sel of rule.selector.split(',')) {
      const last = sel.trim().split(/\s*[>+~]\s*|\s+/).pop();
      if (last && compoundMatches(last, el)) Object.assign(out, rule.decls);
    }
  }
  return out;
}

function sideValue(decls, side) {
  const long = decls[`margin-${side}`];
  if (long !== undefined) return toPx(long);
  const short = decls.margin;
  if (short === undefined) return 0;
  const p = resolveVars(short).trim().split(/\s+/);
  const idx = { top: 0, bottom: p.length === 1 ? 0 : p.length === 2 ? 0 : 2 }[side];
  return toPx(p[idx]);
}

test('Q10: the blocks of the drawer content are 24px apart', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: '2026-03-10', filter: 'all' });
  assert.ok(/data-region="invoice-lines"/.test(html), 'Q10: the overdue invoice shows its line table');
  assert.ok(/27d overdue|overdue/i.test(html), 'Q10: the overdue invoice shows the banner block');
  const { container, children } = findDetailChildren(html);
  assert.ok(children.length >= 4, `Q10: the content holds the banner, details, lines and totals blocks (got ${children.length})`);
  const cd = declsFor(container);
  const display = resolveVars(cd.display ?? '').trim();
  const isFlex = display === 'flex' || display === 'grid';
  if (display === 'flex') {
    const dir = (cd['flex-direction'] ?? 'row').trim();
    assert.equal(dir, 'column', 'Q10: a flex content container stacks its blocks in a column');
  }
  const gapRaw = cd['row-gap'] ?? (cd.gap ? resolveVars(cd.gap).trim().split(/\s+/)[0] : undefined);
  const gap = isFlex && gapRaw !== undefined ? toPx(gapRaw) : 0;
  for (let k = 0; k < children.length - 1; k += 1) {
    const a = declsFor(children[k]);
    const b = declsFor(children[k + 1]);
    const mb = sideValue(a, 'bottom');
    const mt = sideValue(b, 'top');
    const space = isFlex ? gap + mb + mt : Math.max(mb, mt);
    assert.equal(space, 24, `Q10: blocks ${k + 1} and ${k + 2} of the drawer content are 24px apart (got ${space}px)`);
  }
});
