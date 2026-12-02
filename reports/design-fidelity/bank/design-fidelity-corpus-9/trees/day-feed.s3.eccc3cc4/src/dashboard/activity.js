/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day,
 * with one filter for each kind of event. The `kind` parameter of the query is the filter.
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

/** The largest count that a chip shows in full. A larger count shows as `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the accessible name of the icon of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', label: 'Deploy' },
  alert: { name: 'alert', label: 'Alert' },
  note: { name: 'comment', label: 'Note' },
};

/** Returns the id of the active filter. A kind that is not a known kind gives the All filter. */
function activeFilter(query = {}) {
  const kinds = selectKinds().map((kind) => kind.id);
  return kinds.includes(query.kind) ? query.kind : ALL;
}

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/**
 * Returns the events of the active filter, newest first.
 * Two events with the same time keep the later stored event first.
 */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the days of the feed with their events, newest day first. */
function groupDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of feedEvents(state, query)) {
    const key = dayKey(event.at, offset);
    if (!days.has(key)) days.set(key, { day: key, title: dayTitle(key, today), events: [] });
    days.get(key).events.push(event);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  return groupDays(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, each with its count and its link. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const range = selectRange(query);
  const all = { id: ALL, label: 'All', total: events.length, href: `?range=${range}` };
  const kinds = selectKinds().map(({ id, label }) => ({
    id,
    label,
    total: events.filter((event) => event.kind === id).length,
    href: `?range=${range}&kind=${id}`,
  }));
  return [all, ...kinds].map(({ id, label, total, href }) => ({
    id,
    label,
    count: countText(total),
    selected: id === active,
    href,
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the kind icon of one event, or nothing for a kind that has no icon. */
function kindIcon(kind) {
  const entry = KIND_ICONS[kind];
  if (!entry) return '';
  return `<span class="activity__icon activity__icon--${kind}">${icon(entry.name, { title: entry.label })}</span>`;
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const id = escapeHtml(event.id);
  const title = `<a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${kindIcon(event.kind)}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the group of one day. */
function dayGroup({ day, title, events }, offset) {
  const rows = events.map((event) => eventRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the filter chips of the panel. */
function filterNav(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') {
    return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return '<p class="activity__message" data-state="empty">No activity yet.</p>';
  const filters = filterNav(state, query);
  if (status === 'no-match') {
    return `${filters}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return `${filters}${groupDays(state, query).map((group) => dayGroup(group, offset)).join('')}`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
