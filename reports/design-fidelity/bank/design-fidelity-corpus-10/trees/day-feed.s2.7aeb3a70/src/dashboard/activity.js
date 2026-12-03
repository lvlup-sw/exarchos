/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with a filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** Returns the kind of the query when it is a known kind, or `all`. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the events of the store, the newest first. Of two events with the same time, the one stored later is first. */
function newestFirst(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows, the newest first. */
function shownEvents(state, query) {
  const kind = activeKind(query);
  return newestFirst(state).filter((event) => kind === 'all' || event.kind === kind);
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps a range of the query and sets the kind. */
function filterHref(query, id) {
  const parts = [];
  if (typeof query.range === 'string' && query.range !== '') parts.push(`range=${encodeURIComponent(query.range)}`);
  if (id !== 'all') parts.push(`kind=${encodeURIComponent(id)}`);
  return `?${parts.join('&')}`;
}

/** Returns one entry for each day of the feed, the newest day first, with the ids of its events. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters, with the count of each one and the link to it. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const all = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return all.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === active, href: filterHref(query, id) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = `<span class="act-row__icon act-row__icon--${escapeHtml(event.kind)}">${icon(ICONS[event.kind] ?? 'comment')}</span>`;
  const title = `<a class="act-row__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="act-row__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="act-row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="act-row__text">${title}${meta}</div></li>`;
}

/** Returns the group of one day. */
function dayGroup(entry, byId, offset) {
  const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
  return `<section class="act-day" data-day="${escapeHtml(entry.day)}"><h3 class="act-day__title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="act-day__list">${rows}</ol></section>`;
}

/** Returns the filters as chips. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="act-filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="act-message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filtersHtml(state, query)}<p class="act-message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
    const { utcOffsetMinutes } = selectWorkspace(state);
    const days = feedDays(state, query).map((entry) => dayGroup(entry, byId, utcOffsetMinutes)).join('');
    body = `${filtersHtml(state, query)}${days}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
