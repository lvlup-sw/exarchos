import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

function cssFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...cssFiles(path));
    else if (name.endsWith('.css') && name !== 'tokens.css') out.push(path);
  }
  return out;
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function tokens() {
  const map = {};
  const text = stripComments(readFileSync('src/tokens.css', 'utf8'));
  for (const m of text.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) map[m[1]] = m[2].trim();
  return map;
}

function resolve(value, map, depth = 0) {
  if (depth > 10) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, name, fallback) =>
    map[name] !== undefined ? resolve(map[name], map, depth + 1) : (fallback ?? '').trim(),
  );
}

function toHex(value) {
  const v = value.trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3})$/);
  if (m) return '#' + [...m[1]].map((c) => c + c).join('');
  m = v.match(/^#([0-9a-f]{6})(?:ff)?$/);
  if (m) return '#' + m[1];
  m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/);
  if (m) return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  return v;
}

function isRowHoverSelector(selector) {
  const sel = selector.trim();
  const compounds = sel.split(/\s*[>+~]\s*|\s+/);
  const last = compounds[compounds.length - 1];
  if (!last.includes(':hover')) return false;
  const subject = last.replace(/:hover/g, '');
  return /dash-activity__event(?![\w-])/.test(subject) || /\[data-event\b/.test(subject);
}

function hoverBackgrounds() {
  const map = tokens();
  const found = [];
  for (const file of cssFiles('src')) {
    const text = stripComments(readFileSync(file, 'utf8'));
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].split(',').some(isRowHoverSelector)) continue;
      for (const decl of m[2].split(';')) {
        const idx = decl.indexOf(':');
        if (idx < 0) continue;
        const prop = decl.slice(0, idx).trim().toLowerCase();
        if (prop !== 'background' && prop !== 'background-color') continue;
        const value = resolve(decl.slice(idx + 1).replace(/!important/i, '').trim(), map);
        const colour = value.split(/\s+(?![^(]*\))/).map(toHex).find((p) => p.startsWith('#')) ?? toHex(value);
        found.push({ file, colour });
      }
    }
  }
  return found;
}

test('an event row has the background #f6f8fa with the pointer over it', () => {
  const found = hoverBackgrounds();
  assert.ok(found.length > 0, 'the event row has a :hover rule that sets its background');
  assert.equal(found.at(-1).colour, '#f6f8fa', 'the event row background on hover is #f6f8fa');
});
