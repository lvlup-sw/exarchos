/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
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
import { RANGES } from '../store/state.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** Returns the id of the filter of a query. A kind that is unknown gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns a count as text, shortened above the limit. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of one filter. It keeps the range of the query when the query has a known one. */
function filterHref(id, query = {}) {
  const parts = [];
  if (RANGES.includes(query.range)) parts.push(`range=${selectRange(query)}`);
  if (id !== 'all') parts.push(`kind=${id}`);
  return `?${parts.join('&')}`;
}

/** Returns the events of the feed, newest first. Events of one time keep the later stored one first. */
function sortedEvents(state, query) {
  const filter = activeFilter(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, instant: Date.parse(event.at) }))
    .filter(({ event }) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of sortedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    let entry = days[days.length - 1];
    if (!entry || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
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
  return feedDays(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const glyph = `<span class="activity__icon" data-kind-icon="${escapeHtml(event.kind)}">${icon(ICONS[event.kind] ?? 'comment')}</span>`;
  const title = `<a class="activity__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of one day group. */
function dayGroup(entry, eventsById, offset) {
  const rows = entry.ids.map((id) => eventRow(eventsById.get(id), offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else {
    const filters = feedFilters(state, query)
      .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
      .join('');
    const nav = `<nav class="activity__filters" aria-label="Filter">${filters}</nav>`;
    if (status === 'no-match') {
      body = `${nav}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
    } else {
      const offset = selectWorkspace(state).utcOffsetMinutes;
      const eventsById = new Map(selectEvents(state).map((event) => [event.id, event]));
      body = nav + feedDays(state, query).map((entry) => dayGroup(entry, eventsById, offset)).join('');
    }
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
