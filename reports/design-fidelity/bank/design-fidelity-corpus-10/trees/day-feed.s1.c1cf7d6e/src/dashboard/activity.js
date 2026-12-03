/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectKnownRange, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_CAP = 99;

/** The icon name of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the kind of the query when it is one of the kinds, or null for the filter All. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : null;
}

/** Returns the text of a count. A count above the cap shows as `99+`. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns each event with its stored position, the newest first. Equal times put the later stored event first. */
function newestFirst(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows, the newest first. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return newestFirst(state).filter((event) => kind === null || event.kind === kind);
}

/** Returns one entry for each day of the feed, as the day key, the day title and the event ids. */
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

/** Returns the four filters: All, Deploys, Alerts and Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const range = selectKnownRange(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    const params = [];
    if (range !== null) params.push(`range=${range}`);
    if (id !== 'all') params.push(`kind=${id}`);
    return { id, label, count: countText(count), selected: (active ?? 'all') === id, href: `?${params.join('&')}` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const name = ICONS[event.kind];
  const glyph = name ? `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(name)}</span>` : '';
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the day groups. */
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

/** Returns the HTML of the filter bar. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
