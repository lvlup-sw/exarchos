/** Q01: each field of the dialog, the address field and the Role field, gets the blue border on focus. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderInviteDialog } from '../src/admin/members/invite.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };
const CONTEXT = {
  seatLimit: 10,
  members: [
    { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' },
    { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member' },
  ],
  invitations: [
    { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
    { id: 'i-2', email: 'lena@partner.example', role: 'viewer', sentAt: '2026-03-06T12:00:00Z' },
  ],
};
const BLUE = '#2f6fed';

const read = (path) => readFileSync(path, 'utf8');

function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let current = root;
  const voids = new Set(['input', 'br', 'img', 'hr', 'meta', 'link']);
  for (const match of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g)) {
    const [, closing, rawTag, rest] = match;
    const tag = rawTag.toLowerCase();
    if (closing) {
      let node = current;
      while (node && node.tag !== tag) node = node.parent;
      if (node && node.parent) current = node.parent;
      continue;
    }
    const attrs = {};
    for (const a of rest.matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    }
    const node = { tag, attrs, children: [], parent: current };
    current.children.push(node);
    if (!voids.has(tag) && !match[0].endsWith('/>')) current = node;
  }
  return root;
}

function walk(node, visit) {
  for (const child of node.children) {
    visit(child);
    walk(child, visit);
  }
}

function splitTop(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth -= 1;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

function parseCss(text, out = []) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open === -1) break;
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth += 1;
      else if (css[j] === '}') depth -= 1;
      j += 1;
    }
    const block = css.slice(open + 1, j - 1);
    if (prelude.startsWith('@')) {
      if (/^@(media|supports|layer)/.test(prelude)) parseCss(block, out);
    } else {
      const decls = [];
      for (const d of splitTop(block, ';')) {
        const colon = d.indexOf(':');
        if (colon === -1) continue;
        const important = /!important\s*$/i.test(d);
        decls.push({ prop: d.slice(0, colon).trim().toLowerCase(), value: d.slice(colon + 1).replace(/!important\s*$/i, '').trim(), important });
      }
      out.push({ selectors: splitTop(prelude, ','), decls });
    }
    i = j;
  }
  return out;
}

const FOCUS = new Set(['focus', 'focus-visible', 'focus-within']);

function parseCompound(text) {
  const parts = { tag: null, ids: [], classes: [], attrs: [], pseudos: [], elementPseudo: false };
  let rest = text;
  const tag = rest.match(/^(\*|[a-zA-Z][a-zA-Z0-9-]*)/);
  if (tag) {
    parts.tag = tag[1] === '*' ? null : tag[1].toLowerCase();
    rest = rest.slice(tag[0].length);
  }
  while (rest !== '') {
    let m;
    if ((m = rest.match(/^#([\w-]+)/))) parts.ids.push(m[1]);
    else if ((m = rest.match(/^\.([\w-]+)/))) parts.classes.push(m[1]);
    else if ((m = rest.match(/^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]/))) {
      parts.attrs.push({ name: m[1].toLowerCase(), op: m[2] ?? null, value: m[3] ?? m[4] ?? m[5] ?? '' });
    } else if ((m = rest.match(/^::[\w-]+/))) parts.elementPseudo = true;
    else if ((m = rest.match(/^:([\w-]+)(\((?:[^()]|\([^()]*\))*\))?/))) {
      parts.pseudos.push({ name: m[1].toLowerCase(), arg: m[2] ? m[2].slice(1, -1) : null });
    } else throw new Error(`unsupported selector part: ${rest}`);
    rest = rest.slice(m[0].length);
  }
  return parts;
}

function parseSelector(selector) {
  const tokens = selector.replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ').trim().split(' ');
  const chain = [];
  let combinator = ' ';
  for (const token of tokens) {
    if (token === '>') combinator = '>';
    else if (token === '+' || token === '~') throw new Error('sibling combinator');
    else {
      chain.push({ combinator, compound: parseCompound(token) });
      combinator = ' ';
    }
  }
  return chain;
}

function matchCompound(node, c) {
  if (c.elementPseudo) return false;
  if (c.tag && node.tag !== c.tag) return false;
  if (c.ids.some((id) => node.attrs.id !== id)) return false;
  const classes = (node.attrs.class ?? '').split(/\s+/);
  if (c.classes.some((k) => !classes.includes(k))) return false;
  for (const a of c.attrs) {
    const v = node.attrs[a.name];
    if (v === undefined) return false;
    if (a.op === '=' && v !== a.value) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.value)) return false;
    if (a.op === '^=' && !v.startsWith(a.value)) return false;
    if (a.op === '$=' && !v.endsWith(a.value)) return false;
    if (a.op === '*=' && !v.includes(a.value)) return false;
  }
  for (const p of c.pseudos) {
    if (FOCUS.has(p.name)) continue;
    if (p.name === 'not') {
      if (matchCompound(node, parseCompound(p.arg.trim()))) return false;
    } else if (p.name === 'is' || p.name === 'where') {
      if (!splitTop(p.arg, ',').some((s) => matchCompound(node, parseCompound(s)))) return false;
    } else return false;
  }
  return true;
}

function matchChain(node, chain, index) {
  const { combinator, compound } = chain[index];
  if (!matchCompound(node, compound)) return false;
  if (index === 0) return true;
  if (combinator === '>') return node.parent && node.parent.tag !== '#root' ? matchChain(node.parent, chain, index - 1) : false;
  for (let p = node.parent; p && p.tag !== '#root'; p = p.parent) if (matchChain(p, chain, index - 1)) return true;
  return false;
}

function hasFocusPseudo(chain) {
  return chain.some(({ compound }) => compound.pseudos.some((p) => FOCUS.has(p.name)));
}

function specificity(chain) {
  let a = 0;
  let b = 0;
  let c = 0;
  for (const { compound } of chain) {
    a += compound.ids.length;
    b += compound.classes.length + compound.attrs.length + compound.pseudos.length;
    if (compound.tag) c += 1;
  }
  return a * 10000 + b * 100 + c;
}

function resolveVars(value, tokens) {
  let out = value;
  for (let n = 0; n < 10 && /var\(/.test(out); n += 1) {
    out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (all, name, fallback) => tokens[name] ?? fallback ?? 'unresolved');
  }
  return out.trim();
}

function normColor(raw) {
  const v = raw.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3})$/);
  if (m) return `#${[...m[1]].map((x) => x + x).join('')}`;
  m = v.match(/^#([0-9a-f]{6})(?:ff)?$/);
  if (m) return `#${m[1]}`;
  m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (m) return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
  return v;
}

const STYLES = new Set(['none', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset', 'hidden']);
const SIDES = ['top', 'right', 'bottom', 'left'];

function shorthandColor(value) {
  const tokens = splitTop(value.replace(/\s+/g, ' '), ' ');
  const colors = tokens.filter((t) => !STYLES.has(t.toLowerCase()) && !/^[\d.]/.test(t) && !/^(thin|medium|thick)$/i.test(t));
  return colors.length ? normColor(colors[colors.length - 1]) : 'currentcolor';
}

function sideColors(decl, value) {
  const p = decl.prop;
  if (p === 'border') return Object.fromEntries(SIDES.map((s) => [s, shorthandColor(value)]));
  if (p === 'border-color') {
    const v = splitTop(value.replace(/\s+/g, ' '), ' ').map(normColor);
    const [t, r = t, b = t, l = r] = v;
    return { top: t, right: r, bottom: b, left: l };
  }
  for (const s of SIDES) {
    if (p === `border-${s}`) return { [s]: shorthandColor(value) };
    if (p === `border-${s}-color`) return { [s]: normColor(value) };
  }
  return null;
}

const tokensCss = read('src/styles/tokens.css');
const tokens = {};
for (const rule of parseCss(tokensCss)) for (const d of rule.decls) if (d.prop.startsWith('--')) tokens[d.prop] = d.value;

const sheets = ['src/styles/base.css', 'vendor/ui-kit/kit.css', 'src/admin/members/invite.css'].map((path) => parseCss(read(path)));

function borderColors(node, focused) {
  const hits = [];
  let order = 0;
  for (const sheet of sheets) {
    for (const rule of sheet) {
      for (const selector of rule.selectors) {
        let chain;
        try {
          chain = parseSelector(selector);
        } catch {
          continue;
        }
        if (hasFocusPseudo(chain) && !focused) continue;
        if (!matchChain(node, chain, chain.length - 1)) continue;
        for (const d of rule.decls) hits.push({ d, spec: specificity(chain), order: (order += 1) });
      }
    }
  }
  hits.sort((x, y) => Number(x.d.important) - Number(y.d.important) || x.spec - y.spec || x.order - y.order);
  const colors = {};
  for (const { d } of hits) {
    const set = sideColors(d, resolveVars(d.value, tokens));
    if (set) Object.assign(colors, set);
  }
  return colors;
}

const html = renderInviteDialog({ viewer: OWNER, context: CONTEXT, now: NOW });
const dom = parseHtml(html);
const textareas = [];
const selects = [];
walk(dom, (n) => {
  if (n.tag === 'textarea') textareas.push(n);
  if (n.tag === 'select') selects.push(n);
});

test('Q01 condition: the dialog holds one address field and one Role field, and they show no blue border without focus', () => {
  assert.equal(textareas.length, 1, 'Q01: the dialog has one address field (textarea)');
  assert.equal(selects.length, 1, 'Q01: the dialog has one Role field (select)');
  for (const [name, node] of [['address field', textareas[0]], ['Role field', selects[0]]]) {
    const colors = borderColors(node, false);
    for (const side of SIDES) assert.notEqual(colors[side], BLUE, `Q01: the ${name} has no blue border ${side} without focus`);
  }
});

test('Q01: the address field gets the blue border #2f6fed on focus', () => {
  const colors = borderColors(textareas[0], true);
  for (const side of SIDES) assert.equal(colors[side], BLUE, `Q01: the address field has the blue border on ${side} while it has the focus`);
});

test('Q01: the Role field gets the blue border #2f6fed on focus', () => {
  const colors = borderColors(selects[0], true);
  for (const side of SIDES) assert.equal(colors[side], BLUE, `Q01: the Role field has the blue border on ${side} while it has the focus`);
});
