/** Check over screen widths: the vertical padding of an event row of the Activity panel is 12px. */
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Parses generated HTML into a light element tree. */
function parseHtml(html) {
  const voids = new Set(['meta', 'link', 'br', 'img', 'input', 'hr', 'path', 'source', 'col', 'area', 'base', 'wbr']);
  const rootNode = { tag: '#root', attrs: {}, children: [], parent: null };
  let cur = rootNode;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) {
      const tag = m[1].toLowerCase();
      let n = cur;
      while (n && n.tag !== tag) n = n.parent;
      if (n && n.parent) cur = n.parent;
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const attrs = {};
      const ar = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let a;
      while ((a = ar.exec(m[3] || ''))) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
      const el = { tag, attrs, children: [], parent: cur };
      cur.children.push(el);
      if (!voids.has(tag) && !m[4]) cur = el;
    }
  }
  return rootNode;
}

function* walk(n) {
  for (const c of n.children) {
    yield c;
    yield* walk(c);
  }
}

/** Splits a compound selector into parts. Returns null for a pseudo state that is not at rest. */
function parseCompound(s) {
  const parts = { tag: null, classes: [], ids: [], attrs: [], pseudos: [] };
  const re = /([a-zA-Z*][a-zA-Z0-9-]*)|\.([a-zA-Z0-9_-]+)|#([a-zA-Z0-9_-]+)|\[\s*([a-zA-Z0-9_-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]|::?([a-zA-Z-]+)(\((?:[^()]|\([^()]*\))*\))?/g;
  let m;
  let pos = 0;
  while ((m = re.exec(s))) {
    if (m.index !== pos) return null;
    pos = re.lastIndex;
    if (m[1]) parts.tag = m[1].toLowerCase();
    else if (m[2]) parts.classes.push(m[2]);
    else if (m[3]) parts.ids.push(m[3]);
    else if (m[4]) parts.attrs.push({ name: m[4].toLowerCase(), op: m[5], val: m[6] ?? m[7] ?? m[8] });
    else if (m[9]) parts.pseudos.push({ name: m[9].toLowerCase(), arg: m[10] ? m[10].slice(1, -1) : null });
  }
  if (pos !== s.length) return null;
  return parts;
}

function elementSiblings(el) {
  return el.parent ? el.parent.children : [el];
}

function matchCompound(el, parts) {
  if (!el || el.tag === '#root') return false;
  if (parts.tag && parts.tag !== '*' && parts.tag !== el.tag) return false;
  const cls = (el.attrs.class || '').split(/\s+/).filter(Boolean);
  for (const c of parts.classes) if (!cls.includes(c)) return false;
  for (const i of parts.ids) if (el.attrs.id !== i) return false;
  for (const a of parts.attrs) {
    if (!(a.name in el.attrs)) return false;
    const v = el.attrs[a.name];
    if (a.op === '=' && v !== a.val) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.val)) return false;
    if (a.op === '^=' && !v.startsWith(a.val)) return false;
    if (a.op === '$=' && !v.endsWith(a.val)) return false;
    if (a.op === '*=' && !v.includes(a.val)) return false;
    if (a.op === '|=' && !(v === a.val || v.startsWith(a.val + '-'))) return false;
  }
  for (const p of parts.pseudos) {
    const sibs = elementSiblings(el);
    const idx = sibs.indexOf(el);
    if (p.name === 'first-child') { if (idx !== 0) return false; }
    else if (p.name === 'last-child') { if (idx !== sibs.length - 1) return false; }
    else if (p.name === 'only-child') { if (sibs.length !== 1) return false; }
    else if (p.name === 'first-of-type') { if (sibs.filter((s) => s.tag === el.tag).indexOf(el) !== 0) return false; }
    else if (p.name === 'not') {
      const inner = splitList(p.arg || '');
      if (inner.some((s) => matchSelector(el, s))) return false;
    } else if (p.name === 'is' || p.name === 'where') {
      const inner = splitList(p.arg || '');
      if (!inner.some((s) => matchSelector(el, s))) return false;
    } else if (p.name === 'nth-child') {
      const arg = (p.arg || '').trim();
      const n = idx + 1;
      if (arg === 'odd' ? n % 2 !== 1 : arg === 'even' ? n % 2 !== 0 : /^\d+$/.test(arg) ? n !== Number(arg) : false) return false;
    } else if (p.name === 'root') { if (el.tag !== 'html') return false; }
    else return false;
  }
  return true;
}

