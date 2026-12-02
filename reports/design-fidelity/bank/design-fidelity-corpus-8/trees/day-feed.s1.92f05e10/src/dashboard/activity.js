/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import {
  selectActivityStatus,
  selectEvents,
  selectKinds,
  selectNow,
  selectRange,
  selectWorkspace,
} from '../store/selectors.js';

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the tone of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The id of the filter that shows each kind. */
const ALL = 'all';

/** Returns the kind of the query, or `all` when the query has no known kind. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : ALL;
}

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events sorted by time with the newest first. Of two equal times, the later stored one is first. */
function newestFirst(events) {
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows, newest first. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  const events = selectEvents(state).filter((event) => filter === ALL || event.kind === filter);
  return newestFirst(events);
}

/** Returns the groups of one day of the feed, each with its day key, its title and its events. */
function groups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const byDay = new Map();
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, offset);
    if (!byDay.has(day)) byDay.set(day, { day, title: dayTitle(day, today), events: [] });
    byDay.get(day).events.push(event);
  }
  return [...byDay.values()];
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  return groups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const range = selectRange(query);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === ALL ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: id === ALL ? `?range=${range}` : `?range=${range}&kind=${id}`,
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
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
function renderEvent(event, offset) {
  const name = KIND_ICONS[event.kind] ?? KIND_ICONS.note;
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(name)}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of one day group. */
function renderDay({ day, title, events }, offset) {
  const rows = events.map((event) => renderEvent(event, offset)).join('');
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
    body = `${renderFilters(state, query)}${groups(state, query).map((group) => renderDay(group, offset)).join('')}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
