/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day,
 * with one filter for each kind of event. Days and times are in the time of the workspace.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The largest count that a chip shows in full. A larger count shows as this number with a plus. */
const COUNT_LIMIT = 999;

/** The icon and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', title: 'Deploy' },
  alert: { name: 'alert', title: 'Alert' },
  note: { name: 'comment', title: 'Note' },
};

/** Returns the id of the active filter. A query with no kind, or with an unknown kind, gives All. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : ALL;
}

/** Returns the events of the feed for one filter, newest first. Of two events at one time, the one that the store lists later is first. */
function feedEvents(state, filter) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events of the feed in groups of one workspace day, newest day first. */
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

/** Returns a count as short text, so that a chip stays small. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of one filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && value !== undefined && value !== null) params.set(name, String(value));
  }
  if (id !== ALL) params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of its events in feed order. */
export function feedDays(state, query = {}) {
  return groupByDay(state, feedEvents(state, activeFilter(query))).map(({ day, title, events }) => ({
    day,
    title,
    ids: events.map((event) => event.id),
  }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. The counts do not change with the active filter. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => ({
    id,
    label,
    count: shortCount(id === ALL ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, activeFilter(query)).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filter chips. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, selected, href, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter events">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const kind = KIND_ICONS[event.kind];
  const glyph = kind ? `<span class="activity__icon activity__icon--${event.kind}">${icon(kind.name, { title: kind.title })}</span>` : '';
  const id = escapeHtml(event.id);
  const href = `/events/${encodeURIComponent(event.id)}`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return groupByDay(state, feedEvents(state, activeFilter(query)))
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(event, offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of a message of the panel, with its state. */
function message(stateName, text) {
  return `<p class="activity__message" data-state="${stateName}">${escapeHtml(text)}</p>`;
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return message('empty', 'No activity yet.');
  if (status === 'no-match') return `${filtersHtml(state, query)}${message('no-match', 'No event matches this filter.')}`;
  return `${filtersHtml(state, query)}${daysHtml(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card. It keeps the id `recent` for the deep links of the support macros. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
