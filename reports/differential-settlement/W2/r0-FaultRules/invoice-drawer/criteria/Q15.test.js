/** Q15: only an overdue invoice has the Balance due amount in #b42318. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderInvoiceDrawer } from '../src/billing/invoice-drawer.js';
import { getInvoice } from '../src/services/billing.js';

const DANGER = '#b42318';
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let node = root;
  const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[0].startsWith('<!--')) continue;
    if (m[1]) {
      const name = m[1].toLowerCase();
      let up = node;
      while (up && up.tag !== name) up = up.parent;
      if (up && up.parent) node = up.parent;
      continue;
    }
    const attrs = {};
    const attrRe = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a;
    while ((a = attrRe.exec(m[3])) !== null) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const el = { tag: m[2].toLowerCase(), attrs, children: [], parent: node };
    node.children.push(el);
    if (!m[4] && !VOID_TAGS.has(el.tag)) node = el;
  }
  return root;
}

function walk(node, visit) {
  for (const child of node.children) {
    visit(child);
    walk(child, visit);
  }
}

function parseCss(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const vars = {};
  let i = 0;
  let order = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    const body = css.slice(open + 1, j - 1);
    i = j;
    if (prelude.startsWith('@')) continue;
    const decls = {};
    for (const part of body.split(';')) {
      const k = part.indexOf(':');
      if (k < 0) continue;
      decls[part.slice(0, k).trim().toLowerCase()] = part.slice(k + 1).replace(/!important/i, '').trim();
    }
    for (const [k, v] of Object.entries(decls)) if (k.startsWith('--')) vars[k] = v;
    for (const selector of prelude.split(',')) rules.push({ selector: selector.trim(), decls, order: order++ });
  }
  return { rules, vars };
}

function parseCompound(text) {
  const c = { tag: null, parts: [] };
  const re = /^([a-zA-Z][\w-]*|\*)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:\s*([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]|:(first-child|last-child)|(:[\w-]+(?:\([^)]*\))?)/;
  let rest = text;
  while (rest.length > 0) {
    const m = re.exec(rest);
    if (!m) return null;
    if (m[1]) c.tag = m[1].toLowerCase();
    else if (m[2]) c.parts.push({ type: 'class', value: m[2] });
    else if (m[3]) c.parts.push({ type: 'id', value: m[3] });
    else if (m[4]) c.parts.push({ type: 'attr', name: m[4].toLowerCase(), op: m[5] ?? null, value: m[6] ?? m[7] ?? m[8] ?? '' });
    else if (m[9]) c.parts.push({ type: m[9] });
    else return null;
    rest = rest.slice(m[0].length);
  }
  return c;
}

function parseSelector(selector) {
  const tokens = selector.replace(/\s*([>+~])\s*/g, ' $1 ').trim().split(/\s+/);
  const chain = [];
  let comb = ' ';
  for (const token of tokens) {
    if (token === '>' || token === '+' || token === '~') {
      comb = token;
      continue;
    }
    const compound = parseCompound(token);
    if (!compound) return null;
    chain.push({ comb, compound });
    comb = ' ';
  }
  return chain;
}

function matchesCompound(el, c) {
  if (c.tag && c.tag !== '*' && c.tag !== el.tag) return false;
  for (const p of c.parts) {
    if (p.type === 'class') {
      if (!(el.attrs.class ?? '').split(/\s+/).includes(p.value)) return false;
    } else if (p.type === 'id') {
      if (el.attrs.id !== p.value) return false;
    } else if (p.type === 'attr') {
      const v = el.attrs[p.name];
      if (v === undefined) return false;
      if (p.op === '=' && v !== p.value) return false;
      if (p.op === '~=' && !v.split(/\s+/).includes(p.value)) return false;
      if (p.op === '^=' && !v.startsWith(p.value)) return false;
      if (p.op === '$=' && !v.endsWith(p.value)) return false;
      if (p.op === '*=' && !v.includes(p.value)) return false;
    } else if (p.type === 'first-child') {
      if (el.parent.children[0] !== el) return false;
    } else if (p.type === 'last-child') {
      if (el.parent.children[el.parent.children.length - 1] !== el) return false;
    }
  }
  return true;
}

function matchChain(el, chain, index) {
  const { comb, compound } = chain[index];
  if (!matchesCompound(el, compound)) return false;
  if (index === 0) return true;
  if (comb === '>') return el.parent.tag !== '#root' && matchChain(el.parent, chain, index - 1);
  if (comb === '+' || comb === '~') {
    const siblings = el.parent.children;
    const at = siblings.indexOf(el);
    const candidates = comb === '+' ? siblings.slice(Math.max(0, at - 1), at) : siblings.slice(0, at);
    return candidates.some((s) => matchChain(s, chain, index - 1));
  }
  for (let up = el.parent; up && up.tag !== '#root'; up = up.parent) if (matchChain(up, chain, index - 1)) return true;
  return false;
}

