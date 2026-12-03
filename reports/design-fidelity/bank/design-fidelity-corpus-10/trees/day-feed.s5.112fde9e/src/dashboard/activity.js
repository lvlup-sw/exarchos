/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day,
 * with the newest day first, and one filter for each kind of event.
 */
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

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The highest count that a filter shows in full. A higher count shows as `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', label: 'Deploy' },
  alert: { name: 'alert', label: 'Alert' },
  note: { name: 'comment', label: 'Note' },
};

/** Returns the id of the active filter. A kind that the store does not know gives the filter All. */
function activeFilter(query = {}) {
  const kinds = selectKinds().map((kind) => kind.id);
  return kinds.includes(query.kind) ? query.kind : ALL;
}

/** Returns the events of the feed for a filter, sorted with the newest first. On equal times, the event that the store lists later is first. */
function feedEvents(state, filter) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the count of a filter as a short text. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the days of the feed, each as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of feedEvents(state, activeFilter(query))) {
    const day = dayKey(event.at, offset);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, each as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const range = selectRange(query);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => {
    const count = id === ALL ? events.length : events.filter((event) => event.kind === id).length;
    const href = id === ALL ? `?range=${range}` : `?range=${range}&kind=${id}`;
    return { id, label, count: countText(count), selected: id === active, href };
  });
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (feedEvents(state, activeFilter(query)).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the kind icon of an event. A kind with no icon gives an empty place. */
function kindIcon(kind) {
  const entry = Object.hasOwn(KIND_ICONS, kind) ? KIND_ICONS[kind] : null;
  const glyph = entry === null ? '' : icon(entry.name, { title: entry.label });
  return `<span class="activity__icon activity__icon--${escapeHtml(kind)}">${glyph}</span>`;
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const id = escapeHtml(event.id);
  const title = `<a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${kindIcon(event.kind)}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the body of the panel for one status. */
function bodyHtml(state, query, status) {
  if (status === 'loading') {
    return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return '<p class="activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') {
    return `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  return `${filtersHtml(state, query)}${daysHtml(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const body = bodyHtml(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
