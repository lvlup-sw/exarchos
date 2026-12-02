/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day.
 * The newest day and the newest event are first. One filter for each kind of event selects the events.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id and the label of the filter that shows each event. */
const ALL = { id: 'all', label: 'All' };

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. A larger count shows as this number and a plus sign. */
const COUNT_LIMIT = 99;

/** The text of the panel for each status that has no day group. */
const MESSAGES = { empty: 'No activity yet.', 'no-match': 'No event matches this filter.' };

/** Returns the id of the active filter of a query. A kind that the store does not know gives the All filter. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : ALL.id;
}

/** Returns the events in the order of the feed: newest first, and the later stored event first at the same time. */
function feedOrder(events) {
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map((entry) => entry.event);
}

/** Returns the events that the feed shows for one state and one query, in the order of the feed. */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  const events = selectEvents(state).filter((event) => filter === ALL.id || event.kind === filter);
  return feedOrder(events);
}

/** Returns a count as a short text. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the address of one filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.set(name, String(value));
  }
  if (id !== ALL.id) params.set('kind', id);
  const search = params.toString();
  return `${search === '' ? '?' : `?${search}`}#recent`;
}

/** Returns one entry for each day of the feed, as the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, each with its count and its address. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const filters = [
    { ...ALL, total: events.length },
    ...selectKinds().map((kind) => ({ ...kind, total: events.filter((event) => event.kind === kind.id).length })),
  ];
  return filters.map(({ id, label, total }) => ({
    id,
    label,
    count: shortCount(total),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = icon(KIND_ICONS[event.kind] ?? 'comment');
  const id = escapeHtml(event.id);
  const href = escapeHtml(`/events/${encodeURIComponent(event.id)}`);
  const title = `<a class="activity__title" data-part="title" href="${href}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon">${glyph}</span><div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the day groups of the feed. */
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

/** Returns the filter chips of the panel. */
function filterNav(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, selected, href, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the message of a status that has no day group. */
function message(status) {
  return `<p class="activity__message" data-state="${status}">${escapeHtml(MESSAGES[status])}</p>`;
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return message(status);
  if (status === 'no-match') return `${filterNav(state, query)}${message(status)}`;
  return `${filterNav(state, query)}${dayGroups(state, query)}`;
}

/** Returns the HTML of the Activity panel for one state and one query: one kit card. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
