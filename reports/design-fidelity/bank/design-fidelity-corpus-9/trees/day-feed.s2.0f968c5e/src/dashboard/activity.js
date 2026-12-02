/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with a filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the kind that the query asks for, or `all` when it asks for no known kind. */
function activeKind(query, kinds) {
  return kinds.some((kind) => kind.id === query?.kind) ? query.kind : 'all';
}

/** Returns a count as short text. A count of one thousand or more takes a suffix, such as `1.2k`. */
function shortCount(count) {
  if (count < 1000) return String(count);
  const units = [[1_000_000_000, 'B'], [1_000_000, 'M'], [1000, 'k']];
  const [size, suffix] = units.find(([unit]) => count >= unit);
  const value = Math.floor((count / size) * 10) / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}${suffix}`;
}

/** Returns the events of the feed, newest first. An event that the store lists later wins a tie of time. */
function sortedEvents(state, kind) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const kind = activeKind(query, selectKinds());
  const days = new Map();
  for (const event of sortedEvents(state, kind)) {
    const day = dayKey(event.at, offset);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const kinds = selectKinds();
  const active = activeKind(query, kinds);
  const events = selectEvents(state);
  const range = query?.range === undefined ? '' : `range=${encodeURIComponent(query.range)}`;
  return [{ id: 'all', label: 'All' }, ...kinds].map(({ id, label }) => {
    const total = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    const parts = [range, id === 'all' ? '' : `kind=${id}`].filter((part) => part !== '');
    return { id, label, count: shortCount(total), selected: id === active, href: `?${parts.join('&')}` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return feedDays(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const name = Object.hasOwn(ICONS, event.kind) ? ICONS[event.kind] : 'comment';
  const id = escapeHtml(event.id);
  const meta = `${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(name)}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${meta}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const events = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(events.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
