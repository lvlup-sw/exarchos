/** Q03: the Joined column is hidden at 640px and narrower, and shows at 641px. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CSS = readFileSync('src/admin/members/page.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Returns each media block of the stylesheet as a prelude and a body. */
function mediaBlocks(css) {
  const blocks = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf('@media', from);
    if (at === -1) return blocks;
    const open = css.indexOf('{', at);
    let depth = 1;
    let i = open + 1;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push({ prelude: css.slice(at + 6, open).trim().toLowerCase(), body: css.slice(open + 1, i - 1) });
    from = i;
  }
}

/** Converts a CSS length of a media feature to a px number. */
function px(value, unit) {
  const n = Number(value);
  return unit === 'em' || unit === 'rem' ? n * 16 : n;
}

/** Tells whether one parenthesised width feature holds at a viewport width. */
function featureHolds(feature, width) {
  const L = '([\\d.]+)\\s*(px|em|rem)?';
  let m;
  if ((m = feature.match(new RegExp(`^max-width\\s*:\\s*${L}$`)))) return width <= px(m[1], m[2]);
  if ((m = feature.match(new RegExp(`^min-width\\s*:\\s*${L}$`)))) return width >= px(m[1], m[2]);
  if ((m = feature.match(new RegExp(`^width\\s*(<=|>=|<|>)\\s*${L}$`)))) {
    const v = px(m[2], m[3]);
    return { '<=': width <= v, '>=': width >= v, '<': width < v, '>': width > v }[m[1]];
  }
  if ((m = feature.match(new RegExp(`^${L}\\s*(<=|<)\\s*width$`)))) {
    const v = px(m[1], m[2]);
    return m[3] === '<=' ? v <= width : v < width;
  }
  if ((m = feature.match(new RegExp(`^${L}\\s*(<=|<)\\s*width\\s*(<=|<)\\s*${L}$`)))) {
    const lo = px(m[1], m[2]);
    const hi = px(m[5], m[6]);
    return (m[3] === '<=' ? lo <= width : lo < width) && (m[4] === '<=' ? width <= hi : width < hi);
  }
  throw new Error(`Unsupported media feature: (${feature})`);
}

/** Tells whether a media prelude applies at a viewport width. */
function applies(prelude, width) {
  return prelude.split(',').some((query) => {
    const features = [...query.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim());
    return features.length > 0 && features.every((f) => featureHolds(f, width));
  });
}

const BLOCKS = mediaBlocks(CSS).filter((b) => /display\s*:\s*none/.test(b.body));

test('Q03 the narrow layout hides the Joined column in one media query that holds display: none', () => {
  assert.equal(BLOCKS.length >= 1, true, 'a media query of page.css must hide the Joined column with display: none');
});

test('Q03 the Joined column is hidden at 640px', () => {
  assert.ok(BLOCKS.some((b) => applies(b.prelude, 640)), 'at a 640px viewport the media query with display: none must apply');
});

test('Q03 the Joined column is hidden at 600px and 320px', () => {
  for (const w of [600, 320]) {
    assert.ok(BLOCKS.some((b) => applies(b.prelude, w)), `at ${w}px the media query with display: none must apply`);
  }
});

test('Q03 the Joined column shows at 641px and wider', () => {
  for (const w of [641, 700, 1024]) {
    assert.ok(!BLOCKS.some((b) => applies(b.prelude, w)), `at ${w}px no media query with display: none may apply`);
  }
});

test('Q03 the display: none rule is not in the default layout outside a media query', () => {
  let outside = CSS;
  for (const b of mediaBlocks(CSS)) outside = outside.replace(b.body, '');
  assert.ok(!/display\s*:\s*none/.test(outside), 'the wide layout must show every column by default');
});
