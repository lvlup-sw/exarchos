/** Q03: an event row has 12px of padding above and below at 720px and wider. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { STYLESHEETS } from '../src/dashboard/shell.js';
import { FIXTURES } from '../src/store/fixtures.js';

const WIDTH = 800;

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function mediaApplies(condition) {
  const parts = condition.toLowerCase().match(/\(([^)]*)\)/g) ?? [];
  for (const part of parts) {
    const m = part.match(/\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/);
    if (!m) continue;
    const n = Number(m[2]);
    if (m[1] === 'min' && !(WIDTH >= n)) return false;
    if (m[1] === 'max' && !(WIDTH <= n)) return false;
  }
  return true;
}

function parseBlocks(css, out, order) {
  let i = 0;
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
    if (prelude.startsWith('@media')) {
      if (mediaApplies(prelude.slice(6))) parseBlocks(body, out, order);
    } else if (!prelude.startsWith('@')) {
      out.push({ selector: prelude, body, order: order.n++ });
    }
    i = j;
  }
}

function parseAttrs(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-\w:.]*)(?:="([^"]*)")?/g)) attrs[m[1]] = m[2] ?? '';
  return attrs;
}

function matchesCompound(compound, element, attrs) {
  if (/:/.test(compound.replace(/\[[^\]]*\]/g, ''))) return null;
  let rest = compound;
  let spec = [0, 0, 0];
  const tagMatch = rest.match(/^[a-zA-Z][\w-]*/);
  if (tagMatch) {
    if (tagMatch[0].toLowerCase() !== element) return null;
    spec[2] += 1;
    rest = rest.slice(tagMatch[0].length);
  }
  const classes = (attrs.class ?? '').split(/\s+/).filter(Boolean);
  for (const m of rest.matchAll(/\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:([~|^$*]?=)"?([^\]"]*)"?)?\]/g)) {
    if (m[1] !== undefined) {
      if (!classes.includes(m[1])) return null;
      spec[1] += 1;
    } else if (m[2] !== undefined) {
      if (attrs.id !== m[2]) return null;
      spec[0] += 1;
    } else {
      if (!(m[3] in attrs)) return null;
      if (m[4] === '=' && attrs[m[3]] !== m[5]) return null;
      spec[1] += 1;
    }
  }
  if (rest.replace(/\.([\w-]+)|#([\w-]+)|\[[^\]]*\]/g, '').trim() !== '') return null;
  return spec;
}

function specOf(selector, element, attrs) {
  const compounds = selector.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean);
  const last = compounds[compounds.length - 1];
  return matchesCompound(last, element, attrs);
}

const sheets = STYLESHEETS.map((href) => stripComments(readFileSync(`src/${href.replace(/^\//, '')}`, 'utf8')));
const allCss = sheets.join('\n');

const vars = {};
for (const sheet of sheets) {
  for (const m of sheet.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) vars[m[1]] = m[2].trim();
}

function resolve(value, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,([^)]*))?\)/g, (_, name, fallback) =>
    resolve(vars[name] ?? fallback ?? '', depth + 1),
  );
}

function px(token) {
  const t = token.trim();
  if (t === '0') return 0;
  const m = t.match(/^(-?[\d.]+)px$/);
  return m ? Number(m[1]) : NaN;
}

function splitValues(value) {
  return resolve(value).trim().split(/\s+/);
}

function rowPadding(rowTag) {
  const attrs = parseAttrs(rowTag.replace(/^<li\s*/, '').replace(/>$/, ''));
  const rules = [];
  const counter = { n: 0 };
  for (const sheet of sheets) parseBlocks(sheet, rules, counter);
  const top = [];
  const bottom = [];
  for (const rule of rules) {
    for (const selector of rule.selector.split(',')) {
      const spec = specOf(selector, 'li', attrs);
      if (!spec) continue;
      let seq = 0;
      for (const decl of rule.body.split(';')) {
        const idx = decl.indexOf(':');
        if (idx < 0) continue;
        const prop = decl.slice(0, idx).trim().toLowerCase();
        const val = decl.slice(idx + 1).replace(/!important/i, '').trim();
        const key = [...spec, rule.order, seq++];
        const v = splitValues(val);
        if (prop === 'padding') {
          const [a, b = a, c = a] = v;
          top.push({ key, px: px(a) });
          bottom.push({ key, px: px(c) });
          void b;
        } else if (prop === 'padding-block') {
          top.push({ key, px: px(v[0]) });
          bottom.push({ key, px: px(v[1] ?? v[0]) });
        } else if (prop === 'padding-top') {
          top.push({ key, px: px(v[0]) });
        } else if (prop === 'padding-bottom') {
          bottom.push({ key, px: px(v[0]) });
        }
      }
    }
  }
  const pick = (list) =>
    list.sort((x, y) => {
      for (let i = 0; i < x.key.length; i += 1) if (x.key[i] !== y.key[i]) return x.key[i] - y.key[i];
      return 0;
    }).at(-1)?.px;
  return { top: pick(top), bottom: pick(bottom) };
}

test('an event row has 12px of padding above and below at 720px and wider', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  const rowTag = html.match(/<li\b[^>]*\bdata-event="[^"]*"[^>]*>/);
  assert.ok(rowTag, 'the demo feed holds an event row li with data-event');
  assert.ok(allCss.length > 0, 'the stylesheets of the page are read');
  const { top, bottom } = rowPadding(rowTag[0]);
  assert.equal(top, 12, 'the event row has 12px of padding above at 720px and wider');
  assert.equal(bottom, 12, 'the event row has 12px of padding below at 720px and wider');
});
