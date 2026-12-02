/**
 * The query helpers of the activity panel: the active filter of a query and the links that keep a query.
 * The filters, the event titles and the event popover build their links here, so each link keeps the page state.
 */
import { selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/**
 * Returns the address of a query without the dropped names. Each other parameter keeps its order.
 * `last` is a pair of a name and a value that goes to the end, or `null` for no such pair.
 */
export function queryHref(query, dropped, last = null) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!dropped.includes(name)) params.append(name, value);
  }
  if (last !== null) params.append(last[0], last[1]);
  return `?${params.toString()}`;
}
