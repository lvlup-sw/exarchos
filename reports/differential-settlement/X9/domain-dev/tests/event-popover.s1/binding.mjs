/** Checks the width of the event popover of the Activity panel at each screen width. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** Returns the chain of elements from the root to the first element that has data-popover="event". */
function popoverChain(html) {
  const stack = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;
  while ((m = re.exec(html))) {
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.map((e) => e.tag).lastIndexOf(tag);
      if (i >= 0) stack.length = i;
      continue;
    }
    const attrs = {};
    const ar = /([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a;
    const src = m[3].replace(/\/\s*$/, '');
    while ((a = ar.exec(src))) attrs[a[1].toLowerCase()] = (a[2] ?? a[3] ?? a[4] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const el = { tag, attrs, classes: (attrs.class || '').split(/\s+/).filter(Boolean) };
    if (attrs['data-popover'] === 'event') return [...stack, el];
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(el);
  }
  return null;
}

/** Returns true when one compound selector matches one element. A pseudo-class of user action never matches. */
function matchCompound(sel, el) {
  if (/:(hover|focus|focus-visible|focus-within|active|visited|target)\b/.test(sel)) return false;
  const s = sel.replace(/::?[\w-]+(\([^)]*\))?/g, (p) => (p.startsWith(':not') || p.startsWith(':is') || p.startsWith(':where') ? p : ''));
  const parts = s.match(/\[[^\]]*\]|\.[\w-]+|#[\w-]+|:[\w-]+\([^)]*\)|\*|[a-zA-Z][\w-]*/g) || [];
  for (const p of parts) {
    if (p === '*') continue;
    if (p[0] === '.') { if (!el.classes.includes(p.slice(1))) return false; }
    else if (p[0] === '#') { if (el.attrs.id !== p.slice(1)) return false; }
    else if (p[0] === '[') {
      const am = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\s*\]$/.exec(p);
      if (!am) return false;
      const v = el.attrs[am[1].toLowerCase()];
      if (v === undefined) return false;
      const want = am[3] ?? am[4] ?? am[5];
      if (am[2] === '=' && v !== want) return false;
      if (am[2] === '~=' && !v.split(/\s+/).includes(want)) return false;
      if (am[2] === '^=' && !v.startsWith(want)) return false;
      if (am[2] === '$=' && !v.endsWith(want)) return false;
      if (am[2] === '*=' && !v.includes(want)) return false;
    } else if (p[0] === ':') {
      const inner = /^:(not|is|where)\((.*)\)$/.exec(p);
      if (!inner) return false;
      const any = inner[2].split(',').some((x) => matchCompound(x.trim(), el));
      if (inner[1] === 'not' ? any : !any) return false;
    } else if (p.toLowerCase() !== el.tag) return false;
  }
  return true;
}

/** Returns true when a complex selector matches the last element of the chain. */
function matchSelector(selector, chain) {
  const tokens = selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
  const go = (ti, ci) => {
    if (!matchCompound(tokens[ti], chain[ci])) return false;
    if (ti === 0) return true;
    if (tokens[ti - 1] === '>') return ci > 0 && go(ti - 2, ci - 1);
    for (let k = ci - 1; k >= 0; k--) if (go(ti - 1, k)) return true;
    return false;
  };
  return go(tokens.length - 1, chain.length - 1);
}

/** Returns the specificity of a selector as one number. */
function specificity(selector) {
  const s = selector.replace(/:(where)\([^)]*\)/g, '');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const cls = (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!not|is)[\w-]+/g) || []).length;
  const tags = (s.replace(/\[[^\]]*\]|\([^)]*\)/g, '').match(/(^|[\s>+~(])[a-zA-Z][\w-]*/g) || []).length;
  return ids * 10000 + cls * 100 + tags;
}

