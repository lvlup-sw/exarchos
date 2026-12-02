/** The model of the activity panel: the days, the filters and the status of the feed. */
import { dayKey, dayTitle } from '#time-kit';

import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The highest count that a filter shows as a number. */
const COUNT_CAP = 99;

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
function activeFilter(state, query) {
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
function shownEvents(state, query) {
  const filter = activeFilter(state, query);
  return newestFirst(selectEvents(state)).filter((event) => filter === 'all' || event.kind === filter);
}

/** Returns the shown events in groups of one workspace day, with the newest day first. */
export function feedGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const groups = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = groups.at(-1);
    if (last !== undefined && last.day === day) last.events.push(event);
    else groups.push({ day, title: dayTitle(day, today), events: [event] });
  }
  return groups;
}

/** Returns the days of the feed, each with its day key, its title and the ids of its events. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the text of a count. A count above the cap shows as the cap with a plus sign. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the address of a filter: each other parameter of the query in its order, then the kind. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind') params.append(name, value);
  }
  if (id !== 'all') params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns the four filters of the feed. A count reads each event of the store, not only the shown ones. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(state, query);
  const kinds = selectKinds(state).map(({ id, label }) => ({ id, label, count: events.filter((event) => event.kind === id).length }));
  return [{ id: 'all', label: 'All', count: events.length }, ...kinds].map(({ id, label, count }) => ({
    id,
    label,
    count: countText(count),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}
