/** The Activity panel of the dashboard: each event of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the style class of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'success' },
  alert: { name: 'alert', tone: 'danger' },
  note: { name: 'comment', tone: 'muted' },
};

/** Returns the filter id of a query. An unknown or missing kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the count of events as a text. A large count shows as `99+`. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events that the filter of the query shows, newest first. A later stored event comes first on equal times. */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the link of a filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) if (name !== 'kind') params.append(name, String(value));
  if (id !== 'all') params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns the four filters as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: shortCount(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filter chips. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="act-filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderRow(event, offset) {
  const kind = KIND_ICONS[event.kind];
  const glyph = kind ? `<span class="act-row__icon act-row__icon--${kind.tone}">${icon(kind.name)}</span>` : '';
  const title = `<a class="act-row__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="act-row__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="act-row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="act-row__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function renderDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => renderRow(byId.get(id), offset)).join('');
      return `<section class="act-day" data-day="${escapeHtml(day)}"><h3 class="act-day__title" data-part="day-title">${escapeHtml(title)}</h3><ol class="act-day__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="act-message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${renderFilters(state, query)}<p class="act-message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${renderFilters(state, query)}${renderDays(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
