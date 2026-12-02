/**
 * The Activity panel of the dashboard: each event of the workspace, in groups of one day,
 * with one filter for each kind of event. A day is a day at the UTC offset of the workspace.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each kind of event. */
const ALL = 'all';

/** The filter that shows each kind of event. It is the first filter. */
const ALL_FILTER = { id: ALL, label: 'All' };

/** The largest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** The icon of each kind of event, with the name that assistive technology reads. */
const KIND_ICONS = {
  deploy: { name: 'rocket', title: 'Deploy' },
  alert: { name: 'alert', title: 'Alert' },
  note: { name: 'comment', title: 'Note' },
};

/** The text of each status that shows a message in place of the feed. */
const MESSAGES = { empty: 'No activity yet.', 'no-match': 'No event matches this filter.' };

/** Returns the id of the active filter. A missing kind or an unknown kind gives the filter All. */
function activeFilter(query) {
  const kind = query?.kind;
  return selectKinds().some(({ id }) => id === kind) ? kind : ALL;
}

/** Returns true when a filter shows an event. */
function shows(filter, event) {
  return filter === ALL || event.kind === filter;
}

/**
 * Returns the events of the feed with the newest one first.
 * Of two events with the same time, the one that the store lists later is first.
 */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, instant: Date.parse(event.at) }))
    .filter(({ event }) => shows(filter, event))
    .sort((a, b) => b.instant - a.instant || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one group for each day of the feed, as `{ day, title, events }`, with the newest day first. */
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

/** Returns the count of a filter as text. A count above the limit shows as the limit with a plus sign. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query in its order, and `kind` is last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name === 'kind') continue;
    for (const item of [value].flat()) {
      if (item !== undefined && item !== null) params.append(name, String(item));
    }
  }
  if (id !== ALL) params.append('kind', id);
  return `?${params}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  return [ALL_FILTER, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(events.filter((event) => shows(id, event)).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  const events = selectEvents(state);
  if (events.length === 0) return 'empty';
  const filter = activeFilter(query);
  return events.some((event) => shows(filter, event)) ? 'ready' : 'no-match';
}

/** Returns the HTML of the filters: one chip for each filter. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Activity filter">${chips}</nav>`;
}

/** Returns the icon of a kind of event. A kind with no icon keeps the space of one. */
function kindIcon(kind) {
  const drawing = Object.hasOwn(KIND_ICONS, kind) ? icon(KIND_ICONS[kind].name, { title: KIND_ICONS[kind].title }) : '';
  return `<span class="dash-activity__icon">${drawing}</span>`;
}

/** Returns the row of one event: its icon, its title as a link, and its actor with its time. */
function eventRow(event, offset) {
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${kindIcon(event.kind)}<div class="dash-activity__text">${title}${meta}</div></li>`;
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

/** Returns the message of a status that shows no day group. */
function messageHtml(status) {
  return `<p class="dash-activity__message" data-state="${status}">${escapeHtml(MESSAGES[status])}</p>`;
}

/** Returns the HTML of the body of the panel for one status. */
function bodyHtml(status, state, query) {
  if (status === 'loading') {
    return `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return messageHtml(status);
  if (status === 'no-match') return `${filtersHtml(state, query)}${messageHtml(status)}`;
  return `${filtersHtml(state, query)}${daysHtml(state, query)}`;
}

/**
 * Returns the HTML of the Activity panel for one state and one query: one kit card.
 * The card keeps the id `recent`, because links from outside the dashboard point at it.
 */
export function renderActivity(state, query = {}) {
  const body = bodyHtml(feedStatus(state, query), state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
