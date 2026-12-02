/**
 * The activity panel of the dashboard: the events of the workspace by day, with one filter for each kind.
 * A day is a day of the workspace, at its UTC offset.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The milliseconds of one minute. */
const MINUTE_MS = 60_000;

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The short names of the days of a week. Sunday is first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The short names of the months of a year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns an ISO time that is moved by a UTC offset, so its UTC text is the workspace time. */
function atOffset(iso, utcOffsetMinutes = 0) {
  return new Date(Date.parse(iso) + utcOffsetMinutes * MINUTE_MS).toISOString();
}

/** Returns the day of an ISO time at a UTC offset, as `YYYY-MM-DD`. */
function dayKeyOf(iso, utcOffsetMinutes = 0) {
  return atOffset(iso, utcOffsetMinutes).slice(0, 10);
}

/** Returns the title of a day: `Today`, `Yesterday`, or a short date such as `Mon 9 Mar`. */
function dayTitleOf(key, todayKey) {
  const start = Date.parse(`${key}T00:00:00Z`);
  const distance = Date.parse(`${todayKey}T00:00:00Z`) - start;
  if (distance === 0) return 'Today';
  if (distance === DAY_MS) return 'Yesterday';
  const date = new Date(start);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** Returns a `time` element that shows the clock time of an ISO time at a UTC offset. */
function timeTagOf(iso, utcOffsetMinutes = 0) {
  return `<time class="tk-time" datetime="${new Date(Date.parse(iso)).toISOString()}">${atOffset(iso, utcOffsetMinutes).slice(11, 16)}</time>`;
}

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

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
  const today = dayKeyOf(selectNow(state), utcOffsetMinutes);
  const groups = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKeyOf(event.at, utcOffsetMinutes);
    const last = groups.at(-1);
    if (last !== undefined && last.day === day) last.events.push(event);
    else groups.push({ day, title: dayTitleOf(day, today), events: [event] });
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
  const meta = `<p class="dash-activity__meta" data-part="meta"><span data-part="actor">${escapeHtml(event.actor)}</span> · ${timeTagOf(event.at, utcOffsetMinutes)}</p>`;
  return `<li class="dash-activity__event" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${icon(KIND_ICONS[event.kind])}<div class="dash-activity__text">${title}${meta}</div></li>`;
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