function splitList(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function tokenizeSelector(sel) {
  const toks = [];
  let cur = '';
  let depth = 0;
  const s = sel.trim().replace(/\s*([>+~])\s*/g, '$1');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (ch === '>' || ch === '+' || ch === '~' || /\s/.test(ch))) {
      if (cur) toks.push(cur);
      cur = '';
      if (/\s/.test(ch)) { if (toks.length && !['>', '+', '~', ' '].includes(toks[toks.length - 1])) toks.push(' '); }
      else { if (toks[toks.length - 1] === ' ') toks.pop(); toks.push(ch); }
    } else cur += ch;
  }
  if (cur) toks.push(cur);
  return toks;
}

function matchSelector(el, sel) {
  const toks = tokenizeSelector(sel);
  const comps = [];
  const combs = [];
  for (let i = 0; i < toks.length; i++) {
    if (i % 2 === 0) {
      const p = parseCompound(toks[i]);
      if (!p) return false;
      comps.push(p);
    } else combs.push(toks[i]);
  }
  const rec = (node, ci) => {
    if (!matchCompound(node, comps[ci])) return false;
    if (ci === 0) return true;
    const comb = combs[ci - 1];
    if (comb === '>') return rec(node.parent, ci - 1);
    if (comb === ' ') {
      for (let a = node.parent; a && a.tag !== '#root'; a = a.parent) if (rec(a, ci - 1)) return true;
      return false;
    }
    const sibs = elementSiblings(node);
    const idx = sibs.indexOf(node);
    if (comb === '+') return idx > 0 && rec(sibs[idx - 1], ci - 1);
    if (comb === '~') { for (let k = idx - 1; k >= 0; k--) if (rec(sibs[k], ci - 1)) return true; return false; }
    return false;
  };
  return rec(el, comps.length - 1);
}

function specificity(sel) {
  let a = 0; let b = 0; let c = 0;
  const s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '');
  a += (s.match(/#[a-zA-Z0-9_-]+/g) || []).length;
  b += (s.match(/\.[a-zA-Z0-9_-]+|\[[^\]]*\]|:(?!:)[a-zA-Z-]+/g) || []).length;
  c += (s.replace(/\[[^\]]*\]|\([^)]*\)/g, '').match(/(^|[\s>+~])[a-zA-Z][a-zA-Z0-9-]*/g) || []).length;
  return a * 10000 + b * 100 + c;
}

/** Parses CSS into style rules, each with its media condition. */
function parseCss(css, media, out) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    const body = css.slice(open + 1, j - 1);
    if (prelude.startsWith('@media')) parseCss(body, [...media, prelude.slice(6).trim()], out);
    else if (prelude.startsWith('@supports') || prelude.startsWith('@layer') || prelude.startsWith('@container')) parseCss(body, media, out);
    else if (!prelude.startsWith('@')) {
      const decls = [];
      for (const d of body.split(';')) {
        const k = d.indexOf(':');
        if (k < 0) continue;
        let v = d.slice(k + 1).trim();
        const imp = /!important\s*$/i.test(v);
        v = v.replace(/!important\s*$/i, '').trim();
        decls.push({ prop: d.slice(0, k).trim().toLowerCase(), value: v, important: imp });
      }
      out.push({ selectors: splitList(prelude), media, decls });
    }
    i = j;
  }
  return out;
}

function mediaMatches(q, width) {
  return splitList(q).some((alt) => {
    const a = alt.trim().toLowerCase();
    if (/^not\b/.test(a)) return false;
    const conds = a.split(/\s+and\s+/);
    return conds.every((c) => {
      c = c.trim().replace(/^only\s+/, '');
      if (c === 'screen' || c === 'all') return true;
      if (c === 'print') return false;
      let m = c.match(/^\(\s*(min|max)-width\s*:\s*([\d.]+)(px|rem|em)?\s*\)$/);
      if (m) {
        const v = Number(m[2]) * (m[3] === 'rem' || m[3] === 'em' ? 16 : 1);
        return m[1] === 'min' ? width >= v : width <= v;
      }
      m = c.match(/^\(\s*width\s*(>=|<=|>|<)\s*([\d.]+)(px|rem|em)?\s*\)$/);
      if (m) {
        const v = Number(m[2]) * (m[3] === 'rem' || m[3] === 'em' ? 16 : 1);
        return m[1] === '>=' ? width >= v : m[1] === '<=' ? width <= v : m[1] === '>' ? width > v : width < v;
      }
      m = c.match(/^\(\s*([\d.]+)(px)?\s*(<=|<)\s*width\s*\)$/);
      if (m) return m[3] === '<=' ? width >= Number(m[1]) : width > Number(m[1]);
      return true;
    });
  });
}

