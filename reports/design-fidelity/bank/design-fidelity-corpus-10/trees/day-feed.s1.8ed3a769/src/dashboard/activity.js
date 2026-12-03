/** The Activity panel: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import {
  selectActivityStatus,
  selectEvents,
  selectKinds,
  selectNow,
  selectWorkspace,
} from '../store/selectors.js';

/** The icon and the tone class of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows as it is. */
const COUNT_LIMIT = 99;

/** Returns the id of the filter that a query asks for. A kind that is unknown gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the count of a filter as a text. A large count is shortened. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the store with a valid time, each with its day key, newest first. */
function datedEvents(state) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const dated = [];
  selectEvents(state).forEach((event, order) => {
    const instant = Date.parse(event.at);
    if (Number.isNaN(instant)) return;
    dated.push({ event, order, instant, day: dayKey(event.at, utcOffsetMinutes) });
  });
  return dated.sort((a, b) => b.instant - a.instant || b.order - a.order);
}

/** Returns the events that the active filter shows, newest first, each with its day key. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  return datedEvents(state).filter(({ event }) => filter === 'all' || event.kind === filter);
}

/** Returns one entry for each day of the feed: the day key, the day title and the event ids. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const { event, day } of visibleEvents(state, query)) {
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the link of a filter: the other parameters of the query, then the kind of the filter. */
function filterHref(query, id) {
  const pairs = Object.entries(query).filter(([name]) => name !== 'kind');
  if (id !== 'all') pairs.push(['kind', id]);
  return `?${pairs.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join('&')}`;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: shortCount(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const hasEvents = selectEvents(state).length > 0;
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (!hasEvents) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const name = KIND_ICONS[event.kind];
  const glyph = name ? `<span class="activity__icon activity__icon--${escapeHtml(event.kind)}">${icon(name)}</span>` : '<span class="activity__icon"></span>';
  const time = timeTag(event.at, offset);
  const actor = String(event.actor ?? '').trim();
  const meta = actor === '' ? time : `${escapeHtml(actor)} · ${time}`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${meta}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
