/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day,
 * with one filter for each kind of event.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The size from which a count is shortened. */
const THOUSAND = 1000;

/** Returns the kind that a query asks for, or `all` when the query has no known kind. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : ALL;
}

/** Returns a count as text. A count of 1000 or more is shortened, such as `1.2k` or `12k`. */
function shortCount(count) {
  if (count < THOUSAND) return String(count);
  const units = [['k', THOUSAND], ['M', THOUSAND ** 2]];
  const [suffix, size] = count >= THOUSAND ** 2 ? units[1] : units[0];
  const scaled = count / size;
  const value = scaled < 10 ? Math.floor(scaled * 10) / 10 : Math.floor(scaled);
  return `${value}${suffix}`;
}

/** Returns the events of the feed, newest first. An event that the store lists later is first on a tie. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events of the feed that the filter of the query shows, newest first. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return sortedEvents(state).filter((event) => kind === ALL || event.kind === kind);
}

/** Returns the days of the feed as `{ day, title, ids, events }`, newest day first. */
function groupedDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const key = dayKey(event.at, offset);
    let entry = days.at(-1);
    if (entry?.day !== key) {
      entry = { day: key, title: dayTitle(key, today), ids: [], events: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
    entry.events.push(event);
  }
  return days;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  return groupedDays(state, query).map(({ day, title, ids }) => ({ day, title, ids }));
}

/** Returns the link of a filter. It keeps the range of the query. */
function filterHref(id, query) {
  const params = new URLSearchParams();
  if (query.range !== undefined) params.set('range', query.range);
  if (id !== ALL) params.set('kind', id);
  const text = params.toString();
  return text === '' ? '?' : `?${text}`;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const filters = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: shortCount(id === ALL ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(id, query),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filters. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderRow(event, offset) {
  const glyph = icon(ICONS[event.kind] ?? ICONS.note);
  const href = `/events/${encodeURIComponent(event.id)}`;
  const title = `<a class="activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of one day group. */
function renderDay({ day, title, events }, offset) {
  const rows = events.map((event) => renderRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${renderFilters(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    const offset = selectWorkspace(state).utcOffsetMinutes;
    body = renderFilters(state, query) + groupedDays(state, query).map((entry) => renderDay(entry, offset)).join('');
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
