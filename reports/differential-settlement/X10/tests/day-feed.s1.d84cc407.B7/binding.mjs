/** Check over a domain: each kind chip keeps the range of the query, then adds its kind, with no fragment. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Events of each kind, so each chip has a count. */
const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'e4', kind: 'deploy', at: '2026-05-06T11:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1' },
];

export function isValid(input) {
  return ['24h', '7d'].includes(input.range) && ['deploy', 'alert', 'note'].includes(input.filter)
    && (input.kind === null || ['deploy', 'alert', 'note'].includes(input.kind));
}

export async function observe(root, input) {
  try {
    const { createState } = await import(pathToFileURL(join(root, 'src/store/state.js')).href);
    const { feedFilters } = await import(pathToFileURL(join(root, 'src/dashboard/activity.js')).href);
    const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
    const query = { range: input.range };
    if (input.kind !== null) query.kind = input.kind;
    const filters = await feedFilters(state, query);
    const chip = filters.find((filter) => filter.id === input.filter);
    return { query, href: chip ? chip.href : null };
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

export function predicate(input, observed) {
  if (!observed || typeof observed.href !== 'string') return false;
  return observed.href === `?range=${input.range}&kind=${input.filter}`;
}
