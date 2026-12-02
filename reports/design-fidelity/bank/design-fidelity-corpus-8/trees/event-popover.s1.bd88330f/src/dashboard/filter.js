/** The kind filter of the activity panel, which the panel and the event popover share. */
import { selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}
