/**
 * The query of the activity feed: the filter that it names and the links that change it.
 * The activity panel and the event popover read a query in the same way through this module.
 */
import { selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/**
 * Returns the address of the page with a changed query. It keeps each parameter that `dropped`
 * does not name, in its order. Then it puts the `last` parameter, a name and a value, if there is one.
 */
export function queryHref(query, dropped, last = null) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!dropped.includes(name)) params.append(name, value);
  }
  if (last !== null) params.append(last.name, last.value);
  return `?${params.toString()}`;
}
