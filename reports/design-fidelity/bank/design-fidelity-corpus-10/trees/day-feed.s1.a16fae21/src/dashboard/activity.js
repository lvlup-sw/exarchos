/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectWorkspace } from '../store/selectors.js';
import { RANGES } from '../store/state.js';

/** The largest count that a filter shows in full. */
const COUNT_CAP = 99;

/** The icon and the style class of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the id of the filter of a query. An unknown or missing kind gives `all`. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the count of a filter as text. A count above the cap shows as `99+`. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the link of a filter. It keeps a known range of the query. */
function filterHref(id, query = {}) {
  const params = [];
  if (RANGES.includes(query.range)) params.push(`range=${query.range}`);
  if (id !== 'all') params.push(`kind=${id}`);
  return `?${params.join('&')}`;
}

/** Returns the events of the feed with the newest first. Of two events with one time, the one stored later is first. */
function sortedEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => Date.parse(b.event.at) - Date.parse(a.event.at) || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of sortedEvents(state, query)) {
    const key = dayKey(event.at, offset);
    let entry = days.find((item) => item.day === key);
    if (!entry) {
      entry = { day: key, title: dayTitle(key, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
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
  return sortedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const kind = escapeHtml(event.kind);
  const glyph = KIND_ICONS[event.kind] ? `<span class="activity__icon activity__icon--${kind}">${icon(KIND_ICONS[event.kind])}</span>` : '';
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${kind}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else {
    const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
    const message = status === 'no-match' ? '<p class="activity__message" data-state="no-match">No event matches this filter.</p>' : '';
    const days = feedDays(state, query)
      .map(({ day, title, ids }) => `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${ids.map((id) => eventRow(byId.get(id), offset)).join('')}</ol></section>`)
      .join('');
    body = filterBar(state, query) + message + days;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