function specificity(chain) {
  let ids = 0;
  let cls = 0;
  let tags = 0;
  for (const { compound } of chain) {
    if (compound.tag && compound.tag !== '*') tags += 1;
    for (const p of compound.parts) {
      if (p.type === 'id') ids += 1;
      else cls += 1;
    }
  }
  return ids * 10000 + cls * 100 + tags;
}

function resolveVars(value, vars, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (all, name, fallback) => {
    if (vars[name] !== undefined) return resolveVars(vars[name], vars, depth + 1);
    return fallback !== undefined ? resolveVars(fallback.trim(), vars, depth + 1) : all;
  });
}

function toHex(value) {
  if (value === undefined) return null;
  const v = value.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return `#${[...m[1]].map((ch) => ch + ch).join('')}`;
  m = /^#([0-9a-f]{6})(?:ff)?$/.exec(v);
  if (m) return `#${m[1]}`;
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(v);
  if (m) return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return v;
}

const sheets = ['src/tokens.css', 'packages/kit/kit.css', 'src/billing/billing.css', 'src/app.css'].map((p) => parseCss(readFileSync(p, 'utf8')));
const allVars = Object.assign({}, ...sheets.map((s) => s.vars));
const allRules = sheets
  .flatMap((s, si) => s.rules.map((r) => ({ ...r, order: si * 100000 + r.order })))
  .map((r) => ({ ...r, chain: parseSelector(r.selector) }))
  .filter((r) => r.chain !== null);

function ownColor(el) {
  let best = null;
  for (const rule of allRules) {
    if (rule.decls.color === undefined) continue;
    if (!matchChain(el, rule.chain, rule.chain.length - 1)) continue;
    const spec = specificity(rule.chain);
    if (best === null || spec > best.spec || (spec === best.spec && rule.order > best.order)) best = { spec, order: rule.order, value: rule.decls.color };
  }
  return best === null ? null : toHex(resolveVars(best.value, allVars));
}

function effectiveColor(el) {
  for (let node = el; node && node.tag !== '#root'; node = node.parent) {
    const c = ownColor(node);
    if (c !== null && c !== 'inherit') return c;
  }
  return null;
}

function balanceColor(invoiceId, today) {
  const html = renderInvoiceDrawer(invoiceId, { today });
  const root = parseHtml(`<main data-area="billing">${html}</main>`);
  let detail = null;
  let row = null;
  walk(root, (el) => {
    if (el.attrs['data-region'] === 'invoice-detail' && detail === null) detail = el;
    if (el.attrs['data-total'] === 'balance' && row === null) row = el;
  });
  assert.ok(detail, 'the drawer has the invoice-detail region');
  assert.ok(row, 'the drawer has the balance total row');
  const amount = row.children.length > 0 ? row.children[row.children.length - 1] : row;
  return { status: detail.attrs['data-status'], color: effectiveColor(amount) };
}

const CASES = [
  { id: 'inv_1038', today: '2026-03-10', status: 'overdue', red: true },
  { id: 'inv_1041', today: '2026-03-10', status: 'overdue', red: true },
  { id: 'inv_1042', today: '2026-03-10', status: 'open', red: false },
  { id: 'inv_1043', today: '2026-03-10', status: 'open', red: false },
  { id: 'inv_1038', today: '2026-02-01', status: 'open', red: false },
  { id: 'inv_1035', today: '2026-03-10', status: 'paid', red: false },
  { id: 'inv_1044', today: '2026-03-10', status: 'paid', red: false },
];

for (const c of CASES) {
  test(`Balance due amount of ${c.id} on ${c.today} (${c.status}) ${c.red ? 'is' : 'is not'} ${DANGER}`, () => {
    const invoice = getInvoice(c.id);
    const balance = invoice.totalMinor - invoice.paidMinor;
    if (c.status === 'open' || c.status === 'overdue') assert.ok(balance > 0, `the condition of Q15: ${c.id} has a balance due above 0`);
    const { status, color } = balanceColor(c.id, c.today);
    assert.equal(status, c.status, `the condition of Q15: the drawer of ${c.id} on ${c.today} has the status ${c.status}`);
    if (c.red) assert.equal(color, DANGER, `Q15: an overdue invoice has the Balance due amount in ${DANGER}`);
    else assert.notEqual(color, DANGER, `Q15: a ${c.status} invoice has no Balance due amount in ${DANGER}, only an overdue invoice has it`);
  });
}
