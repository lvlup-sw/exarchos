/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day,
 * with the newest day first, and one filter for each kind of event.
 * The filter is the `kind` parameter of the query. The feed shows each event, whatever the range.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { attributes, card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';
import { dashboardHref, queryKind, queryRange } from './query.js';

/** The highest count that a filter chip shows in full. A larger count shows as `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the label for assistive technology of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', label: 'Deploy' },
  alert: { name: 'alert', label: 'Alert' },
  note: { name: 'comment', label: 'Note' },
};

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the store in the order of the feed: the newest first, and on a tie the later stored first. */
function feedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events of the feed that the filter of the query shows. */
function shownEvents(state, query) {
  const kind = queryKind(query);
  const events = feedEvents(state);
  return kind === null ? events : events.filter((event) => event.kind === kind);
}

/** Returns the groups of one day of a list of events, each as `{ day, title, events }`. */
function groupByDay(state, events) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const groups = new Map();
  for (const event of events) {
    const day = dayKey(event.at, offset);
    if (!groups.has(day)) groups.set(day, { day, title: dayTitle(day, today), events: [] });
    groups.get(day).events.push(event);
  }
  return [...groups.values()];
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  return groupByDay(state, shownEvents(state, query)).map(({ day, title, events }) => ({
    day,
    title,
    ids: events.map((event) => event.id),
  }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = queryKind(query);
  const range = queryRange(query);
  const all = { id: 'all', label: 'All', count: countText(events.length), selected: active === null, href: dashboardHref(range, null) };
  const kinds = selectKinds().map(({ id, label }) => ({
    id,
    label,
    count: countText(events.filter((event) => event.kind === id).length),
    selected: active === id,
    href: dashboardHref(range, id),
  }));
  return [all, ...kinds];
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const events = selectEvents(state);
  if (events.length === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the kind icon of one event. A kind with no icon gives an empty place of the same size. */
function kindIcon(kind) {
  const entry = Object.hasOwn(KIND_ICONS, kind) ? KIND_ICONS[kind] : null;
  if (entry === null) return '<span class="activity__kind"></span>';
  return `<span class="activity__kind activity__kind--${kind}">${icon(entry.name, { title: entry.label })}</span>`;
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const title = `<a class="activity__title" data-part="title" href="${escapeHtml(`/events/${encodeURIComponent(event.id)}`)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  const attrs = attributes({ 'data-event': event.id, 'data-kind': event.kind });
  return `<li class="activity__row"${attrs}>${kindIcon(event.kind)}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the filter chips. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function renderDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return groupByDay(state, shownEvents(state, query))
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(event, offset)).join('');
      return `<section class="activity__day"${attributes({ 'data-day': day })}><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return '<p class="activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') return `${renderFilters(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  return `${renderFilters(state, query)}${renderDays(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card. It keeps the id `recent` for the deep links. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
