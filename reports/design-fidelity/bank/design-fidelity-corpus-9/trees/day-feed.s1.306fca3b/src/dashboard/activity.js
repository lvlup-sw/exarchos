/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each kind. */
const ALL = 'all';

/** The largest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the id of the active filter. A missing or unknown kind gives the filter All. */
function activeKind(state, query = {}) {
  const known = selectKinds().some(({ id }) => id === query.kind);
  return known ? query.kind : ALL;
}

/** Returns the count of a filter as a text. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query and puts `kind` last. */
function filterHref(id, query = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && value !== undefined && value !== null) params.append(name, String(value));
  }
  if (id !== ALL) params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns the events of the active filter, newest first. The later stored event is first at one time. */
function sortedEvents(state, query) {
  const kind = activeKind(state, query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === ALL || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of sortedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(state, query);
  const filters = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => {
    const count = id === ALL ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === active, href: filterHref(id, query) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return sortedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = icon(ICONS[event.kind] ?? 'comment');
  const id = escapeHtml(event.id);
  return `<li class="activity__row activity__row--${escapeHtml(event.kind)}" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon">${glyph}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the day groups of the feed. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the filters of the feed as one navigation. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
