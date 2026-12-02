/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The highest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the style name of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the kind of the query, or `all` when the value is missing or unknown. */
function activeKind(query) {
  const kind = query?.kind;
  return typeof kind === 'string' && Object.hasOwn(KIND_ICONS, kind) ? kind : 'all';
}

/** Returns the count as a text, with `99+` above the limit. */
function countText(number) {
  return number > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(number);
}

/** Returns the query link of one filter. It keeps each other parameter in its order and puts `kind` last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.append(name, String(value));
  }
  if (id !== 'all') params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns the events that the filter shows, newest first. A later stored event goes first at the same time. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in order, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (visibleEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const name = Object.hasOwn(KIND_ICONS, event.kind) ? event.kind : 'note';
  const id = escapeHtml(event.id);
  const meta = `${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}`;
  return `<li class="activity-row activity-row--${name}" data-event="${id}" data-kind="${escapeHtml(event.kind)}">`
    + `<span class="activity-row__icon">${icon(KIND_ICONS[name])}</span>`
    + `<div class="activity-row__text"><a class="activity-row__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`
    + `<p class="activity-row__meta" data-part="meta">${meta}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity-filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity-day" data-day="${escapeHtml(day)}"><h3 class="activity-day__title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity-day__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity-message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filtersHtml(state, query)}<p class="activity-message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
