/** Checks the narrow-layout decision: the Joined column is hidden at a viewport width of 640px and narrower, and shows at 641px and wider. */
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const MEMBERS = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-6', name: 'Wen Zhao', email: 'wen@northwind.example', role: 'viewer', lastActiveAt: '2026-02-08T12:00:00Z', joinedAt: '2025-11-02T15:30:00Z' },
];
const VIEWER = { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' };

function toPx(value, unit) {
  const n = Number(value);
  if (unit === 'em' || unit === 'rem') return n * 16;
  return n;
}

function featureMatches(feature, width) {
  const f = feature.trim().replace(/^\(|\)$/g, '').trim();
  let m = f.match(/^(max|min)-width\s*:\s*([\d.]+)(px|em|rem)?$/);
  if (m) {
    const v = toPx(m[2], m[3]);
    return m[1] === 'max' ? width <= v : width >= v;
  }
  m = f.match(/^width\s*(<=|<|>=|>)\s*([\d.]+)(px|em|rem)?$/);
  if (m) {
    const v = toPx(m[2], m[3]);
    return { '<=': width <= v, '<': width < v, '>=': width >= v, '>': width > v }[m[1]];
  }
  m = f.match(/^([\d.]+)(px|em|rem)?\s*(<=|<|>=|>)\s*width$/);
  if (m) {
    const v = toPx(m[1], m[2]);
    return { '<=': v <= width, '<': v < width, '>=': v >= width, '>': v > width }[m[3]];
  }
  m = f.match(/^([\d.]+)(px|em|rem)?\s*(<=|<)\s*width\s*(<=|<)\s*([\d.]+)(px|em|rem)?$/);
  if (m) {
    const a = toPx(m[1], m[2]);
    const b = toPx(m[5], m[6]);
    const lo = m[3] === '<=' ? a <= width : a < width;
    const hi = m[4] === '<=' ? width <= b : width < b;
    return lo && hi;
  }
  return null;
}

function mediaMatches(query, width) {
  return query.split(',').some((part) => {
    const p = part.trim();
    if (/^not\b/.test(p)) return false;
    const terms = p.split(/\band\b/).map((t) => t.trim()).filter(Boolean);
    return terms.every((t) => {
      if (/^(only\s+)?(screen|all)$/.test(t)) return true;
      if (/^(only\s+)?print$/.test(t)) return false;
      const r = featureMatches(t, width);
      return r === true;
    });
  });
}

function parseBlocks(css, media, out) {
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
    if (prelude.startsWith('@media')) parseBlocks(body, [...media, prelude.slice(6).trim()], out);
    else if (!prelude.startsWith('@')) out.push({ media, selectors: prelude.split(',').map((s) => s.trim()), body });
    i = j;
  }
  return out;
}

function attrsOf(tag) {
  const cls = (tag.match(/class="([^"]*)"/) || [, ''])[1].split(/\s+/).filter(Boolean);
  const attrs = {};
  for (const m of tag.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = m[2];
  return { cls, attrs };
}

function compoundTargets(compound, kind, index, count, el) {
  const tag = (compound.match(/^([a-z]+)/) || [, null])[1];
  if (tag && tag !== kind) return false;
  let pinned = false;
  for (const m of compound.matchAll(/:nth-child\(\s*(\d+)\s*\)/g)) { if (Number(m[1]) !== index + 1) return false; pinned = true; }
  for (const m of compound.matchAll(/:nth-last-child\(\s*(\d+)\s*\)/g)) { if (Number(m[1]) !== count - index) return false; pinned = true; }
  if (/:last-child/.test(compound)) { if (index !== count - 1) return false; pinned = true; }
  if (/:first-child/.test(compound)) return false;
  const classes = [...compound.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  for (const c of classes) if (!el.cls.includes(c)) return false;
  for (const m of compound.matchAll(/\[([\w-]+)(?:([~|^$*]?=)"?([^"\]]*)"?)?\]/g)) {
    const v = el.attrs[m[1]];
    if (v === undefined) return false;
    if (m[2] === '=' && v !== m[3]) return false;
    if (m[2] && m[2] !== '=' && !v.includes(m[3])) return false;
  }
  const distinctive = classes.some((c) => !el.shared.includes(c)) || /\[/.test(compound);
  return pinned || distinctive;
}

export async function observe(root, input) {
  const { renderMembersPage } = await import(pathToFileURL(join(root, 'src/admin/members/page.js')).href);
  const html = renderMembersPage({ viewer: VIEWER, members: MEMBERS, query: '', selection: [], status: 'ready', now: '2026-03-10T12:00:00Z' });
  const table = (html.match(/<table[\s\S]*?<\/table>/) || [''])[0];
  const headRow = (table.match(/<thead[\s\S]*?<\/thead>/) || [''])[0];
  const ths = [...headRow.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)];
  const index = ths.findIndex((m) => m[2].replace(/<[^>]*>/g, '').trim() === 'Joined');
  const bodyRow = (table.match(/<tbody[\s\S]*?<tr\b[^>]*>([\s\S]*?)<\/tr>/) || [, ''])[1];
  const tds = [...bodyRow.matchAll(/<td\b([^>]*)>/g)];
  if (index < 0 || tds.length !== ths.length) return { error: 'no Joined column', index, heads: ths.length, cells: tds.length };
  const thShared = ths.filter((_, k) => k !== index).flatMap((m) => attrsOf(m[1]).cls);
  const tdShared = tds.filter((_, k) => k !== index).flatMap((m) => attrsOf(m[1]).cls);
  const th = { ...attrsOf(ths[index][1]), shared: thShared };
  const td = { ...attrsOf(tds[index][1]), shared: tdShared };
  const css = (await readFile(join(root, 'src/admin/members/page.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = parseBlocks(css, [], []);
  let headHidden = false;
  let bodyHidden = false;
  for (const rule of rules) {
    if (!/(^|;|\s)display\s*:\s*none\b/.test(rule.body)) continue;
    if (!rule.media.every((q) => mediaMatches(q, Number(input.width)))) continue;
    for (const sel of rule.selectors) {
      const parts = sel.split(/\s*[>+~\s]\s*/).filter(Boolean);
      const last = parts[parts.length - 1];
      if (compoundTargets(last, 'th', index, ths.length, th)) headHidden = true;
      if (compoundTargets(last, 'td', index, tds.length, td)) bodyHidden = true;
    }
  }
  return { headHidden, bodyHidden };
}

export function predicate(input, observed) {
  if (!observed || observed.error) return false;
  const hidden = Number(input.width) <= 640;
  return observed.headHidden === hidden && observed.bodyHidden === hidden;
}

export function isValid(input) {
  const w = Number(input.width);
  return Number.isInteger(w) && w >= 320 && w <= 1440;
}
