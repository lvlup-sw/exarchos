/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day,
 * with one filter for each kind of event. A day is a day of the workspace, not a UTC day.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { attributes, card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The filter that shows each kind of event. */
const ALL = { id: 'all', label: 'All' };

/** The largest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** The icon of each kind of event, with the name that assistive technology reads. */
const KIND_ICONS = {
  deploy: { name: 'rocket', title: 'Deploy' },
  alert: { name: 'alert', title: 'Alert' },
  note: { name: 'comment', title: 'Note' },
};

/** The message of each status that shows no event. */
const MESSAGES = { empty: 'No activity yet.', 'no-match': 'No event matches this filter.' };

/** Returns the id of the active filter. A missing kind or an unknown kind gives the filter All. */
function activeFilter(query) {
  const kind = query?.kind;
  return selectKinds().some(({ id }) => id === kind) ? kind : ALL.id;
}

/**
 * Returns the events of the feed with the newest one first. The sort is by instant, because
 * the stored order is not the order of time. Of two events at one instant, the later one in the store is first.
 */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, instant: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL.id || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the days of the feed with the newest one first, each with its key, its title and its events. */
function feedGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const groups = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    if (groups.at(-1)?.day !== day) groups.push({ day, title: dayTitle(day, today), events: [] });
    groups.at(-1).events.push(event);
  }
  return groups;
}

/** Returns the link of one filter. It keeps each other parameter of the query and puts `kind` last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name === 'kind' || value === null || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(name, String(item));
  }
  if (id !== ALL.id) params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns a count as the text of a filter. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/**
 * Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`.
 * A count is the number of events of the kind in the store. The active filter does not change it.
 */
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

/** Returns the row of filters. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Kind of event">${chips}</nav>`;
}

/** Returns the row of one event. `offset` is the UTC offset of the workspace, in minutes. */
function eventRow(event, offset) {
  const glyph = Object.hasOwn(KIND_ICONS, event.kind) ? icon(KIND_ICONS[event.kind].name, { title: KIND_ICONS[event.kind].title }) : '';
  const link = attributes({ 'data-part': 'title', href: `/events/${encodeURIComponent(event.id)}` });
  const title = `<a class="dash-activity__title"${link}>${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  const row = attributes({ 'data-event': event.id, 'data-kind': event.kind });
  return `<li class="dash-activity__row"${row}>${glyph}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the group of one day: its title and the list of its events. */
function dayGroup({ day, title, events }, offset) {
  const rows = events.map((event) => eventRow(event, offset)).join('');
  const heading = `<h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3>`;
  return `<section class="dash-activity__day"${attributes({ 'data-day': day })}>${heading}<ol class="dash-activity__list" role="list">${rows}</ol></section>`;
}

/** Returns the message of a status that shows no event. */
function message(status) {
  return `<p class="dash-activity__message" data-state="${status}">${escapeHtml(MESSAGES[status])}</p>`;
}

/** Returns the HTML of the body of the panel for one status. */
function panelBody(status, state, query) {
  if (status === 'loading') return `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return message(status);
  if (status === 'no-match') return `${filterRow(state, query)}${message(status)}`;
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const days = feedGroups(state, query).map((group) => dayGroup(group, offset)).join('');
  return `${filterRow(state, query)}${days}`;
}

/**
 * Returns the HTML of the Activity panel for one state and one query: one kit card.
 * The card keeps the id `recent`, because the support macros link to it.
 */
export function renderActivity(state, query = {}) {
  const body = panelBody(feedStatus(state, query), state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
