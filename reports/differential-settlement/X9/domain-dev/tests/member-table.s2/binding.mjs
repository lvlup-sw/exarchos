import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NOW = '2026-03-10T12:00:00Z';

const POOL = [
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-2', name: 'Arjun Mehta', email: 'arjun@northwind.example', role: 'admin', lastActiveAt: '2026-03-09T08:00:00Z', joinedAt: '2024-06-01T09:00:00Z' },
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'viewer', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

const VIEWERS = { owner: { id: 'm-1', role: 'owner' }, admin: { id: 'm-2', role: 'admin' }, member: { id: 'm-4', role: 'member' } };

function stateOf(input) {
  const members = POOL.slice(0, Number(input.teamSize));
  const selection = POOL.slice(0, Number(input.selected)).map((member) => member.id);
  return { viewer: VIEWERS[input.viewerRole], members, query: input.query, selection, status: 'loading', now: NOW };
}

function elementEnd(html, start) {
  const tag = /^<([a-zA-Z0-9]+)/.exec(html.slice(start))[1].toLowerCase();
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = start;
  let depth = 0;
  let match;
  while ((match = re.exec(html)) !== null) {
    if (match[1] === '/') depth -= 1;
    else depth += 1;
    if (depth === 0) return re.lastIndex;
  }
  return html.length;
}

export async function observe(root, input) {
  const page = await import(pathToFileURL(join(root, 'src/admin/members/page.js')).href);
  const html = String(page.renderMembersPage(stateOf(input)));
  const headEnd = html.indexOf('</header>');
  let below = headEnd === -1 ? html : html.slice(headEnd + '</header>'.length);
  below = below.replace(/<\/section>\s*$/, '');
  const banners = [];
  const re = /<[a-zA-Z0-9]+\b[^>]*data-kit="banner"[^>]*>/g;
  let match;
  let rest = below;
  while ((match = re.exec(rest)) !== null) {
    const end = elementEnd(rest, match.index);
    const chunk = rest.slice(match.index, end);
    banners.push({ role: (/role="([^"]*)"/.exec(match[0]) ?? [])[1] ?? null, text: chunk.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() });
    rest = rest.slice(0, match.index) + rest.slice(end);
    re.lastIndex = match.index;
  }
  const leftover = rest;
  return {
    banners,
    hasTable: /<table\b/i.test(leftover) || /id="members-table"/.test(leftover),
    hasRow: /data-member-id=/.test(leftover),
    hasControl: /<(input|button|select|textarea)\b/i.test(leftover),
    hasHeading: /<h[1-6]\b/i.test(leftover),
    leftoverText: leftover.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  };
}

export function predicate(input, observed) {
  if (observed.banners.length !== 1) return false;
  const [only] = observed.banners;
  if (only.role !== 'status') return false;
  if (!only.text.startsWith('Loading members')) return false;
  if (observed.hasTable || observed.hasRow || observed.hasControl || observed.hasHeading) return false;
  return observed.leftoverText === '';
}

export function isValid(input) {
  return Number(input.selected) <= Number(input.teamSize) && Object.hasOwn(VIEWERS, input.viewerRole);
}
