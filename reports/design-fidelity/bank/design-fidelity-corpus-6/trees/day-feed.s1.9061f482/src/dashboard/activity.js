/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with a filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The highest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** Returns the id of the active kind, or `all` for a missing or unknown kind. */
function activeKind(query = {}) {
  const kind = query.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : 'all';
}

/** Returns the events of the store, newest first. With equal times, the event that the store lists later is first. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map((entry) => entry.event);
}

/** Returns the events that the filter of the query shows, newest first. */
function shownEvents(state, query) {
  const kind = activeKind(query);
  const events = sortedEvents(state);
  return kind === 'all' ? events : events.filter((event) => event.kind === kind);
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query in its order and puts `kind` last. */
function filterHref(query, kind) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name === 'kind' || value === undefined || value === null) continue;
    params.append(name, String(value));
  }
  if (kind !== 'all') params.append('kind', kind);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, newest day first, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKey(event.at, offset);
    let entry = days[days.length - 1];
    if (!entry || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const kinds = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return kinds.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (shownEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, selected, href, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Kind of event">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const glyph = KIND_ICONS[event.kind] ? icon(KIND_ICONS[event.kind]) : '';
  const id = escapeHtml(event.id);
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row dash-activity__row--${escapeHtml(event.kind)}" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="dash-activity__icon">${glyph}</span><div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="dash-activity__day" data-day="${escapeHtml(day)}"><h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of a message of the panel. */
function message(state, text) {
  return `<p class="dash-activity__message" data-state="${state}">${escapeHtml(text)}</p>`;
}

/** Returns the HTML of the panel body for one status. */
function bodyHtml(state, query) {
  switch (feedStatus(state, query)) {
    case 'loading':
      return `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    case 'empty':
      return message('empty', 'No activity yet.');
    case 'no-match':
      return filtersHtml(state, query) + message('no-match', 'No event matches this filter.');
    default:
      return filtersHtml(state, query) + daysHtml(state, query);
  }
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  return card({ title: 'Activity', body: bodyHtml(state, query), attrs: { id: 'recent', 'data-panel': 'activity' } });
}
