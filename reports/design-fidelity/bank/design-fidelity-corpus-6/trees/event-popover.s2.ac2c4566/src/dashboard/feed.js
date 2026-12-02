/**
 * The shown events of the activity feed for one state and one query.
 * The panel and the event popover both read the feed through these functions.
 */
import { selectEvents, selectKinds } from '../store/selectors.js';

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
export function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the events with the newest one first. Of two events of one time, the one that the store lists later is first. */
function newestFirst(events) {
  return events
    .map((event, index) => ({ event, index }))
    .sort((left, right) => Date.parse(right.event.at) - Date.parse(left.event.at) || right.index - left.index)
    .map((entry) => entry.event);
}

/** Returns the events that the filter of a query shows, with the newest one first. */
export function shownEvents(state, query) {
  const filter = activeFilter(state, query);
  return newestFirst(selectEvents(state)).filter((event) => filter === 'all' || event.kind === filter);
}
