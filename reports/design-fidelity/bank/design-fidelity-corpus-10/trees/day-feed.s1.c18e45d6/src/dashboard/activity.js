/** The Activity panel of the dashboard: the events of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon name of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the id of the filter of a query. An unknown kind gives All. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the events of the state with their time, newest first. A tie puts the later stored event first. */
function ordered(state) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at), day: dayKey(event.at, offset) }))
    .sort((a, b) => b.time - a.time || b.index - a.index);
}

/** Returns the events that the filter of the query shows, newest first. */
function visible(state, query) {
  const kind = activeKind(query);
  return ordered(state).filter(({ event }) => kind === 'all' || event.kind === kind);
}

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the address of a filter. It keeps the range of the query. */
function filterHref(id, query = {}) {
  const parts = [];
  if (query.range !== undefined && query.range !== null && query.range !== '') parts.push(`range=${encodeURIComponent(query.range)}`);
  if (id !== 'all') parts.push(`kind=${encodeURIComponent(id)}`);
  return `?${parts.join('&')}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const { event, day } of visible(state, query)) {
    let entry = days.at(-1);
    if (entry === undefined || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const kind = activeKind(query);
  const all = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return all.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === kind,
    href: filterHref(id, query),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (total === 0) return 'empty';
  return visible(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const name = ICONS[event.kind];
  const glyph = name === undefined ? '' : `<span class="activity__icon activity__icon--${event.kind}">${icon(name)}</span>`;
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id).replace(/'/g, '%27')}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const rows = new Map(visible(state, query).map(({ event }) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const items = entry.ids.map((id) => eventRow(rows.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${items}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
