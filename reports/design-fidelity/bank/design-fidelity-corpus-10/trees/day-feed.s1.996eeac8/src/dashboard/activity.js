/** The Activity panel of the dashboard: the events of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon name and the colour class of each kind of event. An unknown kind takes the note look. */
const LOOKS = {
  deploy: { name: 'rocket', tone: 'success' },
  alert: { name: 'alert', tone: 'danger' },
  note: { name: 'comment', tone: 'muted' },
};

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** Returns the kind of the filter of a query. An unknown or missing kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the count as a text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events sorted by time, newest first. The event that the store lists later is first on a tie. */
function newestFirst(events) {
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state).filter((event) => filter === 'all' || event.kind === filter);
}

/** Returns the query text of a filter. The other parameters of the query stay, and the kind changes. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && typeof value === 'string') params.set(name, value);
  }
  if (id !== 'all') params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = new Map();
  for (const event of newestFirst(visibleEvents(state, query))) {
    const day = dayKey(event.at, utcOffsetMinutes);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const all = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return all.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (total === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offsetMinutes) {
  const look = LOOKS[event.kind] ?? LOOKS.note;
  const id = escapeHtml(event.id);
  const actor = event.actor ? `${escapeHtml(event.actor)} · ` : '';
  const glyph = `<span class="activity__icon activity__icon--${look.tone}">${icon(look.name)}</span>`;
  const text = `<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${actor}${timeTag(event.at, offsetMinutes)}</p></div>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}${text}</li>`;
}

/** Returns the day groups of the feed. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the filter chips of the panel. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filterRow(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${filterRow(state, query)}${dayGroups(state, query)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
