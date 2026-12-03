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

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. A larger count shows as `99+`. */
const COUNT_CAP = 99;

/** The id of the filter that shows every event. */
const ALL = 'all';

/** Returns the events in the order of the feed: the newest first, and the later stored one first on a tie. */
function orderedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the kind that the query asks for, or `all` when the query asks for no known kind. */
function activeKind(query) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : ALL;
}

/** Returns the events that the filter of the query shows, in the order of the feed. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return orderedEvents(state).filter((event) => kind === ALL || event.kind === kind);
}

/** Returns the text of a count: the count in full, or `99+` for a larger count. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the days of the feed, newest first, each with its events in the order of the feed. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const groups = [];
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = groups.at(-1);
    if (last?.day === day) last.events.push(event);
    else groups.push({ day, title: dayTitle(day, today), events: [event] });
  }
  return groups;
}

/** Returns the day groups of the feed as the day key, the title and the ids of the events of each day. */
export function feedDays(state, query = {}) {
  return dayGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the filters in the order All, Deploys, Alerts and Notes, with the count of each one. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const range = selectRange(query);
  const keepRange = query.range === range;
  const selected = activeKind(query);
  const counts = [
    { id: ALL, label: 'All', count: events.length },
    ...selectKinds().map(({ id, label }) => ({ id, label, count: events.filter((event) => event.kind === id).length })),
  ];
  return counts.map(({ id, label, count }) => {
    const params = new URLSearchParams();
    if (keepRange) params.set('range', range);
    if (id !== ALL) params.set('kind', id);
    return { id, label, count: countText(count), selected: id === selected, href: `?${params}` };
  });
}

/** Returns the status of the feed: `loading`, `empty` (no event in the store), `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (visibleEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the HTML of one filter chip. */
function renderFilter(filter) {
  return chip({
    label: filter.label,
    href: filter.href,
    selected: filter.selected,
    count: filter.count,
    attrs: { 'data-filter': filter.id },
  });
}

/** Returns the HTML of one event row. */
function renderRow(event, offset) {
  const glyph = icon(KIND_ICONS[event.kind] ?? 'comment');
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">`
    + `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${glyph}</span>`
    + `<div class="activity__text">`
    + `<a class="activity__title" href="/events/${escapeHtml(event.id)}" data-part="title">${escapeHtml(event.title)}</a>`
    + `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`
    + `</div></li>`;
}

/** Returns the HTML of one day group. */
function renderDay(group, offset) {
  const rows = group.events.map((event) => renderRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(group.day)}">`
    + `<h3 class="activity__day-title" data-part="day-title">${escapeHtml(group.title)}</h3>`
    + `<ol class="activity__events">${rows}</ol></section>`;
}

/** Returns the body of the panel for one state and one query. */
function activityBody(state, query) {
  const status = feedStatus(state, query);
  if (status === 'loading') return `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return `<p class="activity__message" data-state="empty">No activity yet.</p>`;
  const filters = `<nav class="activity__filters" aria-label="Filter">${feedFilters(state, query).map(renderFilter).join('')}</nav>`;
  if (status === 'no-match') {
    return `${filters}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  const { utcOffsetMinutes } = selectWorkspace(state);
  const days = dayGroups(state, query).map((group) => renderDay(group, utcOffsetMinutes)).join('');
  return `${filters}${days}`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  return card({ title: 'Activity', body: activityBody(state, query), attrs: { id: 'recent', 'data-panel': 'activity' } });
}
