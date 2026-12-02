/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** Returns the id of the filter of a query. An unknown kind is the filter All. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the events that the filter of the query shows, newest first. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => ({ ...event, day: dayKey(event.at, offset) }));
}

/** Returns a count as text. A count above the limit is `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query and puts `kind` last. */
function filterHref(query, id) {
  const pairs = Object.entries(query ?? {})
    .filter(([name, value]) => name !== 'kind' && value !== undefined && value !== null)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  if (id !== 'all') pairs.push(`kind=${encodeURIComponent(id)}`);
  return `?${pairs.join('&')}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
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

/** Returns the four filters, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const all = { id: 'all', label: 'All' };
  return [all, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (feedEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${ICONS[event.kind] ? icon(ICONS[event.kind]) : ''}</span>`;
  const title = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  if (status === 'loading') {
    const body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    return card({ title: 'Activity', body, attrs });
  }
  if (status === 'empty') {
    return card({ title: 'Activity', body: '<p class="activity__message" data-state="empty">No activity yet.</p>', attrs });
  }
  const filters = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  const nav = `<nav class="activity__filters" aria-label="Filter">${filters}</nav>`;
  if (status === 'no-match') {
    return card({ title: 'Activity', body: `${nav}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`, attrs });
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(feedEvents(state, query).map((event) => [event.id, event]));
  const groups = feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
  return card({ title: 'Activity', body: `${nav}${groups}`, attrs });
}
