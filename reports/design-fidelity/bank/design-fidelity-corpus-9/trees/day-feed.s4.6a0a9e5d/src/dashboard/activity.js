/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day.
 * One filter for each kind of event narrows the feed. Days and times are in workspace time.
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

/** The highest count that a filter shows in full. A higher count shows as this number and a plus. */
const COUNT_LIMIT = 999;

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The text of each status that shows a message in place of the feed. */
const MESSAGES = { empty: 'No activity yet.', 'no-match': 'No event matches this filter.' };

/** Returns the id of the active filter: the kind of the query, or `all` for no kind or an unknown kind. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : ALL;
}

/** Returns the events of the feed: each event of the active filter, newest first. At equal times, the later stored event is first. */
function feedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === ALL || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns a count as short text. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps the range of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  if (query.range !== undefined) params.set('range', selectRange(query));
  if (id !== ALL) params.set('kind', id);
  const text = params.toString();
  return text === '' ? '?' : `?${text}`;
}

/** Returns one entry for each day of the feed, newest day first, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last !== undefined && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === ALL ? events.length : events.filter((event) => event.kind === id).length),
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

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Kind of event">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function rowHtml(event, offset) {
  const name = KIND_ICONS[event.kind] ?? 'comment';
  const id = escapeHtml(event.id);
  const kind = escapeHtml(event.kind);
  return `<li class="activity__row" data-event="${id}" data-kind="${kind}"><span class="activity__icon activity__icon--${kind}">${icon(name)}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => rowHtml(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of a message in place of the feed. */
function messageHtml(status) {
  return `<p class="activity__message" data-state="${status}">${escapeHtml(MESSAGES[status])}</p>`;
}

/** Returns the HTML of the body of the panel for one status. */
function bodyHtml(state, query, status) {
  if (status === 'loading') return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  if (status === 'empty') return messageHtml(status);
  if (status === 'no-match') return filtersHtml(state, query) + messageHtml(status);
  return filtersHtml(state, query) + daysHtml(state, query);
}

/** Returns the HTML of the Activity panel: one kit card. It keeps the id `recent` for old deep links. */
export function renderActivity(state, query = {}) {
  const body = bodyHtml(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
