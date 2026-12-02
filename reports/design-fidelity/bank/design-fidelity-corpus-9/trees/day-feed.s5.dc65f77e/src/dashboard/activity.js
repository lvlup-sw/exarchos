/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day.
 * A filter for each kind of event selects the events that the feed shows.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The largest count that a chip shows in full. A larger count shows as this number and a plus sign. */
const COUNT_LIMIT = 99;

/** The icon and the icon label of each kind of event. */
const KIND_LOOKS = {
  deploy: { icon: 'rocket', label: 'Deploy' },
  alert: { icon: 'alert', label: 'Alert' },
  note: { icon: 'comment', label: 'Note' },
};

/** Returns the id of the active filter: the kind of the query when it is a known kind, or `all`. */
function activeFilter(query = {}) {
  const kind = query.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : ALL;
}

/** Returns the events of the store with the newest first. Of two events at one time, the later stored one is first. */
function newestFirst(events) {
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map((entry) => entry.event);
}

/** Returns the days of the feed, each with its key, its title and its events in the order of the feed. */
function feed(state, query) {
  const filter = activeFilter(query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const shown = selectEvents(state).filter((event) => filter === ALL || event.kind === filter);
  const days = [];
  for (const event of newestFirst(shown)) {
    const key = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === key) last.events.push(event);
    else days.push({ day: key, title: dayTitle(key, today), events: [event] });
  }
  return days;
}

/** Returns a count as short text, so that a chip stays small. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the address of a filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.set(name, String(value));
  }
  if (id !== ALL) params.set('kind', id);
  const text = params.toString();
  return text === '' ? '?' : `?${text}`;
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  return feed(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, with the count of each one. */
export function feedFilters(state, query = {}) {
  const active = activeFilter(query);
  const events = selectEvents(state);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => {
    const count = id === ALL ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: shortCount(count), selected: id === active, href: filterHref(query, id) };
  });
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const events = selectEvents(state);
  if (events.length === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feed(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const look = KIND_LOOKS[event.kind];
  const kindClass = look ? ` activity__row--${event.kind}` : '';
  const glyph = look ? `<span class="activity__icon">${icon(look.icon, { title: look.label })}</span>` : '';
  const id = escapeHtml(event.id);
  const title = `<a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row${kindClass}" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the group of one day. */
function dayGroup({ day, title, events }, offset) {
  const rows = events.map((event) => eventRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the filter chips of the feed. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter events">${chips}</nav>`;
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return '<p class="activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') return `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const days = feed(state, query).map((entry) => dayGroup(entry, offset)).join('');
  return `${filterBar(state, query)}${days}`;
}

/** Returns the HTML of the Activity panel for one state and one query: one kit card. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
