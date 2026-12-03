/** The query helpers of the dashboard: the kind filter of the query and the links that keep it. */
import { selectKinds, selectRange } from '../store/selectors.js';

/** Returns the kind of the query when it is a known kind, or `null` for the filter All. */
export function queryKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : null;
}

/** Returns the link of the dashboard for one range and one kind. A kind of `null` gives no `kind` parameter. */
export function dashboardHref(range, kind) {
  return kind === null ? `?range=${range}` : `?range=${range}&kind=${kind}`;
}

/** Returns the range of the query, or the default range. */
export function queryRange(query = {}) {
  return selectRange(query);
}
