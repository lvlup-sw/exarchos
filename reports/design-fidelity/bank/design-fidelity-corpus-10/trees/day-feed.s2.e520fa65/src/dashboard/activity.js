/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with a filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The count above which a filter shows `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the class of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the kind that the query asks for, or `all` for a missing or unknown kind. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the events of the feed, newest first, with the time zone of the workspace applied. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => ({ ...event, day: dayKey(event.at, offset), offset }));
}

/** Returns the text of a count. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns one entry for each day of the feed, newest day first. */
export function feedDays(state, query = {}) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const last = days[days.length - 1];
    if (last && last.day === event.day) last.ids.push(event.id);
    else days.push({ day: event.day, title: dayTitle(event.day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters, each with its label, count, selected flag and link. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const range = typeof query.range === 'string' && query.range !== '' ? query.range : null;
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => {
    const params = [];
    if (range !== null) params.push(`range=${encodeURIComponent(range)}`);
    if (id !== 'all') params.push(`kind=${id}`);
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === active, href: `?${params.join('&')}` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filters. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="act-filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderRow(event) {
  const offset = event.offset;
  const glyph = `<span class="act-icon act-icon--${escapeHtml(event.kind)}">${icon(KIND_ICONS[event.kind] ?? 'comment')}</span>`;
  const title = `<a class="act-title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="act-meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="act-row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="act-text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups. */
function renderDays(state, query) {
  const byId = new Map(feedEvents(state, query).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => renderRow(byId.get(id))).join('');
      return `<section class="act-day" data-day="${escapeHtml(entry.day)}"><h3 class="act-day__title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="act-list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="act-message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${renderFilters(state, query)}<p class="act-message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${renderFilters(state, query)}${renderDays(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
