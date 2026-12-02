/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** Returns the events that the feed can show: a known kind and a valid time. Stored order is kept. */
function validEvents(state) {
  const kinds = selectKinds().map((kind) => kind.id);
  return selectEvents(state).filter((event) => kinds.includes(event.kind) && !Number.isNaN(Date.parse(event.at)));
}

/** Returns the kind of the filter of a query. An unknown or missing kind gives `all`. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the events of the active filter, newest first. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  return validEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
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
  const events = validEvents(state);
  const active = activeKind(query);
  const range = selectRange(query);
  const all = { id: 'all', label: 'All' };
  return [all, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: id === 'all' ? `?range=${range}` : `?range=${range}&kind=${id}`,
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (validEvents(state).length === 0) return 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const actor = event.actor ? `${escapeHtml(event.actor)} · ` : '';
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${event.kind}">${icon(ICONS[event.kind])}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${actor}${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  const status = feedStatus(state, query);
  if (status === 'loading') {
    return card({ title: 'Activity', body: `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`, attrs });
  }
  if (status === 'empty') {
    return card({ title: 'Activity', body: '<p class="activity__message" data-state="empty">No activity yet.</p>', attrs });
  }
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  const filters = `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
  if (status === 'no-match') {
    return card({ title: 'Activity', body: `${filters}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`, attrs });
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  const groups = feedDays(state, query)
    .map(({ day, title, ids }) => `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${ids.map((id) => eventRow(byId.get(id), offset)).join('')}</ol></section>`)
    .join('');
  return card({ title: 'Activity', body: `${filters}${groups}`, attrs });
}
