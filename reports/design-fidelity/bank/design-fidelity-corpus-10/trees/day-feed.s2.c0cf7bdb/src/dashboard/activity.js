/** The Activity panel of the dashboard: the events of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** Returns the kind of the query, or an empty text when the query has no known kind. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : '';
}

/** Returns the events of the state, newest first. An event that the store lists later is first at the same time. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows, newest first. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return sortedEvents(state).filter((event) => kind === '' || event.kind === kind);
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps a non-empty range of the query. */
function filterHref(query, id) {
  const parts = [];
  if (typeof query.range === 'string' && query.range !== '') parts.push(`range=${encodeURIComponent(query.range)}`);
  if (id !== 'all') parts.push(`kind=${id}`);
  return `?${parts.join('&')}`;
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of the events. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const kind = activeKind(query);
  const all = { id: 'all', label: 'All' };
  return [all, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === (kind || 'all'),
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const link = `<a class="act-row__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="act-row__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  const glyph = `<span class="act-row__icon act-row__icon--${escapeHtml(event.kind)}">${icon(ICONS[event.kind] ?? 'comment')}</span>`;
  return `<li class="act-row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="act-row__text">${link}${meta}</div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  return `<nav class="act-chips" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((day) => {
      const rows = day.ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="act-day" data-day="${escapeHtml(day.day)}"><h3 class="act-day__title" data-part="day-title">${escapeHtml(day.title)}</h3><ol class="act-list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="act-message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filtersHtml(state, query)}<p class="act-message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
