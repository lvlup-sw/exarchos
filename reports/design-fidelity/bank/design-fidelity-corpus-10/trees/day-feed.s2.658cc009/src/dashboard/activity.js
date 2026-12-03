/** The Activity panel of the dashboard: the events of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon name of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The count from which a filter shows a shortened count. */
const COUNT_LIMIT = 100;

/** The text of a shortened count. */
const COUNT_SHORT = '99+';

/** Returns the events of the store that have a time, each with its day and its place in the store. */
function datedEvents(state) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const dated = [];
  selectEvents(state).forEach((event, index) => {
    const instant = Date.parse(event.at);
    if (Number.isNaN(instant)) return;
    dated.push({ event, index, instant, day: dayKey(event.at, offset) });
  });
  return dated;
}

/** Returns the kind of the query when it is one of the known kinds, and `all` in each other case. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the day groups of the feed, with the newest day and the newest event first. */
function feedGroups(state, query) {
  const filter = activeFilter(query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const shown = datedEvents(state)
    .filter(({ event }) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.index - a.index);
  const groups = [];
  for (const item of shown) {
    let group = groups.find((entry) => entry.day === item.day);
    if (!group) {
      group = { day: item.day, title: dayTitle(item.day, today), events: [] };
      groups.push(group);
    }
    group.events.push(item.event);
  }
  return groups.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** Returns the text of a count. A large count is shortened. */
function countText(count) {
  return count >= COUNT_LIMIT ? COUNT_SHORT : String(count);
}

/** Returns the day groups of the feed as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters, each with its label, its count text, its state and its link. */
export function feedFilters(state, query = {}) {
  const active = activeFilter(query);
  const events = datedEvents(state).map(({ event }) => event);
  const others = Object.entries(query ?? {}).filter(([name]) => name !== 'kind');
  const hrefOf = (id) => {
    const params = new URLSearchParams(others);
    if (id !== 'all') params.set('kind', id);
    return `?${params.toString()}`;
  };
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: hrefOf(id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const stored = selectEvents(state).length;
  if (stored === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedGroups(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const name = Object.hasOwn(ICONS, event.kind) ? icon(ICONS[event.kind]) : '';
  const mark = `<span class="activity__icon activity__icon--${Object.hasOwn(ICONS, event.kind) ? event.kind : 'other'}">${name}</span>`;
  const href = `/events/${encodeURIComponent(event.id)}`;
  const title = `<a class="activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${mark}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the section of one day. */
function dayGroup(group, offset) {
  const rows = group.events.map((event) => eventRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(group.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(group.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  if (status === 'loading') {
    const body = `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    return card({ title: 'Activity', body, attrs });
  }
  if (status === 'empty') {
    return card({ title: 'Activity', body: '<p class="activity__message" data-state="empty">No activity yet.</p>', attrs });
  }
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  const filters = `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
  if (status === 'no-match') {
    const message = '<p class="activity__message" data-state="no-match">No event matches this filter.</p>';
    return card({ title: 'Activity', body: filters + message, attrs });
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const days = feedGroups(state, query).map((group) => dayGroup(group, offset)).join('');
  return card({ title: 'Activity', body: filters + days, attrs });
}
