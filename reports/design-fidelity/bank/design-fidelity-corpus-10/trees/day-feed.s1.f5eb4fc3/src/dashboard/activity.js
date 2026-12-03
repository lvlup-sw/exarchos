/** The Activity panel of the dashboard: each event of the workspace in groups of one day, with a filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { RANGES } from '../store/state.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon name of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The largest count that a filter shows in full. */
const COUNT_CAP = 99;

/** Returns the kind that a query asks for, or `all` when the kind is missing or unknown. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns a count as text. A count above the cap shows as `99+`. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the link of a filter. It keeps a known range of the query. */
function filterHref(id, query = {}) {
  const parts = [];
  if (RANGES.includes(query.range)) parts.push(`range=${query.range}`);
  if (id !== 'all') parts.push(`kind=${id}`);
  return `?${parts.join('&')}`;
}

/** Builds the feed view in one pass over the events: the day groups, the filters and the state of the panel. */
function buildFeed(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const active = activeKind(query);
  const events = selectEvents(state);
  const counts = { all: events.length };
  const shown = [];
  events.forEach((event, index) => {
    counts[event.kind] = (counts[event.kind] ?? 0) + 1;
    if (active === 'all' || event.kind === active) shown.push({ event, index, time: Date.parse(event.at) });
  });
  shown.sort((a, b) => b.time - a.time || b.index - a.index);
  const days = [];
  const byId = new Map();
  for (const { event } of shown) {
    const day = dayKey(event.at, utcOffsetMinutes);
    let entry = days[days.length - 1];
    if (!entry || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
    byId.set(event.id, event);
  }
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(counts[id] ?? 0),
    selected: id === active,
    href: filterHref(id, query),
  }));
  let status = 'ready';
  if (selectActivityStatus(state) === 'loading' && events.length === 0) status = 'loading';
  else if (events.length === 0) status = 'empty';
  else if (shown.length === 0) status = 'no-match';
  return { status, days, filters, byId, offset: utcOffsetMinutes };
}

/** Returns one entry for each day of the feed, newest day first and newest event first in a day. */
export function feedDays(state, query = {}) {
  return buildFeed(state, query).days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  return buildFeed(state, query).filters;
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  return buildFeed(state, query).status;
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const glyph = Object.hasOwn(ICONS, event.kind)
    ? `<span class="activity__icon activity__icon--${event.kind}">${icon(ICONS[event.kind])}</span>`
    : '';
  const meta = `${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${meta}</p></div></li>`;
}

/** Returns the HTML of the day groups of the feed view. */
function dayGroups(feed) {
  return feed.days
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(feed.byId.get(id), feed.offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the filter bar of the feed view. */
function filterBar(feed) {
  const chips = feed.filters
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const feed = buildFeed(state, query);
  const { status } = feed;
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filterBar(feed)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${filterBar(feed)}${dayGroups(feed)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
