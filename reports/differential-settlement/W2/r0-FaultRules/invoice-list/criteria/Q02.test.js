/** Q02: a body cell of the invoice table has padding of 12px above and below and 16px left and right. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderInvoiceList } from '../src/billing/invoice-list.js';

const TODAY = '2026-03-10';

const INVOICES = [
  { id: 'inv_2001', number: 'INV-2001', customer: 'Tern Outfitters', issuedOn: '2026-01-05', dueOn: '2026-06-30', status: 'open', currency: 'USD', totalMinor: 7300, paidMinor: 0 },
  { id: 'inv_2002', number: 'INV-2002', customer: 'Quarry Bank', issuedOn: '2026-01-05', dueOn: '2026-02-11', status: 'open', currency: 'USD', totalMinor: 124866, paidMinor: 0 },
  { id: 'inv_2003', number: 'INV-2003', customer: 'Osei Dental', issuedOn: '2026-01-05', dueOn: '2026-03-20', status: 'paid', currency: 'USD', totalMinor: 30851, paidMinor: 30851 },
];

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);

/** Parses HTML text to a flat list of elements with tag, attrs and parent. */
function parseHtml(html) {
  const elements = [];
  const stack = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(html))) {
    const [, closing, rawTag, rawAttrs, selfClose] = m;
    const tag = rawTag.toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) { stack.length = i; break; }
      }
      continue;
    }
    const attrs = {};
    const are = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let a;
    while ((a = are.exec(rawAttrs))) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const el = { tag, attrs, parent: stack[stack.length - 1] ?? null };
    elements.push(el);
    if (!selfClose && !VOID_TAGS.has(tag)) stack.push(el);
  }
  return elements;
}

/** Parses a compound selector to a matcher and a specificity triple, or null when unsupported. */
function parseCompound(text) {
  const spec = [0, 0, 0];
  const tests = [];
  let rest = text;
  const tagM = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*|^\*/);
  if (tagM) {
    rest = rest.slice(tagM[0].length);
    if (tagM[0] !== '*') { spec[2] += 1; tests.push((el) => el.tag === tagM[0].toLowerCase()); }
  }
  while (rest.length) {
    let mm;
    if ((mm = rest.match(/^\.([\w-]+)/))) {
      spec[1] += 1;
      tests.push((el) => (el.attrs.class ?? '').split(/\s+/).includes(mm[1]));
    } else if ((mm = rest.match(/^#([\w-]+)/))) {
      spec[0] += 1;
      tests.push((el) => el.attrs.id === mm[1]);
    } else if ((mm = rest.match(/^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*)?\]/))) {
      spec[1] += 1;
      const name = mm[1].toLowerCase();
      const op = mm[2];
      const val = mm[3] ?? mm[4] ?? mm[5];
      tests.push((el) => {
        if (!(name in el.attrs)) return false;
        if (!op) return true;
        const v = el.attrs[name];
        if (op === '=') return v === val;
        if (op === '~=') return v.split(/\s+/).includes(val);
        if (op === '^=') return v.startsWith(val);
        if (op === '$=') return v.endsWith(val);
        if (op === '*=') return v.includes(val);
        return false;
      });
    } else {
      return null;
    }
    rest = rest.slice(mm[0].length);
  }
  return { spec, test: (el) => tests.every((t) => t(el)) };
}

/** Returns the specificity of a complex selector when it matches the element, else null. */
function matchSelector(selector, el) {
  const parts = selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
  const compounds = [];
  const combs = [];
  for (const part of parts) {
    if (part === '>') { combs[compounds.length - 1] = '>'; continue; }
    const c = parseCompound(part);
    if (!c) return null;
    compounds.push(c);
    combs[compounds.length - 1] = ' ';
  }
  const total = [0, 0, 0];
  for (const c of compounds) for (let i = 0; i < 3; i += 1) total[i] += c.spec[i];
  function walk(index, node) {
    if (!compounds[index].test(node)) return false;
    if (index === 0) return true;
    const comb = combs[index - 1];
    if (comb === '>') return node.parent ? walk(index - 1, node.parent) : false;
    for (let p = node.parent; p; p = p.parent) if (walk(index - 1, p)) return true;
    return false;
  }
  return walk(compounds.length - 1, el) ? total : null;
}

