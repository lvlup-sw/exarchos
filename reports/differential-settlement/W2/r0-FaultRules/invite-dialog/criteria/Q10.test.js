/** Q10: the dialog has max-width 480px, padding 24px and corner radius 12px. */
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

const read = (path) => readFileSync(path, 'utf8');

function parseTokens(css) {
  const tokens = {};
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) tokens[m[1]] = m[2].trim();
  return tokens;
}

function resolve(value, tokens, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (all, name, fallback) => {
    const found = tokens[name] ?? fallback;
    return found === undefined ? all : resolve(found.trim(), tokens, depth + 1);
  });
}

function topLevelRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const selector = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth++;
      else if (text[j] === '}') depth--;
      j++;
    }
    const body = text.slice(open + 1, j - 1);
    if (!selector.startsWith('@')) rules.push({ selector, body });
    i = j;
  }
  return rules;
}

function declarations(body) {
  const out = [];
  for (const part of body.split(';')) {
    const k = part.indexOf(':');
    if (k < 0) continue;
    out.push([part.slice(0, k).trim().toLowerCase(), part.slice(k + 1).trim()]);
  }
  return out;
}

function px(text) {
  const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(text.trim());
  if (!m) return null;
  if (!m[2] && Number(m[1]) !== 0) return null;
  return Number(m[1]);
}

function expand4(value) {
  const v = value.trim().split(/\s+/);
  if (v.length === 1) return [v[0], v[0], v[0], v[0]];
  if (v.length === 2) return [v[0], v[1], v[0], v[1]];
  if (v.length === 3) return [v[0], v[1], v[2], v[1]];
  return v.slice(0, 4);
}

function dialogElement(html) {
  const tags = [...html.matchAll(/<[a-z][^>]*>/gi)].map((m) => m[0]);
  const tag = tags.find((t) => /data-kit="dialog"/.test(t)) ?? tags.find((t) => /role="dialog"/.test(t));
  assert.ok(tag, 'Q10: the rendered dialog has a dialog element');
  const classes = (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/).filter(Boolean);
  const id = /\sid="([^"]*)"/.exec(tag)?.[1] ?? '';
  return { classes, id, tag };
}

function matchesSubject(selector, el) {
  const subject = selector.trim().split(/[\s>+~]+/).pop();
  if (/:/.test(subject.replace(/\[[^\]]*\]/g, ''))) return null;
  const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const ids = [...subject.matchAll(/#([\w-]+)/g)].map((m) => m[1]);
  const attrs = [...subject.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)];
  const tagName = /^[a-z][\w-]*/i.exec(subject)?.[0];
  if (tagName && tagName !== 'div') return null;
  if (!classes.every((c) => el.classes.includes(c))) return null;
  if (!ids.every((d) => d === el.id)) return null;
  for (const a of attrs) {
    const re = new RegExp(`\\s${a[1]}(?:="([^"]*)")?(?=[\\s>])`);
    const m = re.exec(el.tag);
    if (!m) return null;
    if (a[2] !== undefined && m[1] !== a[2]) return null;
  }
  if (!classes.length && !ids.length && !attrs.length && !tagName) return null;
  return ids.length * 100 + (classes.length + attrs.length) * 10 + (tagName ? 1 : 0);
}

function computedBox(el) {
  const tokens = parseTokens(read('src/styles/tokens.css'));
  const sheets = ['vendor/ui-kit/kit.css', 'src/admin/members/invite.css'];
  const applied = [];
  let order = 0;
  for (const sheet of sheets) {
    for (const rule of topLevelRules(read(sheet))) {
      for (const sel of rule.selector.split(',')) {
        const spec = matchesSubject(sel, el);
        if (spec === null) continue;
        for (const [prop, raw] of declarations(rule.body)) {
          applied.push({ prop, value: resolve(raw, tokens), spec, order: order++ });
        }
      }
    }
  }
  const final = {};
  const set = (prop, value, spec, ord) => {
    const cur = final[prop];
    if (!cur || spec > cur.spec || (spec === cur.spec && ord > cur.ord)) final[prop] = { value, spec, ord };
  };
  for (const a of applied) {
    if (a.prop === 'padding') {
      const [t, r, b, l] = expand4(a.value);
      set('padding-top', t, a.spec, a.order);
      set('padding-right', r, a.spec, a.order);
      set('padding-bottom', b, a.spec, a.order);
      set('padding-left', l, a.spec, a.order);
    } else if (a.prop === 'padding-block' || a.prop === 'padding-inline') {
      const [s, e = s] = a.value.split(/\s+/);
      const names = a.prop === 'padding-block' ? ['padding-top', 'padding-bottom'] : ['padding-left', 'padding-right'];
      set(names[0], s, a.spec, a.order);
      set(names[1], e, a.spec, a.order);
    } else if (a.prop === 'border-radius') {
      const [tl, tr, br, bl] = expand4(a.value.split('/')[0]);
      set('radius-tl', tl, a.spec, a.order);
      set('radius-tr', tr, a.spec, a.order);
      set('radius-br', br, a.spec, a.order);
      set('radius-bl', bl, a.spec, a.order);
    } else {
      set(a.prop, a.value, a.spec, a.order);
    }
  }
  return Object.fromEntries(Object.entries(final).map(([k, v]) => [k, v.value]));
}

test('Q10: the dialog has max-width 480px, padding 24px and corner radius 12px', () => {
  const html = renderInviteDialog({ viewer: OWNER, context: CONTEXT, now: NOW });
  assert.ok(html.includes('id="invite-form"'), 'Q10: the dialog under test renders the invite form');
  const box = computedBox(dialogElement(html));
  assert.equal(px(box['max-width'] ?? ''), 480, `Q10: dialog max-width is 480px (got ${box['max-width']})`);
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.equal(px(box[`padding-${side}`] ?? ''), 24, `Q10: dialog padding-${side} is 24px (got ${box[`padding-${side}`]})`);
  }
  for (const corner of ['tl', 'tr', 'br', 'bl']) {
    assert.equal(px(box[`radius-${corner}`] ?? ''), 12, `Q10: dialog corner radius ${corner} is 12px (got ${box[`radius-${corner}`]})`);
  }
});
