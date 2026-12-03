import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'e4', kind: 'deploy', at: '2026-05-06T11:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1' },
];

const FILTERS = ['all', 'deploy', 'alert', 'note'];

export function isValid(input) {
  return input && ['24h', '7d'].includes(input.range) && (input.kind === null || ['deploy', 'alert', 'note'].includes(input.kind));
}

export async function observe(root, input) {
  const { createState } = await import(pathToFileURL(join(root, 'src/store/state.js')).href);
  const { feedFilters } = await import(pathToFileURL(join(root, 'src/dashboard/activity.js')).href);
  const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
  const query = { range: input.range };
  if (input.kind !== null) query.kind = input.kind;
  const filters = feedFilters(state, query);
  const out = {};
  for (const f of filters) {
    const href = String(f.href);
    const at = href.indexOf('?');
    const params = at < 0 ? [] : [...new URLSearchParams(href.slice(at + 1)).entries()];
    out[f.id] = { href, params };
  }
  return out;
}

export function predicate(input, observed) {
  if (!observed || typeof observed !== 'object') return false;
  for (const id of FILTERS) {
    const got = observed[id];
    if (!got) return false;
    const want = id === 'all' ? [['range', input.range]] : [['range', input.range], ['kind', id]];
    const have = [...got.params].sort((a, b) => a[0].localeCompare(b[0]));
    const need = [...want].sort((a, b) => a[0].localeCompare(b[0]));
    if (JSON.stringify(have) !== JSON.stringify(need)) return false;
  }
  return true;
}
