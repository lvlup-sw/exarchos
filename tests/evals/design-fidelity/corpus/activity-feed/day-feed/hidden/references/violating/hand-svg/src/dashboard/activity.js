/**
 * The activity panel of the dashboard: the events of the workspace by day, with one filter for each kind.
 * A day is a day of the workspace, at its UTC offset.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The drawing of each icon of the panel. */
const GLYPHS = {
  alert: '<svg class="ik-icon" data-icon="alert" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.5 15 14H1L8 1.5Zm-.75 4.5v4h1.5V6h-1.5Zm0 5.25v1.5h1.5v-1.5h-1.5Z"/></svg>',
  comment: '<svg class="ik-icon" data-icon="comment" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 2.5h12v8.5H7.5L4 14v-3H2V2.5Zm1.5 1.5v5.5h2V11l1.6-1.5h5.4V4h-9Z"/></svg>',
  rocket: '<svg class="ik-icon" data-icon="rocket" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9.5 1.5c2.5.2 4.3 2 4.5 4.5L9.5 10.5l-4-4L9.5 1.5ZM4 8l4 4-1.5 2.5-1.2-2.3-2.3-1.2L4 8Zm6.5-3.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>',
};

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
function feedGroups(state, query) {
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

/** Returns the HTML of the row of filters. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Filter activity">${chips}</nav>`;
}

/** Returns the HTML of the row of one event. */
function eventRow(event, utcOffsetMinutes) {
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta"><span data-part="actor">${escapeHtml(event.actor)}</span> · ${timeTag(event.at, utcOffsetMinutes)}</p>`;
  return `<li class="dash-activity__event" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${GLYPHS[KIND_ICONS[event.kind]]}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the groups of days. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  return feedGroups(state, query)
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(event, utcOffsetMinutes)).join('');
      return `<section class="dash-activity__day" data-day="${day}"><h3 class="dash-activity__heading" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__events">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the body of the panel for each status of the feed. */
const BODIES = {
  loading: () => `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`,
  empty: () => '<p class="dash-activity__message" data-state="empty">No activity yet.</p>',
  'no-match': (state, query) => `${filterRow(state, query)}<p class="dash-activity__message" data-state="no-match">No event matches this filter.</p>`,
  ready: (state, query) => `${filterRow(state, query)}<div class="dash-activity__feed">${dayGroups(state, query)}</div>`,
};

/** Returns the HTML of the activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const body = BODIES[feedStatus(state, query)](state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