function resolveVars(v, vars, depth = 0) {
  if (depth > 20) return v;
  const r = v.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, name, fb) => {
    if (name in vars) return resolveVars(vars[name], vars, depth + 1);
    return fb !== undefined ? fb.trim() : 'UNRESOLVED';
  });
  return r.includes('var(') && r !== v ? resolveVars(r, vars, depth + 1) : r;
}

function toPx(v) {
  const s = String(v).trim().toLowerCase();
  if (s === '0') return 0;
  const m = s.match(/^(-?[\d.]+)(px|rem|em)$/);
  if (!m) return s;
  return Number(m[1]) * (m[2] === 'px' ? 1 : 16);
}

function splitValues(v) {
  return v.trim().split(/\s+(?![^()]*\))/);
}

/** Renders the demo dashboard and computes the vertical padding of an event row at one width. */
export async function observe(root, input) {
  const width = Number(input);
  const preview = await import(pathToFileURL(join(root, 'src/preview.js')).href);
  const html = await preview.renderPreview('demo', {});
  const tree = parseHtml(html);
  const all = [...walk(tree)];
  const panel = all.find((e) => e.attrs['data-panel'] === 'activity');
  if (!panel) return { found: false, reason: 'no Activity panel' };
  const rows = [...walk(panel)].filter((e) => e.tag === 'li' && 'data-event' in e.attrs);
  if (rows.length < 2) return { found: false, reason: 'fewer than two event rows', rows: rows.length };
  const hrefs = all.filter((e) => e.tag === 'link' && /stylesheet/i.test(e.attrs.rel || '')).map((e) => e.attrs.href);
  const rules = [];
  for (const href of hrefs) {
    const p = join(root, 'src', href.replace(/^\//, ''));
    if (!existsSync(p)) continue;
    parseCss(await readFile(p, 'utf8'), [], rules);
  }
  const vars = {};
  for (const r of rules) {
    if (!r.media.every((q) => mediaMatches(q, width))) continue;
    if (!r.selectors.some((s) => s.trim() === ':root' || s.trim() === 'html')) continue;
    for (const d of r.decls) if (d.prop.startsWith('--')) vars[d.prop] = d.value;
  }
  const results = rows.slice(0, 2).map((row) => {
    const cascade = {};
    rules.forEach((r, order) => {
      if (!r.media.every((q) => mediaMatches(q, width))) return;
      let best = -1;
      for (const s of r.selectors) if (matchSelector(row, s)) best = Math.max(best, specificity(s));
      if (best < 0) return;
      for (const d of r.decls) {
        const put = (prop, value) => {
          const key = [d.important ? 1 : 0, best, order];
          const prev = cascade[prop];
          if (!prev || key[0] > prev.key[0] || (key[0] === prev.key[0] && (key[1] > prev.key[1] || (key[1] === prev.key[1] && key[2] >= prev.key[2])))) cascade[prop] = { key, value };
        };
        const v = resolveVars(d.value, vars);
        const parts = splitValues(v);
        if (d.prop === 'padding') {
          const [t, rgt = t, b = t] = parts;
          put('top', t); put('bottom', b); put('left', parts[3] ?? rgt); put('right', rgt);
        } else if (d.prop === 'padding-block') { put('top', parts[0]); put('bottom', parts[1] ?? parts[0]); }
        else if (d.prop === 'padding-top' || d.prop === 'padding-block-start') put('top', v);
        else if (d.prop === 'padding-bottom' || d.prop === 'padding-block-end') put('bottom', v);
      }
    });
    return { top: cascade.top ? toPx(cascade.top.value) : 0, bottom: cascade.bottom ? toPx(cascade.bottom.value) : 0 };
  });
  return { found: true, width, rows: results };
}

/** The answer: at 720px and wider a row has 12px above and below. Below 720px only the sides change, so 12px holds there too. */
export function predicate(input, observed) {
  if (!observed || !observed.found) return false;
  return observed.rows.every((r) => r.top === 12 && r.bottom === 12);
}

/** A width in px from 320 to 1920. */
export function isValid(input) {
  const w = Number(input);
  return Number.isInteger(w) && w >= 320 && w <= 1920;
}
