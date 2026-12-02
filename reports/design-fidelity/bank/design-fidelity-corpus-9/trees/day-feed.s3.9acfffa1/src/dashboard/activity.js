/** The Activity panel of the dashboard: each event of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon and the style modifier of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a chip shows whole. */
const COUNT_LIMIT = 99;

/** Returns the id of the filter that a query asks for. An unknown kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the feed with the newest first. An event that the store lists later wins a tie. */
function sortedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of sortedEvents(state, query)) {
    const key = dayKey(event.at, offset);
    let entry = days[days.length - 1];
    if (entry === undefined || entry.day !== key) {
      entry = { day: key, title: dayTitle(key, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const withRange = query.range ? `range=${encodeURIComponent(query.range)}` : '';
  const href = (id) => {
    const parts = [withRange, id === 'all' ? '' : `kind=${id}`].filter((part) => part !== '');
    return parts.length === 0 ? '?' : `?${parts.join('&')}`;
  };
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: href(id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return sortedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns one event row. */
function eventRow(event, offset) {
  const kind = Object.hasOwn(KIND_ICONS, event.kind) ? event.kind : 'note';
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${kind}">${icon(KIND_ICONS[kind])}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns one day group. */
function dayGroup(entry, byId, offset) {
  const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the HTML of the panel for one state and one query: one kit card. */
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
    .map(({ id, label, count, selected, href }) => chip({ label, count, selected, href, attrs: { 'data-filter': id } }))
    .join('');
  const nav = `<nav class="activity__filters" aria-label="Filter">${filters}</nav>`;
  if (status === 'no-match') {
    return card({ title: 'Activity', body: `${nav}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`, attrs });
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  const days = feedDays(state, query).map((entry) => dayGroup(entry, byId, offset)).join('');
  return card({ title: 'Activity', body: `${nav}${days}`, attrs });
}