/** Parses top-level style rules of a stylesheet and skips at-rule blocks. */
function parseRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const prelude = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}') depth -= 1;
      j += 1;
    }
    const body = text.slice(open + 1, j - 1);
    i = j;
    if (prelude.startsWith('@')) continue;
    const decls = [];
    for (const d of body.split(';')) {
      const k = d.indexOf(':');
      if (k < 0) continue;
      decls.push({ prop: d.slice(0, k).trim().toLowerCase(), value: d.slice(k + 1).trim().replace(/\s*!important\s*$/i, ''), important: /!important/i.test(d) });
    }
    rules.push({ selectors: prelude.split(',').map((s) => s.trim()).filter(Boolean), decls, order: rules.length });
  }
  return rules;
}

const TOKENS = {};
for (const rule of parseRules(readFileSync('src/tokens.css', 'utf8'))) {
  for (const d of rule.decls) if (d.prop.startsWith('--')) TOKENS[d.prop] = d.value;
}

/** Replaces each var() with its final value through the custom properties. */
function resolveVars(value, depth = 0) {
  assert.ok(depth < 20, 'var() chain of the body cell padding does not end');
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (all, name, fallback) => {
    const v = TOKENS[name] ?? fallback;
    assert.ok(v !== undefined, `body cell padding uses the unknown custom property ${name}`);
    return resolveVars(v.trim(), depth + 1);
  });
}

/** Converts one length token to a px number. */
function toPx(token) {
  const t = token.trim().toLowerCase();
  if (/^-?0*\.?0+$/.test(t)) return 0;
  const m = t.match(/^(-?\d*\.?\d+)(px|rem|em)$/);
  assert.ok(m, `body cell padding has the value ${token}, which is not a length in px`);
  const n = Number(m[1]);
  return m[2] === 'px' ? n : n * 16;
}

/** Expands a padding shorthand to top, right, bottom, left in px. */
function expandPadding(value) {
  const v = resolveVars(value).split(/\s+/).filter(Boolean).map(toPx);
  assert.ok(v.length >= 1 && v.length <= 4, 'padding of the body cell has one to four values');
  const [t, r = t, b = t, l = r] = v;
  return { top: t, right: r, bottom: b, left: l };
}

/** Computes the padding of an element from the billing stylesheet. */
function paddingOf(el, rules) {
  const hits = [];
  for (const rule of rules) {
    let best = null;
    for (const sel of rule.selectors) {
      const s = matchSelector(sel, el);
      if (s && (!best || s > best)) best = s;
    }
    if (!best) continue;
    for (const d of rule.decls) {
      if (d.prop === 'padding' || /^padding-(top|right|bottom|left)$/.test(d.prop)) {
        hits.push({ ...d, spec: best, order: rule.order });
      }
    }
  }
  hits.sort((a, b) => (Number(a.important) - Number(b.important)) || a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order);
  const out = { top: undefined, right: undefined, bottom: undefined, left: undefined };
  for (const d of hits) {
    if (d.prop === 'padding') Object.assign(out, expandPadding(d.value));
    else out[d.prop.slice(8)] = toPx(resolveVars(d.value));
  }
  return out;
}

test('a body cell of the invoice table has padding of 12px above and below and 16px left and right', () => {
  const html = renderInvoiceList(INVOICES, { filter: 'all', today: TODAY });
  const elements = parseHtml(html);
  const rows = elements.filter((el) => el.tag === 'tr' && 'data-invoice-id' in el.attrs);
  assert.equal(rows.length, 3, 'the condition holds: the list shows one row for each of the three invoices');
  const cells = elements.filter((el) => el.tag === 'td' && el.parent && rows.includes(el.parent));
  assert.ok(cells.length >= 15, 'the condition holds: each row has its body cells');
  const rules = parseRules(readFileSync('src/billing/billing.css', 'utf8'));
  for (const cell of cells) {
    const pad = paddingOf(cell, rules);
    const name = `the ${cell.attrs['data-col']} body cell`;
    assert.equal(pad.top, 12, `${name} has 12px padding above`);
    assert.equal(pad.bottom, 12, `${name} has 12px padding below`);
    assert.equal(pad.left, 16, `${name} has 16px padding on the left`);
    assert.equal(pad.right, 16, `${name} has 16px padding on the right`);
  }
});
