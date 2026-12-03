/**
 * The query helpers of the activity panel. The panel and the event popover read the filter
 * of a query and write the links of the panel with them.
 */
import { selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/**
 * Returns the address of a query. It keeps each parameter in its order, but not the dropped names.
 * `last` is a name and a value that go after the others, or `null`.
 */
export function queryHref(query, dropped, last = null) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!dropped.includes(name)) params.append(name, value);
  }
  if (last !== null) params.append(last[0], last[1]);
  return `?${params.toString()}`;
}
