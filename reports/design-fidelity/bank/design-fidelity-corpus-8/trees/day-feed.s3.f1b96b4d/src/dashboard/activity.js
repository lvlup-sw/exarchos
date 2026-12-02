/**
 * The Activity panel of the dashboard: each event of the workspace, in groups of one day,
 * with one filter for each kind of event. A day is a day of the workspace.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The filter that shows each kind of event. */
const ALL = { id: 'all', label: 'All' };

/** The largest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the id of the filter that a query asks for. A missing kind or an unknown kind gives the filter All. */
function activeFilter(query) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : ALL.id;
}

/**
 * Returns the events that the filter of a query shows, with the newest one first.
 * When two events have the same time, the one that the store lists later is first.
 */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, instant: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL.id || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one group for each day of the feed, with its day key, its title and its events. */
function feedGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const groups = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = groups.at(-1);
    if (last?.day === day) last.events.push(event);
    else groups.push({ day, title: dayTitle(day, today), events: [event] });
  }
  return groups;
}

/** Returns the count of a filter as text. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of one filter. It keeps each other parameter of the query and puts `kind` last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name === 'kind' || value === null || value === undefined) continue;
    for (const item of [value].flat()) params.append(name, item);
  }
  if (id !== ALL.id) params.append('kind', id);
  return `?${params}`;
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. A count ignores the active filter. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  return [ALL, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === ALL.id ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Kind of event">${chips}</nav>`;
}

/** Returns the row of one event. `offset` is the UTC offset of the workspace, in minutes. */
function eventRow(event, offset) {
  const glyph = Object.hasOwn(KIND_ICONS, event.kind) ? icon(KIND_ICONS[event.kind]) : '';
  const id = escapeHtml(event.id);
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return feedGroups(state, query)
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(event, offset)).join('');
      return `<section class="dash-activity__day" data-day="${escapeHtml(day)}"><h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns one message of the panel. `state` is the value of its `data-state` attribute. */
function message(state, text) {
  return `<p class="dash-activity__message" data-state="${state}">${escapeHtml(text)}</p>`;
}

/** The body of the panel for each status of the feed. */
const BODIES = {
  loading: () => `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`,
  empty: () => message('empty', 'No activity yet.'),
  'no-match': (state, query) => `${filtersHtml(state, query)}${message('no-match', 'No event matches this filter.')}`,
  ready: (state, query) => `${filtersHtml(state, query)}${daysHtml(state, query)}`,
};

/** Returns the HTML of the Activity panel for one state and one query. The panel keeps the id `recent`. */
export function renderActivity(state, query = {}) {
  const body = BODIES[feedStatus(state, query)](state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
