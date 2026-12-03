/** Check over a domain: the href of each Activity filter chip for each query range and active kind. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RANGES = [null, '24h', '7d'];
const KINDS = [null, 'deploy', 'alert', 'note'];
const FILTERS = ['all', 'deploy', 'alert', 'note'];

/** Builds the page query from the input. */
function queryOf(input) {
  const query = {};
  if (input.range !== null) query.range = input.range;
  if (input.kind !== null) query.kind = input.kind;
  return query;
}

export function isValid(input) {
  return RANGES.includes(input.range) && KINDS.includes(input.kind) && FILTERS.includes(input.filter);
}

export async function observe(root, input) {
  try {
    const { FIXTURES } = await import(pathToFileURL(join(root, 'src/store/fixtures.js')).href);
    const activity = await import(pathToFileURL(join(root, 'src/dashboard/activity.js')).href);
    const filters = activity.feedFilters(FIXTURES.demo(), queryOf(input));
    const found = filters.find((f) => f.id === input.filter);
    return { href: found ? found.href : null, ids: filters.map((f) => f.id) };
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

export function predicate(input, observed) {
  if (!observed || typeof observed.href !== 'string') return false;
  const href = observed.href;
  if (input.filter !== 'all') {
    const want = input.range === null ? `?kind=${input.filter}` : `?range=${input.range}&kind=${input.filter}`;
    return href === want;
  }
  const qIndex = href.indexOf('?');
  const params = new URLSearchParams(qIndex === -1 ? '' : href.slice(qIndex + 1));
  const keys = [...params.keys()];
  if (params.has('kind')) return false;
  if (input.range === null) return keys.length === 0;
  return keys.length === 1 && params.get('range') === input.range;
}
