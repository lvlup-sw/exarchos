/** Q10: at 720px and wider the popover of the open event is 320px wide. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { STYLESHEETS } from '../src/dashboard/shell.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'ev-1', kind: 'note', at: '2026-03-11T13:20:00Z', actor: 'Ana Lima', title: 'Reverted the flag', detail: 'Short detail.', services: ['checkout'] },
  { id: 'ev-104', kind: 'deploy', at: '2026-03-11T13:20:00Z', actor: 'Mira Okafor', title: 'Deployed checkout 5.3.0', detail: 'Sends the retry logic to each region.', services: ['checkout', 'billing-api', 'api-gateway', 'cart', 'search'] },
];

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Parses CSS into flat rules { media, selectors, decls } with the media prelude of the enclosing at-rule. */
function parseRules(css, media = '') {
  const rules = [];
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
    const body = css.slice(open + 1, j - 1);
    if (prelude.startsWith('@media')) rules.push(...parseRules(body, `${media} and ${prelude.slice(6).trim()}`));
    else if (!prelude.startsWith('@')) rules.push({ media, selectors: prelude.split(',').map((s) => s.trim()), decls: body });
    i = j;
  }
  return rules;
}

/** True when every media prelude that encloses a rule holds at this viewport width. */
function mediaHolds(media, width) {
  if (media === '') return true;
  const parts = media.split(/\s+and\s+/).map((p) => p.trim()).filter((p) => p !== '' && p !== 'screen' && p !== 'all');
  return parts.every((part) => {
    const m = /^\(\s*(min|max)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(part);
    if (!m) return false;
    return m[1] === 'min' ? width >= Number(m[2]) : width <= Number(m[2]);
  });
}

const sheets = STYLESHEETS.map((href) => stripComments(readFileSync(`src${href}`, 'utf8')));
const allRules = sheets.flatMap((css) => parseRules(css));

const tokens = {};
for (const rule of allRules) {
  if (!rule.selectors.includes(':root')) continue;
  for (const m of rule.decls.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens[m[1]] = m[2].trim();
}

function resolve(value, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, name, fallback) => resolve(tokens[name] ?? fallback ?? '', depth + 1));
}

function toPx(value) {
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(value.trim().toLowerCase());
  return m ? Number(m[1]) : value.trim().toLowerCase();
}

/** Returns the popover element's opening tag, with its classes. */
function popoverTag() {
  const state = createState({ now: '2026-03-12T09:00:00Z', workspace: { utcOffsetMinutes: 120 }, activity: { status: 'ready', events: EVENTS } });
  const html = renderActivity(state, { event: 'ev-104' });
  const tag = /<[a-z]+\b[^>]*data-popover="event"[^>]*>/.exec(html);
  assert.ok(tag, 'the open event must render a popover with data-popover="event"');
  return tag[0];
}

/** Returns the width declarations that reach the popover at one viewport width, in cascade order. */
function widthsAt(viewport) {
  const tag = popoverTag();
  const classes = (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/).filter(Boolean);
  assert.ok(classes.length > 0, 'the popover must carry the class of the kit popover');
  const found = [];
  for (const rule of allRules) {
    if (!mediaHolds(rule.media, viewport)) continue;
    const hit = rule.selectors.some((selector) => {
      const last = selector.split(/[\s>+~]+/).filter(Boolean).at(-1) ?? '';
      if (/:(hover|focus|focus-visible|active|not|first|last|nth)/.test(last)) return false;
      const lastClasses = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
      const matchesClass = lastClasses.length > 0 && lastClasses.every((c) => classes.includes(c));
      const matchesAttr = /\[data-popover=["']?event["']?\]/.test(last);
      const otherAttr = /\[(?!data-popover)/.test(last);
      return (matchesClass || matchesAttr) && !otherAttr;
    });
    if (!hit) continue;
    for (const m of rule.decls.matchAll(/(?:^|;|\s)width\s*:\s*([^;]+?)\s*(?:;|$)/g)) found.push(toPx(resolve(m[1])));
  }
  return found;
}

for (const viewport of [720, 1024, 1440]) {
  test(`the popover is 320px wide at a viewport of ${viewport}px`, () => {
    const widths = widthsAt(viewport);
    assert.ok(widths.length > 0, `Q10: a rule must set the width of the popover at ${viewport}px`);
    assert.equal(widths.at(-1), 320, `Q10: the popover is 320px wide at ${viewport}px, got ${widths.at(-1)}`);
  });
}