/** Returns true when a media query holds at this viewport width. */
function mediaHolds(query, width) {
  return query.split(',').some((q) => {
    let ok = true;
    for (const m of q.matchAll(/\(\s*(min|max)-width\s*:\s*([\d.]+)(px|em|rem)?\s*\)/g)) {
      const v = Number(m[2]) * (m[3] === 'em' || m[3] === 'rem' ? 16 : 1);
      if (m[1] === 'min' && !(width >= v)) ok = false;
      if (m[1] === 'max' && !(width <= v)) ok = false;
    }
    for (const m of q.matchAll(/\(\s*width\s*(>=|<=|>|<)\s*([\d.]+)px\s*\)/g)) {
      const v = Number(m[2]);
      if (!({ '>=': width >= v, '<=': width <= v, '>': width > v, '<': width < v })[m[1]]) ok = false;
    }
    return ok;
  });
}

/** Returns the flat rules of a stylesheet that hold at this width, in source order. */
function rulesOf(css, width) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (src, active) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open < 0) break;
      const prelude = src.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      const body = src.slice(open + 1, j - 1);
      if (prelude.startsWith('@media')) walk(body, active && mediaHolds(prelude.slice(6), width));
      else if (prelude.startsWith('@')) { if (/^@(supports|layer)/.test(prelude)) walk(body, active); }
      else if (active) out.push({ selectors: prelude.split(','), body });
      i = j;
    }
  };
  walk(text, true);
  return out;
}

/** Returns the declarations of a rule body. */
function decls(body) {
  const out = [];
  for (const d of body.split(';')) {
    const k = d.indexOf(':');
    if (k < 0) continue;
    let value = d.slice(k + 1).trim();
    const important = /!important$/.test(value);
    value = value.replace(/\s*!important$/, '');
    out.push({ prop: d.slice(0, k).trim().toLowerCase(), value, important });
  }
  return out;
}

/** Returns the cascaded value of one property for the last element of the chain. */
function cascade(rules, chain, prop) {
  let best = null;
  rules.forEach((r, order) => {
    for (const sel of r.selectors) {
      if (!matchSelector(sel, chain)) continue;
      for (const d of decls(r.body)) {
        if (d.prop !== prop) continue;
        const key = [d.important ? 1 : 0, specificity(sel), order];
        if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && (key[1] > best.key[1] || (key[1] === best.key[1] && key[2] >= best.key[2])))) best = { key, value: d.value };
      }
    }
  });
  return best ? best.value : null;
}

/** Follows each var() to its final value. */
function resolveVars(value, vars, depth = 0) {
  if (value == null || depth > 10) return value;
  const out = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_, n, fb) => (vars[n] ?? fb ?? ''));
  return out === value ? value.trim() : resolveVars(out, vars, depth + 1);
}

/** Renders the demo page with ev-104 open and reads the width of the popover at the given viewport width. */
export async function observe(root, input) {
  const width = Number(input);
  const { renderPreview } = await import(pathToFileURL(join(root, 'src/preview.js')).href);
  const html = renderPreview('demo', { event: 'ev-104' });
  const chain = popoverChain(html);
  if (!chain) return { popover: false, width: null };
  const shell = await readFile(join(root, 'src/dashboard/shell.js'), 'utf8');
  const list = /STYLESHEETS\s*=\s*\[([^\]]*)\]/.exec(shell);
  const sheets = list ? [...list[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
  const rules = [];
  for (const href of sheets) rules.push(...rulesOf(await readFile(join(root, 'src', href), 'utf8'), width));
  const rootChain = [{ tag: 'html', attrs: {}, classes: [] }];
  const vars = {};
  for (const r of rules) {
    if (!r.selectors.some((s) => s.trim() === ':root' || s.trim() === 'html')) continue;
    for (const d of decls(r.body)) if (d.prop.startsWith('--')) vars[d.prop] = d.value;
  }
  void rootChain;
  const raw = cascade(rules, chain, 'width');
  const resolved = resolveVars(raw, vars);
  const px = resolved && /^-?[\d.]+px$/.test(resolved) ? Number.parseFloat(resolved) : null;
  return { popover: true, width: resolved ?? 'auto', px };
}

/** At 720px and wider the popover is 320px wide. Below 720px it has no fixed width. */
export function predicate(input, observed) {
  if (!observed || !observed.popover) return false;
  if (Number(input) >= 720) return observed.px === 320;
  return observed.px === null;
}

/** A screen width is a positive integer. */
export function isValid(input) {
  return Number.isInteger(Number(input)) && Number(input) >= 1;
}
