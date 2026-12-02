/** The kind filter of the activity panel. The feed and the event popover read it. */
import { selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}
