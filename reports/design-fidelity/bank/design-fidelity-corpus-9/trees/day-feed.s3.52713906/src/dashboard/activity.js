/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The id of the filter that shows each kind. */
const ALL = 'all';

/** Returns the id of the active filter of a query. A missing or unknown kind gives All. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : ALL;
}

/** Returns a count as a short text, such as `999` or `1.2k`. */
function shortCount(number) {
  if (number < 1000) return String(number);
  if (number < 10000) return `${Math.floor(number / 100) / 10}k`;
  return `${Math.floor(number / 1000)}k`;
}

/** Returns the events that the query shows, newest first. A later stored event is first at the same time. */
function feedEvents(state, query) {
  const active = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => active === ALL || event.kind === active)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const range = selectRange(query);
  const base = query.range === range ? `range=${encodeURIComponent(range)}` : '';
  const filters = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => {
    const total = id === ALL ? events.length : events.filter((event) => event.kind === id).length;
    const parts = [base, id === ALL ? '' : `kind=${encodeURIComponent(id)}`].filter(Boolean);
    return { id, label, count: shortCount(total), selected: id === active, href: `?${parts.join('&')}#recent` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const id = escapeHtml(event.id);
  const glyph = `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(ICONS[event.kind] ?? 'comment')}</span>`;
  const title = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the day groups of the feed. */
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
