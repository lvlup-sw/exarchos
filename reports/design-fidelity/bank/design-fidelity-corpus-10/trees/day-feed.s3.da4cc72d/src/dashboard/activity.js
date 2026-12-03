/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon name of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows as an exact number. */
const COUNT_LIMIT = 99;

/** Returns the events with a valid time, each with its time as a number and its place in the store. */
function datedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ time }) => !Number.isNaN(time));
}

/** Returns the id of the active filter. An unknown kind or no kind gives `all`. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the events that the filter of the query shows, newest first. */
function shownEvents(state, query) {
  const kind = activeKind(query);
  return datedEvents(state)
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the text of a count. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps the range of the query when the query has one. */
function filterHref(id, query = {}) {
  const parts = [];
  if (query.range) parts.push(`range=${encodeURIComponent(query.range)}`);
  if (id !== 'all') parts.push(`kind=${encodeURIComponent(id)}`);
  return `?${parts.join('&')}`;
}

/** Returns the days of the feed, newest first, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const key = dayKey(event.at, offset);
    let entry = days[days.length - 1];
    if (!entry || entry.day !== key) {
      entry = { day: key, title: dayTitle(key, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = datedEvents(state).map(({ event }) => event);
  const active = activeKind(query);
  return [{ id: 'all', label: 'All' }, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(id, query),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (datedEvents(state).length === 0) return 'empty';
  return feedDays(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = ICONS[event.kind] ? `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(ICONS[event.kind])}</span>` : '';
  const title = `<a class="activity__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the filters. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
