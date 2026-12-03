/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the label of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', label: 'Deploy' },
  alert: { name: 'alert', label: 'Alert' },
  note: { name: 'comment', label: 'Note' },
};

/** Returns a count as text. A count above the limit shows as the limit with a plus sign. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the kind of a query when it is one of the known kinds, and `all` in each other case. */
function activeFilter(query) {
  const kind = query?.kind;
  return typeof kind === 'string' && selectKinds().some(({ id }) => id === kind) ? kind : 'all';
}

/** Returns the events with a valid time, newest first. The event that the store lists later is first on a tie. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ time }) => !Number.isNaN(time))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows, newest first. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  return sortedEvents(state).filter((event) => filter === 'all' || event.kind === filter);
}

/** Returns the link of a filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.append(name, String(value));
  }
  if (id !== 'all') params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of visibleEvents(state, query)) {
    const key = dayKey(event.at, offset);
    if (!days.has(key)) days.set(key, { day: key, title: dayTitle(key, today), ids: [] });
    days.get(key).ids.push(event.id);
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
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return feedDays(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const kind = KIND_ICONS[event.kind];
  const glyph = kind ? icon(kind.name, { title: kind.label }) : '';
  const title = `<a data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon">${glyph}</span><div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the group of one day. */
function dayGroup(entry, byId, offset) {
  const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 data-part="day-title">${escapeHtml(entry.title)}</h3><ol>${rows}</ol></section>`;
}

/** Returns the filters of the panel. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    const offset = selectWorkspace(state).utcOffsetMinutes;
    const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
    body = filtersHtml(state, query) + feedDays(state, query).map((entry) => dayGroup(entry, byId, offset)).join('');
  }
  return card({ title: 'Activity', body, attrs });
}
