/** Q07: an event title with the keyboard focus on it has the colour #0969da. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { STYLESHEETS } from '../src/dashboard/shell.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
];

const AT_REST = '#1f2328';
const FOCUS = '#0969da';

function normalizeColor(raw) {
  const value = String(raw).trim().toLowerCase().replace(/\s*!important$/, '');
  let m = value.match(/^#([0-9a-f]{3})$/);
  if (m) return '#' + [...m[1]].map((c) => c + c).join('');
  m = value.match(/^#([0-9a-f]{6})$/);
  if (m) return value;
  m = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (m) return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  return value;
}

const css = STYLESHEETS.map((href) => readFileSync(`src${href}`, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

const tokens = {};
for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) tokens[m[1]] = m[2].trim();

function resolve(value, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, name, fallback) => {
    if (name in tokens) return resolve(tokens[name], depth + 1);
    return fallback === undefined ? '' : resolve(fallback.trim(), depth + 1);
  });
}

const html = renderActivity(createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } }), {});
const anchor = html.match(/<a\b[^>]*data-part=["']title["'][^>]*>/);

function titleClasses() {
  const m = anchor[0].match(/\sclass=(?:"([^"]*)"|'([^']*)')/);
  return m ? (m[1] ?? m[2]).split(/\s+/).filter(Boolean) : [];
}

function compoundMatchesTitle(compound, classes) {
  const tag = compound.match(/^[a-z][a-z0-9]*/i);
  if (tag && tag[0].toLowerCase() !== 'a') return false;
  for (const m of compound.matchAll(/\.([\w-]+)/g)) if (!classes.includes(m[1])) return false;
  for (const m of compound.matchAll(/\[([^\]]+)\]/g)) {
    const attr = m[1].replace(/["']/g, '').replace(/\s/g, '');
    if (attr !== 'data-part=title' && attr !== 'href' && !attr.startsWith('href^=') && attr !== 'data-part') return false;
  }
  if (/#[\w-]+/.test(compound.replace(/\[[^\]]*\]/g, ''))) return false;
  return true;
}

function focusColorRules(classes) {
  const found = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1].trim().split(',').map((s) => s.trim()).filter((s) => !s.startsWith('@'));
    const decls = m[2].split(';').map((d) => d.trim()).filter(Boolean);
    const colorDecl = decls.filter((d) => /^color\s*:/i.test(d)).pop();
    if (!colorDecl) continue;
    for (const selector of selectors) {
      if (!/:focus(?:-visible)?\b/.test(selector)) continue;
      if (/:not\(\s*:focus/.test(selector)) continue;
      const last = selector.split(/\s*[>+~]\s*|\s+/).pop();
      const compound = last.replace(/:focus(?:-visible)?\b|:hover\b|:active\b|:is\([^)]*\)/g, '');
      if (!compoundMatchesTitle(compound, classes)) continue;
      found.push(colorDecl.replace(/^color\s*:/i, '').trim());
    }
  }
  return found;
}

test('Q07 the condition holds: the panel renders an event title link', () => {
  assert.ok(anchor, 'the panel has no a[data-part="title"], so the focused-title condition cannot be built');
  assert.ok(html.includes('Deployed search 1.4.0'), 'the event title text is not in the panel');
});

test('Q07 an event title with the keyboard focus has the colour #0969da', () => {
  assert.ok(anchor, 'no event title link to read');
  const rules = focusColorRules(titleClasses());
  assert.ok(rules.length > 0, 'decision Q07: no CSS rule sets a colour on the event title in the :focus or :focus-visible state');
  const colour = normalizeColor(resolve(rules[rules.length - 1]));
  assert.equal(colour, FOCUS, `decision Q07: the focused event title has colour ${colour}, not ${FOCUS}`);
  assert.notEqual(colour, AT_REST, 'decision Q07: the focused title keeps the colour of rest');
});
