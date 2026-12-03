/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectWorkspace } from '../store/selectors.js';
import { RANGES } from '../store/state.js';

/** The largest count that a filter shows in full. */
const COUNT_CAP = 99;

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the kind that a query asks for. An unknown or missing kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns a count as text. A count above the cap shows as the cap with a plus sign. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the link of one filter. The link keeps a known range of the query. */
function filterHref(id, query = {}) {
  const params = [];
  if (RANGES.includes(query.range)) params.push(`range=${query.range}`);
  if (id !== 'all') params.push(`kind=${id}`);
  return `?${params.join('&')}`;
}

/** Returns the events of the filter of the query, newest first. A tie goes to the event that the store lists later. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const all = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return all.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(id, query),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const glyph = `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(ICONS[event.kind] ?? 'comment')}</span>`;
  const href = `/events/${encodeURIComponent(event.id)}`;
  const text = `<div class="activity__text"><a class="activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}${text}</li>`;
}

/** Returns the HTML of the day groups. */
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

/** Returns the filter bar. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
