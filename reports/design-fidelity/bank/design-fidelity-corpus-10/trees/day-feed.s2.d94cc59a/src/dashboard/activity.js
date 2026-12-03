/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** Returns the kind that a query asks for, or `all` when the kind is absent or unknown. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the time of an event as a number, or null when the time is not valid. */
function timeOf(event) {
  const time = Date.parse(event.at);
  return Number.isNaN(time) ? null : time;
}

/** Returns the events that the filter of the query shows and that have a valid time, newest first. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: timeOf(event) }))
    .filter(({ event, time }) => time !== null && (kind === 'all' || event.kind === kind))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the text of a count. A large count is shortened. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns one entry for each day of the feed, newest day first. */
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

/** Returns the four filters, in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const range = typeof query.range === 'string' && query.range !== '' ? `range=${query.range}` : '';
  const all = { id: 'all', label: 'All' };
  return [all, ...selectKinds()].map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    const parts = [range, id === 'all' ? '' : `kind=${id}`].filter(Boolean);
    return { id, label, count: countText(count), selected: id === active, href: `?${parts.join('&')}` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const glyph = ICONS[event.kind] ? `<span class="activity-row__icon" data-kind-icon="${escapeHtml(event.kind)}">${icon(ICONS[event.kind])}</span>` : '';
  const title = `<a class="activity-row__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity-row__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity-row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity-row__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity-day" data-day="${escapeHtml(day)}"><h3 class="activity-day__title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity-day__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the filter row. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity-filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity-message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterRow(state, query)}<p class="activity-message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterRow(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
